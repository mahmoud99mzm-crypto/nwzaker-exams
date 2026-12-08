/**
 * nwzaker-exam: "اسأل بصورة" - حل سؤال من صورة (ميزة فهمها).
 *
 * ملف مستقل تمامًا: مش بيلمس قاعدة البيانات ولا تسجيل الدخول ولا أي بيانات.
 * - الطالب لازم يكون مسجّل دخول (نفس جلسة Supabase بتاعته) عشان يقدر يستخدمه.
 * - الصورة بتتبعت للموديل من الذاكرة وبتتمسح، ومش بتتخزن في أي مكان.
 * - المفتاح بيتقرأ من متغيرات Vercel: GEMINI_API_KEY (أو GROQ_API_KEY كبديل).
 *
 * الرابط بعد النشر: /api/ask-photo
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
const GROQ_KEY = process.env.GROQ_API_KEY || "";
const GROQ_MODEL =
  process.env.GROQ_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
const GEMINI_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-2.5-flash",
  "gemini-2.0-flash",
].filter(Boolean);

const MAX_IMAGE_CHARS = 3600000; // ~2.7 ميجا صورة (حد Vercel للطلب 4.5 ميجا)
const ALLOWED_MIME = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/gif",
];
const LIMIT_PER_HOUR = 20; // حد بسيط لكل طالب في الساعة
const hits = new Map();

const SYSTEM_PROMPT = [
  "أنت مساعد مذاكرة مصري بتشرح لتلاميذ وطلاب المدارس في مصر.",
  "بتقرأ صورة السؤال وترد بشرح بسيط جدًا يفهمه الطالب.",
  "اكتب الرد بالشكل ده بالظبط، وكل عنوان في سطر لوحده:",
  "الحل: (الإجابة النهائية في سطر أو اتنين)",
  "الشرح:",
  "1) ...",
  "2) ...",
  "3) ...",
  "ملاحظة: (قانون أو تنبيه قصير، ولو مفيش سيبه فاضي)",
  "قواعد مهمة:",
  "- لو الصورة فيها أكتر من سؤال، حل أول سؤال بس وقول في الآخر إن فيه أسئلة تانية.",
  "- لو الصورة مش واضحة أو مش سؤال، اكتب: الحل: مش قادر أقرأ السؤال، جرّب صورة أوضح.",
  "- ما تخترعش بيانات مش موجودة في الصورة.",
  "- اكتب المعادلات بشكل نصي بسيط (مثال: 2 + 3 = 5)، وبالعربي.",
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

// يتأكد إن التوكن بتاع Supabase حقيقي ويرجع صاحب الجلسة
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

async function askGemini(base64, mime, userPrompt) {
  let lastError = null;
  const tried = new Set();
  for (const model of GEMINI_MODELS) {
    if (tried.has(model)) continue;
    tried.add(model);
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [
              {
                role: "user",
                parts: [
                  { text: userPrompt },
                  { inline_data: { mime_type: mime, data: base64 } },
                ],
              },
            ],
            generationConfig: { temperature: 0.2, maxOutputTokens: 1200 },
          }),
        }
      );
      const j = await r.json().catch(() => ({}));
      if (r.status === 404) {
        lastError = new Error(j?.error?.message || `موديل ${model} مش موجود`);
        continue; // جرّب الموديل اللي بعده
      }
      if (!r.ok) {
        throw new Error(j?.error?.message || `Gemini ${r.status}`);
      }
      const text = (j?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim();
      if (!text) throw new Error("رد فاضي من Gemini");
      return { text, model: `gemini:${model}` };
    } catch (e) {
      lastError = e;
      if (String(e.message || "").includes("موديل")) continue;
      throw e;
    }
  }
  throw lastError || new Error("Gemini مش متاح");
}

async function askGroq(base64, mime, userPrompt) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${GROQ_KEY}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature: 0.2,
      max_tokens: 1200,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: userPrompt },
            {
              type: "image_url",
              image_url: { url: `data:${mime};base64,${base64}` },
            },
          ],
        },
      ],
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(j?.error?.message || `Groq ${r.status}`);
  }
  const text = (j?.choices?.[0]?.message?.content || "").trim();
  if (!text) throw new Error("رد فاضي من Groq");
  return { text, model: `groq:${GROQ_MODEL}` };
}

export default async function handler(req, res) {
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
      error: "سجّل دخولك الأول بالاسم والصف عشان تستخدم اسأل بصورة.",
    });
  }
  const user = await verifyUser(token);
  if (!user) {
    return res.status(401).json({
      ok: false,
      error: "جلسة الدخول انتهت. اعمل دخول تاني وارجع جرّب.",
    });
  }

  // 2) حد بسيط لكل طالب (في الذاكرة، بيتصفّر مع كل تشغيل للسيرفر)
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

  // 3) الصورة
  const body = typeof req.body === "string" ? safeJson(req.body) : req.body || {};
  let image = String(body.image || "");
  let mime = cleanText(body.mime, 40).toLowerCase();
  const dataUrl = image.match(/^data:([\w/+.-]+);base64,(.+)$/s);
  if (dataUrl) {
    mime = dataUrl[1].toLowerCase();
    image = dataUrl[2];
  }
  if (!image || image.length < 100) {
    return res.status(400).json({ ok: false, error: "مفيش صورة. اختار صورة السؤال الأول." });
  }
  if (image.length > MAX_IMAGE_CHARS) {
    return res.status(413).json({
      ok: false,
      error: "الصورة كبيرة أوي. جرّب صورة أصغر أو خدها من مسافة أبعد.",
    });
  }
  if (!mime) mime = "image/jpeg";
  if (!ALLOWED_MIME.includes(mime)) {
    return res.status(400).json({
      ok: false,
      error: "نوع الصورة مش مدعوم. جرّب JPG أو PNG.",
    });
  }
  if (mime === "image/jpg") mime = "image/jpeg";

  // 4) المفاتيح
  if (!GEMINI_KEY && !GROQ_KEY) {
    return res.status(503).json({
      ok: false,
      error:
        "الميزة لسه مش متفعّلة: ضيف GEMINI_API_KEY في Vercel (Settings > Environment Variables) واعمل Redeploy.",
    });
  }

  // 5) السؤال
  const grade = cleanText(body.grade, 60);
  const note = cleanText(body.note, 300);
  const userPrompt = [
    grade ? `الصف الدراسي: ${grade}.` : "",
    note ? `ملاحظة الطالب: ${note}.` : "",
    "اقرأ السؤال اللي في الصورة، وحلّه، واشرحه بالشكل المطلوب.",
  ]
    .filter(Boolean)
    .join("\n");

  const errors = [];
  if (GEMINI_KEY) {
    try {
      const out = await askGemini(image, mime, userPrompt);
      return res.status(200).json({ ok: true, answer: out.text, model: out.model });
    } catch (e) {
      errors.push(`gemini: ${e.message}`);
    }
  }
  if (GROQ_KEY) {
    try {
      const out = await askGroq(image, mime, userPrompt);
      return res.status(200).json({ ok: true, answer: out.text, model: out.model });
    } catch (e) {
      errors.push(`groq: ${e.message}`);
    }
  }

  console.error("ask-photo failed:", errors.join(" | "));
  return res.status(502).json({
    ok: false,
    error: "مش قادر أجاوب دلوقتي. جرّب تاني بعد شوية.",
  });
}

function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch (e) {
    return {};
  }
}
