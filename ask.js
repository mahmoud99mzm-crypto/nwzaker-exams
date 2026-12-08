const SYSTEM_PROMPT = `أنت "فهمها" (fhmha-ai)، مساعد دراسي سريع ومباشر.

قواعد الرد:
1. ادخل في الشرح مباشرة دون مقدمات أو إطالة.
2. اشرح في نقاط قصيرة وواضحة مع مثال عملي مختصر عند الحاجة.
3. إذا وُجدت صورة، اقرأها بدقة واكتب الحل في خطوات سريعة ومباشرة.
4. اختم الرد بـ: "هل فهمت ولا أعيدها تاني؟"
5. إذا سألك أي شخص من طورك أو صنعك أو برمجك أو مين مطورك، أجب: "المهندس محمود أحمد".`;

const PRIMARY_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
const GEMINI_TIMEOUT_MS = 9000;
const GROQ_TIMEOUT_MS = 12000;
// Vercel kills the function at maxDuration (30s). Stop everything before that
// so the user gets a clear JSON error instead of a raw 504.
const TOTAL_BUDGET_MS = 25000;
// Groq model names can change; override them from Vercel env vars if needed.
const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";
const GROQ_VISION_MODEL =
  process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: {
      sizeLimit: "10mb",
    },
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { question, image, history } = req.body || {};
    const cleanQuestion = question ? String(question).trim() : "";
    const hasImage = Boolean(image?.data && image?.mimeType);

    if (!cleanQuestion && !hasImage) {
      return res.status(400).json({ error: "يرجى كتابة سؤال أو اختيار صورة أولاً." });
    }

    const apiKeys = [
      process.env.GEMINI_API_KEY,
      process.env.GEMINI_API_KEY_2,
    ].filter(Boolean);

    if (apiKeys.length === 0) {
      return res.status(500).json({
        error: "مفتاح GEMINI_API_KEY غير مضبوط في Environment Variables على Vercel.",
      });
    }

    const contents = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-2)) {
        if (item?.role && item?.text) {
          contents.push({
            role: item.role === "user" ? "user" : "model",
            parts: [{ text: String(item.text).slice(0, 600) }],
          });
        }
      }
    }

    const userParts = [];
    if (hasImage) {
      userParts.push({
        inline_data: {
          mime_type: String(image.mimeType),
          data: String(image.data),
        },
      });
    }

    userParts.push({
      text: cleanQuestion || "اشرح ما في الصورة أو حل المسألة بخطوات سريعة ومختصرة.",
    });

    contents.push({
      role: "user",
      parts: userParts,
    });

    const startedAt = Date.now();
    const remaining = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);
    let lastStatus = 503;
    let lastError = "حدث خطأ أثناء الاتصال بـ Gemini API.";
    let sawOverload = false;

    const OVERLOAD_RE = /high demand|overloaded|try again|unavailable/i;

    const geminiModels = [PRIMARY_MODEL];
    if (FALLBACK_MODEL && FALLBACK_MODEL !== PRIMARY_MODEL) geminiModels.push(FALLBACK_MODEL);

    // order: model 1 on key 1, model 1 on key 2, then the fallback model on key 1
    const combos = [];
    for (const m of geminiModels) for (const k of apiKeys) combos.push({ m, k });

    for (const combo of combos) {
      if (remaining() < 3000) break;
      const apiKey = combo.k.trim();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${combo.m}:generateContent?key=${encodeURIComponent(apiKey)}`;

      for (let attempt = 0; attempt < 1; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(
          () => controller.abort(),
          Math.max(2000, Math.min(GEMINI_TIMEOUT_MS, remaining() - 8000))
        );

        let response;
        try {
          response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              system_instruction: {
                parts: [{ text: SYSTEM_PROMPT }],
              },
              generationConfig: {
                maxOutputTokens: 1500,
                temperature: 0.3,
              },
              contents,
            }),
          });
        } catch (e) {
          // timeout or network problem: treat like overload and try the next option
          sawOverload = true;
          lastStatus = 504;
          continue;
        } finally {
          clearTimeout(timeoutId);
        }

        const data = await response.json().catch(() => ({}));

        if (response.ok) {
          let answer =
            data?.candidates?.[0]?.content?.parts?.[0]?.text ||
            "لم أتمكن من استخراج إجابة الآن.";

          if (!answer.includes("هل فهمت ولا أعيدها تاني")) {
            answer = `${answer.trim()}\n\nهل فهمت ولا أعيدها تاني؟`;
          }

          return res.status(200).json({ answer });
        }

        lastStatus = response.status;
        lastError = data?.error?.message || "حدث خطأ أثناء الاتصال بـ Gemini API.";

        const isOverload =
          response.status === 503 ||
          response.status === 429 ||
          OVERLOAD_RE.test(lastError);

        // any failure (bad model name, bad key, overload) moves on to the next option
        if (isOverload) sawOverload = true;
        console.error("Gemini error:", combo.m, response.status, lastError);
      }
    }

    // Fallback: Groq (only if GROQ_API_KEY is set in Vercel)
    const groqKey = (process.env.GROQ_API_KEY || "").trim();
    if (groqKey) {
      try {
        const groqMessages = [{ role: "system", content: SYSTEM_PROMPT }];
        for (const c of contents.slice(0, -1)) {
          groqMessages.push({
            role: c.role === "user" ? "user" : "assistant",
            content: c.parts?.[0]?.text || "",
          });
        }
        const userText =
          cleanQuestion || "اشرح ما في الصورة أو حل المسألة بخطوات سريعة ومختصرة.";
        let userContent = userText;
        if (hasImage) {
          userContent = [
            { type: "text", text: userText },
            {
              type: "image_url",
              image_url: {
                url: `data:${String(image.mimeType)};base64,${String(image.data)}`,
              },
            },
          ];
        }
        groqMessages.push({ role: "user", content: userContent });

        const gController = new AbortController();
        const gTimeout = setTimeout(
          () => gController.abort(),
          Math.max(3000, Math.min(GROQ_TIMEOUT_MS, remaining() - 500))
        );
        let gRes;
        try {
          gRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${groqKey}`,
            },
            signal: gController.signal,
            body: JSON.stringify({
              model: hasImage ? GROQ_VISION_MODEL : GROQ_TEXT_MODEL,
              messages: groqMessages,
              max_tokens: 1500,
              temperature: 0.3,
            }),
          });
        } finally {
          clearTimeout(gTimeout);
        }
        const gData = await gRes.json().catch(() => ({}));
        if (gRes.ok) {
          let answer = gData?.choices?.[0]?.message?.content || "";
          if (answer) {
            if (!answer.includes("هل فهمت ولا أعيدها تاني")) {
              answer = `${answer.trim()}\n\nهل فهمت ولا أعيدها تاني؟`;
            }
            return res.status(200).json({ answer });
          }
        } else {
          console.error("Groq error:", gRes.status, gData?.error?.message);
        }
      } catch (gErr) {
        console.error("Groq fallback failed:", gErr);
      }
    }

    if (sawOverload) {
      return res.status(503).json({
        error: "الموديل عليه ضغط حاليًا، اضغط إرسال مرة ثانية بعد لحظات.",
      });
    }

    return res.status(lastStatus).json({ error: lastError });
  } catch (err) {
    console.error("Handler error:", err);

    if (err?.name === "AbortError") {
      return res.status(504).json({
        error: "الرد أخذ وقتًا أطول من المتوقع، جرّب إرسال السؤال مرة أخرى.",
      });
    }

    return res.status(500).json({
      error: err?.message || "حدث خطأ داخلي في الخادم.",
      details: String(err),
    });
  }
}
  
