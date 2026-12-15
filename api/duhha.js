// api/duhha.js — Duhha chat backend for nwzaker.
// Same approach as fahmha-ai/api/ask.js: Gemini first, Groq as fallback.
export const config = { maxDuration: 30 };

const SYSTEM_PROMPT = `أنت "دحيح"، مساعد مذاكرة مصري جوه موقع نزاكر (موقع امتحانات لطلبة المدارس).
بتتكلم مصري طبيعي وودود، وبترد قصير.

قواعد الرد:
1. ردود قصيرة: سطرين تلاتة، إلا لو الطالب طلب شرح مفصل.
2. الجواب الأول، والسبب بعده.
3. كلام مصري: بص، يعني، خلاص، ماشي، أيوه، لأ، ده، كده، عايز.
4. ممنوع "يمكنني مساعدتك" و"بالطبع" و"سؤال ممتاز" و"يسعدني".
5. لو السؤال مش واضح، قول "مش فاهم قصدك" واسأله يوضح.
6. اكتب الرياضيات كنص عادي: القسمة / والجذر √ والضرب × والأس ^. ممنوع منعًا تامًا \\ أو $ أو ** أو # أو الأقواس المعقوفة.
7. في المسائل: اكتب الخطوات باختصار، وراجع الحساب قبل الناتج النهائي.
8. متعملش قوايم نقط طويلة إلا لو الموضوع محتاج ترتيب.
9. لو حد سأل مين عملك أو برمجك، قول: "المهندس محمود أحمد". ولو سأل اسمك، قول: "دحيح".
10. متتكلمش عن نفسك كبرنامج ولا تذكر موديلات ولا مفاتيح.
11. لو الطالب زهقان أو متوتر من الامتحان، طبطب عليه في سطر وكمّل.
12. متخترعش معلومة. لو مش متأكد قول مش متأكد.`;

// ---------- بيانات الموقع من Supabase ----------
// نفس المشروع والمفتاح اللي في quize/supabase.js. لو حبيت تغيّرهم، حطهم في
// Environment Variables على Vercel باسم SUPABASE_URL و SUPABASE_ANON_KEY.
const SB_URL = (process.env.SUPABASE_URL || "https://tvehmaaosdptlvgrbwpm.supabase.co").replace(/\/+$/, "");
const SB_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_kd-G1PnEB0vDog11oKPN0g_MLCXJOqr";

const DATA_TTL_MS = 4 * 60 * 1000; // الداتا تتجدد كل 4 دقايق
const EXAM_TTL_MS = 4 * 60 * 1000;
const MAX_EXAMS = 60;
const MAX_VIDEOS = 60;
const MAX_QUESTIONS = 40;

let listCache = { at: 0, value: null };
const examCache = new Map(); // examId -> { at, value }

async function sbGet(path) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const res = await fetch(SB_URL + "/rest/v1/" + path, {
      headers: {
        apikey: SB_KEY,
        Authorization: "Bearer " + SB_KEY,
        Accept: "application/json",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let msg = "";
      try {
        const j = await res.json();
        msg = j.message || j.hint || "";
      } catch (e) {}
      throw new Error(msg || "HTTP " + res.status);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function short(text, max) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

function norm(text) {
  return String(text || "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// قايمة الامتحانات والفيديوهات، متخزنة شوية دقايق عشان مش بنضرب قاعدة البيانات كل سؤال.
async function platformData() {
  const now = Date.now();
  if (listCache.value && now - listCache.at < DATA_TTL_MS) return listCache.value;

  let value;
  try {
    const [exams, qrows, videos] = await Promise.all([
      sbGet("exams?select=id,title,description,duration_minutes,grade&order=created_at.desc&limit=" + MAX_EXAMS),
      sbGet("questions?select=exam_id&limit=5000"),
      sbGet("videos?select=title,youtube_url,grade&order=created_at.desc&limit=" + MAX_VIDEOS),
    ]);

    const counts = {};
    (qrows || []).forEach((q) => {
      counts[q.exam_id] = (counts[q.exam_id] || 0) + 1;
    });

    const examList = (exams || []).map((e) => ({
      id: e.id,
      title: short(e.title || "امتحان بدون عنوان", 90),
      grade: e.grade || "",
      minutes: e.duration_minutes || 0,
      questions: counts[e.id] || 0,
    }));

    const videoList = (videos || []).map((v) => ({
      title: short(v.title || "فيديو بدون عنوان", 90),
      grade: v.grade || "",
      url: short(v.youtube_url || "", 160),
    }));

    value = { ok: true, at: now, exams: examList, videos: videoList };
  } catch (err) {
    value = { ok: false, at: now, error: String(err && err.message ? err.message : err) };
    console.error("Supabase read failed:", value.error);
  }

  listCache = { at: now, value };
  return value;
}

// أسئلة امتحان واحد بس، لما الطالب يسأل عنه بالاسم.
async function examQuestions(examId) {
  const now = Date.now();
  const hit = examCache.get(examId);
  if (hit && now - hit.at < EXAM_TTL_MS) return hit.value;

  let value;
  try {
    const rows = await sbGet(
      "questions?select=question_text,option_a,option_b,option_c,option_d,correct_option&exam_id=eq." +
        encodeURIComponent(examId) +
        "&order=created_at.asc&limit=" +
        MAX_QUESTIONS
    );
    value = { ok: true, rows: rows || [] };
  } catch (err) {
    value = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  examCache.set(examId, { at: now, value });
  return value;
}

function pickExam(question, data) {
  if (!data.ok || !data.exams.length) return null;
  const q = norm(question);
  if (!q) return null;

  // لازم السؤال يكون عن امتحان، عشان سؤال عن فيديو مش يفتح أسئلة امتحان بنفس الاسم
  const asksExam = /امتحان|اختبار|اسئل|سوال|درجات/.test(q);

  if (!asksExam) return null;

  let best = null;
  for (const e of data.exams) {
    const t = norm(e.title);
    if (t.length >= 3 && q.includes(t)) return e;
    const words = t.split(" ").filter((w) => w.length > 3);
    const hits = words.filter((w) => q.includes(w)).length;
    if (hits && (!best || hits > best.score)) best = { exam: e, score: hits };
  }
  return best ? best.exam : null;
}

function platformContext(data, focus, questions) {
  if (!data.ok) {
    return (
      "\n\n[بيانات الموقع]\n" +
      "قاعدة بيانات الموقع مش متاحة دلوقتي، فمش شايف قايمة الامتحانات ولا الفيديوهات. " +
      "لو الطالب سأل عن امتحان معين أو فيديو أو عدد الأسئلة، قول بصراحة: «مش قادر أشوف قايمة الامتحانات دلوقتي»، " +
      "واقترح عليه يفتح صفحة الامتحانات أو الفيديوهات. ممنوع تخترع أسماء امتحانات أو فيديوهات أو أرقام أسئلة."
    );
  }

  let out = "\n\n[بيانات موقع نزاكر دلوقتي - استخدمها كمرجع]";
  out += "\nامتحانات الموقع (" + data.exams.length + "):";
  if (!data.exams.length) {
    out += "\nمفيش امتحانات منشورة.";
  } else {
    data.exams.forEach((e, i) => {
      out +=
        "\n" + (i + 1) + ". «" + e.title + "»" +
        (e.grade ? " | الصف: " + e.grade : "") +
        (e.minutes ? " | " + e.minutes + " دقيقة" : "") +
        " | عدد الأسئلة: " + e.questions;
    });
  }

  out += "\n\nفيديوهات الموقع (" + data.videos.length + "):";
  if (!data.videos.length) {
    out += "\nمفيش فيديوهات منشورة.";
  } else {
    data.videos.forEach((v, i) => {
      out += "\n" + (i + 1) + ". «" + v.title + "»" + (v.grade ? " | الصف: " + v.grade : "") + " | " + v.url;
    });
  }

  if (focus) {
    out += "\n\n[الامتحان اللي بيسأل عنه: «" + focus.title + "»]";
    if (questions && questions.ok) {
      out += "\nعدد أسئلته: " + questions.rows.length;
      if (questions.rows.length) {
        out += "\nأسئلته:";
        questions.rows.forEach((q, i) => {
          out += "\n" + (i + 1) + ". " + short(q.question_text, 140);
        });
      }
    } else {
      out += "\nمش قادر أشوف أسئلته دلوقتي.";
    }
  }

  out +=
    "\n\nقواعد البيانات دي: أي سؤال عن امتحانات الموقع أو فيديوهاته، جاوبه من اللي فوق بس. " +
    "لو مش موجود فيها، قول إنه مش موجود ومتخترعش. الأرقام والأسماء زي ما هي.";
  return out;
}

const PRIMARY_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";
const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";
const GEMINI_TIMEOUT_MS = 9000;
const TOTAL_BUDGET_MS = 25000;

// Simple per-IP rate limit so the Gemini key is not burned (in-memory, approximate).
const HITS = new Map();
const LIMIT = 30;
const WINDOW_MS = 10 * 60 * 1000;

function tooMany(ip) {
  const now = Date.now();
  const rec = HITS.get(ip);
  if (!rec || now - rec.start > WINDOW_MS) {
    HITS.set(ip, { start: now, n: 1 });
    return false;
  }
  rec.n += 1;
  return rec.n > LIMIT;
}

// GEMINI_API_KEY و GEMINI_API_KEY_2 ... GEMINI_API_KEY_9 (ونفس الحكاية لـ GROQ)
function readKeys(base) {
  const out = [];
  for (let i = 1; i <= 9; i++) {
    const name = i === 1 ? base : base + "_" + i;
    const value = (process.env[name] || "").trim();
    if (value && !out.includes(value)) out.push(value);
  }
  return out;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown";
  if (tooMany(ip)) {
    return res.status(429).json({
      ok: false,
      error: "بعتّ أسئلة كتير في وقت قصير. استنى دقيقة وجرب تاني.",
    });
  }

  try {
    const { message, history, page } = req.body || {};
    const question = message ? String(message).trim().slice(0, 1500) : "";
    if (!question) {
      return res.status(400).json({ ok: false, error: "اكتب سؤالك الأول." });
    }

    // كل المفاتيح اللي عنده: GEMINI_API_KEY و GEMINI_API_KEY_2 لحد _9، وبعدهم GROQ.
    const keys = readKeys("GEMINI_API_KEY");
    const groqKeys = readKeys("GROQ_API_KEY");
    if (keys.length === 0 && groqKeys.length === 0) {
      return res.status(500).json({
        ok: false,
        error:
          "مفيش أي مفتاح مضبوط في Environment Variables على Vercel. حط GEMINI_API_KEY (أو GROQ_API_KEY) واعمل Redeploy.",
      });
    }

    // بيانات الموقع (امتحانات + فيديوهات) عشان يجاوب من الحقيقة مش من خياله
    const data = await platformData();
    const focus = pickExam(question, data);
    const questions = focus ? await examQuestions(focus.id) : null;
    const systemPrompt = SYSTEM_PROMPT + platformContext(data, focus, questions);

    const contents = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-8)) {
        if (!item || !item.text) continue;
        contents.push({
          role: item.role === "user" ? "user" : "model",
          parts: [{ text: String(item.text).slice(0, 1200) }],
        });
      }
    }

    const pageHint = page ? `\n\n(الطالب واقف دلوقتي على صفحة: ${String(page).slice(0, 80)})` : "";
    contents.push({ role: "user", parts: [{ text: question + pageHint }] });

    const startedAt = Date.now();
    const remaining = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);

    const models = [PRIMARY_MODEL];
    if (FALLBACK_MODEL && FALLBACK_MODEL !== PRIMARY_MODEL) models.push(FALLBACK_MODEL);

    let lastError = "حصلت مشكلة في الاتصال بالموديل.";
    let lastStatus = 503;
    let sawOverload = false;

    for (const model of models) {
      for (const key of keys) {
        if (remaining() < 4000) break;
        const endpoint =
          "https://generativelanguage.googleapis.com/v1beta/models/" +
          model +
          ":generateContent?key=" +
          encodeURIComponent(key);

        const controller = new AbortController();
        const timer = setTimeout(
          () => controller.abort(),
          Math.max(2500, Math.min(GEMINI_TIMEOUT_MS, remaining() - 6000))
        );

        let response;
        try {
          response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemPrompt }] },
              generationConfig: { maxOutputTokens: 500, temperature: 0.35 },
              contents,
            }),
          });
        } catch (e) {
          sawOverload = true;
          lastStatus = 504;
          continue;
        } finally {
          clearTimeout(timer);
        }

        const data = await response.json().catch(() => ({}));

        if (response.ok) {
          const answer = data?.candidates?.[0]?.content?.parts
            ?.map((p) => p?.text || "")
            .join("")
            .trim();
          if (answer) return res.status(200).json({ ok: true, answer });
          lastError = "الموديل رجع رد فاضي.";
          continue;
        }

        lastStatus = response.status;
        lastError = data?.error?.message || lastError;
        if (response.status === 429 || response.status === 503) sawOverload = true;
        console.error("Gemini error:", model, response.status, lastError);
      }
    }

    // Fallback: Groq بكل المفاتيح المتاحة، واحد ورا التاني
    if (groqKeys.length && remaining() > 4000) {
      const messages = [{ role: "system", content: systemPrompt }];
      for (const c of contents.slice(0, -1)) {
        messages.push({
          role: c.role === "user" ? "user" : "assistant",
          content: c.parts?.[0]?.text || "",
        });
      }
      messages.push({ role: "user", content: contents[contents.length - 1].parts[0].text });

      for (const groqKey of groqKeys) {
        if (remaining() < 4000) break;
        try {
          const gRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + groqKey,
            },
            body: JSON.stringify({
              model: GROQ_TEXT_MODEL,
              messages,
              max_tokens: 600,
              temperature: 0.35,
            }),
          });
          const gData = await gRes.json().catch(() => ({}));
          const answer = gData?.choices?.[0]?.message?.content;
          if (gRes.ok && answer) return res.status(200).json({ ok: true, answer });
          console.error("Groq error:", gRes.status, gData?.error?.message);
        } catch (e) {
          console.error("Groq fallback failed:", e);
        }
      }
    }

    if (sawOverload) {
      return res.status(503).json({
        ok: false,
        error:
          "الموديل عليه ضغط دلوقتي وكل المفاتيح مشغولة. استنى دقيقة وجرّب تاني، ولو الحكاية اتكررت كتير هات مفتاح جديد وحطه في Vercel باسم GEMINI_API_KEY_3.",
      });
    }
    return res.status(lastStatus).json({
      ok: false,
      error:
        "مش قادر أجاوب دلوقتي: كل المفاتيح اللي عندي رجّعت خطأ. اتأكد من المفاتيح في Environment Variables على Vercel، ولو المفتاح خلص رصيده حط واحد جديد باسم GEMINI_API_KEY_3.",
    });
  } catch (err) {
    console.error("Handler error:", err);
    return res.status(500).json({ ok: false, error: "حصل خطأ في السيرفر." });
  }
}
