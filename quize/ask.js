/**
 * nwzaker-exam: "فهمها" - شات أسئلة نصية أو بصورة، شرح خطوة بخطوة.
 *
 * ملف مستقل: مش بيلمس قاعدة البيانات ولا تسجيل الدخول ولا الدرجات.
 * - الطالب لازم يكون مسجّل دخول (نفس جلسة Supabase) — زي ask-photo بالظبط.
 * - الصورة (لو موجودة) بتتبعت للموديل من الذاكرة وبتتمسح، ومش بتتخزن.
 * - المفتاح من متغيرات Vercel: GEMINI_API_KEY (و GROQ_API_KEY كبديل اختياري).
 *
 * الرابط بعد النشر: /api/ask
 * CommonJS عشان يشتغل من غير package.json.
 */

const SB_URL = process.env.SUPABASE_URL || "https://tvehmaaosdptlvgrbwpm.supabase.co";
const SB_ANON =
  process.env.SUPABASE_ANON_KEY ||
  "sb_publishable_kd-G1PnEB0vDog11oKPN0g_MLCXJOqr";

const GEMINI_KEY =
  process.env.GEMINI_API_KEY ||
  process.env.GOOGLE_API_KEY ||
  process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
  process.env.GEMINI_KEY ||
  "";
const GEMINI_KEY_2 = process.env.GEMINI_API_KEY_2 || "";
const GROQ_KEY = process.env.GROQ_API_KEY || "";
const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";
const GROQ_VISION_MODEL =
  process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
const GEMINI_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-2.5-flash",
  "gemini-2.0-flash",
].filter(Boolean);

const MAX_IMAGE_CHARS = 3600000;
const LIMIT_PER_HOUR = 40;
const hits = new Map();
const GEMINI_TIMEOUT_MS = 14000;
const GROQ_TIMEOUT_MS = 14000;
const TOTAL_BUDGET_MS = 25000;

const SYSTEM_PROMPT = [
  'أنت "فهمها" (fhmha-ai) جوه موقع nwzaker-exam، مساعد دراسي مصري سريع ومباشر لتلاميذ وطلاب المدارس.',
  "قواعد الرد:",
  "1. ادخل في الشرح على طول من غير مقدمات ولا إطالة، وبالعربي المصري البسيط.",
  "2. اكتب الحل في خطوات مرقمة، كل خطوة في سطر لوحدها (1. 2. 3.).",
  "3. لو فيه إجابة نهائية اكتبها في سطر لوحده بالشكل: الإجابة: ...",
  "4. لو وُجدت صورة، اقرأها بدقة وحل السؤال اللي فيها. ولو فيها أكتر من سؤال، حل الأول وقول إن فيه أسئلة تانية.",
  "5. لو الصورة مش واضحة أو مش سؤال، اكتب: الإجابة: مش قادر أقرأ السؤال، جرّب صورة أوضح.",
  "6. ما تخترعش بيانات مش موجودة، واكتب المعادلات بشكل نصي بسيط (مثال: 2 + 3 = 5).",
  '7. اختم الرد بسطر: "هل فهمت ولا أعيدها تاني؟"',
  '8. لو سألك أي حد مين طورك أو برمجك، أجب: "المهندس محمود أحمد".',
].join("\n");

function cors(req, res) {
  const origin = req.headers.origin || "";
  res.setHeader(
    "Access-Control-Allow-Origin",
    /nwzaker-exams\.vercel\.app$/.test(origin) || /^http:\/\/localhost/.test(origin)
      ? origin
      : "*"
  );
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Vary", "Origin");
}

async function verifyUser(token) {
  try {
    const r = await fetch(`${SB_URL}/auth/v1/user`, {
      headers: { apikey: SB_ANON, Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id ? u : null;
  } catch (e) {
    return null;
  }
}

function cleanText(v, max) {
  return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
}

function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch (e) {
    return {};
  }
}

async function withTimeout(promise, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await promise(ctrl.signal);
  } finally {
    clearTimeout(t);
  }
}

async function askGemini(contents, key) {
  let lastError = null;
  const tried = new Set();
  for (const model of GEMINI_MODELS) {
    if (tried.has(model)) continue;
    tried.add(model);
    try {
      const out = await withTimeout(
        (signal) =>
          fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal,
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
                contents,
                generationConfig: { temperature: 0.25, maxOutputTokens: 1400 },
              }),
            }
          ),
        GEMINI_TIMEOUT_MS
      );
      const j = await out.json().catch(() => ({}));
      if (out.status === 404) {
        lastError = new Error(j?.error?.message || `موديل ${model} مش موجود`);
        continue;
      }
      if (!out.ok) {
        lastError = new Error(j?.error?.message || `Gemini ${out.status}`);
        continue;
      }
      const text = (j?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim();
      if (!text) {
        lastError = new Error("رد فاضي من Gemini");
        continue;
      }
      return { text, model: `gemini:${model}` };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error("Gemini مش متاح");
}

async function askGroq(question, imageBase64, mime, grade) {
  const model = imageBase64 ? GROQ_VISION_MODEL : GROQ_TEXT_MODEL;
  const userContent = imageBase64
    ? [
        { type: "text", text: buildPrompt(question, grade) },
        { type: "image_url", image_url: { url: `data:${mime};base64,${imageBase64}` } },
      ]
    : buildPrompt(question, grade);

  const out = await withTimeout(
    (signal) =>
      fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_KEY}` },
        signal,
        body: JSON.stringify({
          model,
          temperature: 0.25,
          max_tokens: 1400,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userContent },
          ],
        }),
      }),
    GROQ_TIMEOUT_MS
  );
  const j = await out.json().catch(() => ({}));
  if (!out.ok) throw new Error(j?.error?.message || `Groq ${out.status}`);
  const text = (j?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new Error("رد فاضي من Groq");
  return { text, model: `groq:${model}` };
}

function buildPrompt(question, grade) {
  return [
    grade ? `الصف الدراسي: ${grade}.` : "",
    question || "حل المسألة اللي في الصورة واشرحها خطوة بخطوة.",
  ]
    .filter(Boolean)
    .join("\n");
}

module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "الطريقة مش مسموحة." });
  }

  // 1) لازم طالب مسجّل دخول
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return res.status(401).json({
      ok: false,
      error: "سجّل دخولك الأول بالاسم والصف عشان تستخدم فهمها.",
    });
  }
  const user = await verifyUser(token);
  if (!user) {
    return res.status(401).json({
      ok: false,
      error: "جلسة الدخول انتهت. اعمل دخول تاني وارجع جرّب.",
    });
  }

  // 2) حد بسيط لكل طالب في الساعة
  const now = Date.now();
  const rec = hits.get(user.id) || { n: 0, t: now };
  if (now - rec.t > 3600000) {
    rec.n = 0;
    rec.t = now;
  }
  if (rec.n >= LIMIT_PER_HOUR) {
    return res.status(429).json({
      ok: false,
      error: "وصلت لحد الأسئلة في الساعة. استنى شوية وجرّب تاني.",
    });
  }
  rec.n += 1;
  hits.set(user.id, rec);
  if (hits.size > 800) hits.clear();

  // 3) الطلب
  const body = typeof req.body === "string" ? safeJson(req.body) : req.body || {};
  const question = cleanText(body.question, 1200);
  const grade = cleanText(body.grade, 60);

  let imageBase64 = "";
  let mime = "";
  const img = body.image;
  if (img && typeof img === "object" && img.data) {
    const raw = String(img.data);
    const m = raw.match(/^data:([\w/+.-]+);base64,(.+)$/s);
    if (m) {
      mime = m[1].toLowerCase();
      imageBase64 = m[2];
    } else {
      imageBase64 = raw;
      mime = cleanText(img.mimeType, 40).toLowerCase() || "image/jpeg";
    }
  } else if (typeof body.image === "string" && body.image) {
    const raw = String(body.image);
    const m = raw.match(/^data:([\w/+.-]+);base64,(.+)$/s);
    if (m) {
      mime = m[1].toLowerCase();
      imageBase64 = m[2];
    }
  }
  if (imageBase64.length > MAX_IMAGE_CHARS) {
    return res.status(413).json({
      ok: false,
      error: "الصورة كبيرة أوي. جرّب صورة أصغر أو خدها من مسافة أبعد.",
    });
  }
  if (mime === "image/jpg") mime = "image/jpeg";
  if (imageBase64 && !mime) mime = "image/jpeg";

  if (!question && !imageBase64) {
    return res.status(400).json({ ok: false, error: "اكتب سؤالك أو اختار صورة الأول." });
  }

  // 4) المفاتيح
  if (!GEMINI_KEY && !GEMINI_KEY_2 && !GROQ_KEY) {
    return res.status(503).json({
      ok: false,
      error:
        "الميزة لسه مش متفعّلة: ضيف GEMINI_API_KEY في Vercel (Settings > Environment Variables) واعمل Redeploy.",
    });
  }

  // 5) السياق (آخر دورين بس)
  const contents = [];
  if (Array.isArray(body.history)) {
    for (const item of body.history.slice(-4)) {
      if (item && item.role && item.text) {
        contents.push({
          role: item.role === "user" ? "user" : "model",
          parts: [{ text: String(item.text).slice(0, 700) }],
        });
      }
    }
  }
  const userParts = [];
  if (imageBase64) {
    userParts.push({ inline_data: { mime_type: mime, data: imageBase64 } });
  }
  userParts.push({ text: buildPrompt(question, grade) });
  contents.push({ role: "user", parts: userParts });

  // 6) جرّب Gemini بمفتاحين، وبعده Groq
  const startedAt = Date.now();
  const left = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);
  const errors = [];
  const keys = [GEMINI_KEY, GEMINI_KEY_2].filter(Boolean);
  for (const key of keys) {
    if (left() < 4000) break;
    try {
      const out = await askGemini(contents, key);
      return res.status(200).json({ ok: true, answer: out.text, model: out.model });
    } catch (e) {
      errors.push(`gemini: ${e.message}`);
    }
  }
  if (GROQ_KEY && left() > 3000) {
    try {
      const out = await askGroq(question, imageBase64, mime, grade);
      return res.status(200).json({ ok: true, answer: out.text, model: out.model });
    } catch (e) {
      errors.push(`groq: ${e.message}`);
    }
  }

  console.error("ask failed:", errors.join(" | "));
  return res.status(502).json({
    ok: false,
    error: "مش قادر أجاوب دلوقتي. جرّب تاني بعد شوية.",
  });
};
