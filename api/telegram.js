// api/telegram.js — دحيح على تليجرام (webhook بسيط، من غير أي مكتبات).
// نفس شخصية دحيح ونفس مفاتيح Gemini/Groq ونفس بيانات الموقع اللي في api/duhha.js.
export const config = { maxDuration: 60 };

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
12. متخترعش معلومة. لو مش متأكد قول مش متأكد.

انت شغال جوه تليجرام: ردودك نص عادي قصير زي الشات، من غير لينكات ولا زراير ولا تنسيق.`;

// ---------- بيانات الموقع من Supabase (نفس اللي في api/duhha.js) ----------
const SB_URL = (process.env.SUPABASE_URL || "https://tvehmaaosdptlvgrbwpm.supabase.co").replace(/\/+$/, "");
const SB_KEY = process.env.SUPABASE_ANON_KEY || "sb_publishable_kd-G1PnEB0vDog11oKPN0g_MLCXJOqr";

const DATA_TTL_MS = 4 * 60 * 1000;
const EXAM_TTL_MS = 4 * 60 * 1000;
const MAX_EXAMS = 60;
const MAX_VIDEOS = 60;
const MAX_QUESTIONS = 40;

let listCache = { at: 0, value: null };
const examCache = new Map();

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
const GEMINI_TIMEOUT_MS = 20000;
const TOTAL_BUDGET_MS = 50000;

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

// ---------- تليجرام ----------
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const TG_API = "https://api.telegram.org/bot" + TG_TOKEN;
const TG_FILE = "https://api.telegram.org/file/bot" + TG_TOKEN;
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || "";
const MAX_ANSWER = 3900; // حد تليجرام 4096

async function tg(method, payload) {
  const res = await fetch(TG_API + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    console.error("Telegram " + method + " failed:", res.status, data && data.description);
  }
  return data;
}

function say(chatId, text, replyTo) {
  const body = String(text || "").trim();
  if (!body) return Promise.resolve(null);
  const payload = {
    chat_id: chatId,
    text: body.slice(0, MAX_ANSWER),
    disable_web_page_preview: true,
  };
  if (replyTo) payload.reply_to_message_id = replyTo;
  return tg("sendMessage", payload);
}

// في الجروبات البوت بيرد بس لما الرسالة فيها «دحيح» - بأي مسافات أو تشكيل.
function normalizeAr(text) {
  return String(text || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function mentionsDuhha(text) {
  return normalizeAr(text).includes("دحيح");
}

// صورة من تليجرام: getFile وبعدها تحميل الملف نفسه وتحويله base64
async function downloadPhoto(fileId) {
  const info = await tg("getFile", { file_id: fileId });
  const path = info && info.result && info.result.file_path;
  if (!path) throw new Error("getFile returned no file_path");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(TG_FILE + "/" + path, { signal: ctrl.signal });
    if (!res.ok) throw new Error("file download HTTP " + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 6 * 1024 * 1024) throw new Error("image too large");
    const mime = /\.png$/i.test(path) ? "image/png" : /\.webp$/i.test(path) ? "image/webp" : "image/jpeg";
    return { mime, data: buf.toString("base64") };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- الموديلات ----------
function geminiPart(text) {
  return { text: String(text || "").slice(0, 2000) };
}

async function askGemini(systemPrompt, contents, keys, startedAt) {
  const remaining = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);
  const models = [PRIMARY_MODEL];
  if (FALLBACK_MODEL && FALLBACK_MODEL !== PRIMARY_MODEL) models.push(FALLBACK_MODEL);

  let lastError = "حصلت مشكلة في الاتصال بالموديل.";
  let lastStatus = 503;
  let sawOverload = false;

  for (const model of models) {
    for (const key of keys) {
      if (remaining() < 5000) break;
      const endpoint =
        "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":generateContent?key=" +
        encodeURIComponent(key);

      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        Math.max(3000, Math.min(GEMINI_TIMEOUT_MS, remaining() - 6000))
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
        if (answer) return { ok: true, answer };
        lastError = "الموديل رجع رد فاضي.";
        continue;
      }

      lastStatus = response.status;
      lastError = data?.error?.message || lastError;
      if (response.status === 429 || response.status === 503) sawOverload = true;
      console.error("Gemini error:", model, response.status, lastError);
    }
  }

  return { ok: false, lastError, lastStatus, sawOverload };
}

async function askGroq(systemPrompt, contents, keys, startedAt) {
  const remaining = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);
  const messages = [{ role: "system", content: systemPrompt }];
  for (const c of contents) {
    const text = (c.parts || []).map((p) => p.text || "").join(" ").trim();
    if (!text) continue;
    messages.push({ role: c.role === "user" ? "user" : "assistant", content: text });
  }

  for (const groqKey of keys) {
    if (remaining() < 5000) break;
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
      if (gRes.ok && answer) return { ok: true, answer };
      console.error("Groq error:", gRes.status, gData?.error?.message);
    } catch (e) {
      console.error("Groq failed:", e);
    }
  }
  return { ok: false };
}

// ---------- الرد على رسالة ----------
async function answerText(text) {
  const question = String(text || "").trim().slice(0, 1500);
  const data = await platformData();
  const focus = pickExam(question, data);
  const questions = focus ? await examQuestions(focus.id) : null;
  const systemPrompt = SYSTEM_PROMPT + platformContext(data, focus, questions);
  const contents = [{ role: "user", parts: [geminiPart(question)] }];

  const startedAt = Date.now();
  const gem = await askGemini(systemPrompt, contents, readKeys("GEMINI_API_KEY"), startedAt);
  if (gem.ok) return gem;

  const groq = await askGroq(systemPrompt, contents, readKeys("GROQ_API_KEY"), startedAt);
  if (groq.ok) return groq;

  return {
    ok: false,
    sawOverload: gem.sawOverload,
    lastError: gem.lastError,
  };
}

async function answerPhoto(photo, caption) {
  const image = await downloadPhoto(photo.file_id);
  const question = String(caption || "").trim().slice(0, 1000) || "حل السؤال اللي في الصورة، واشرح الخطوات.";
  const data = await platformData();
  const focus = pickExam(question, data);
  const questions = focus ? await examQuestions(focus.id) : null;
  const systemPrompt = SYSTEM_PROMPT + platformContext(data, focus, questions);

  const contents = [
    {
      role: "user",
      parts: [
        { text: question },
        { inline_data: { mime_type: image.mime, data: image.data } },
      ],
    },
  ];

  // الصور بتروح لـ Gemini بس (Groq هنا نصي)، فلو كل مفاتيح Gemini فشلت بنقولها صريح.
  const gem = await askGemini(systemPrompt, contents, readKeys("GEMINI_API_KEY"), Date.now());
  if (gem.ok) return gem;
  return { ok: false, sawOverload: gem.sawOverload, lastError: gem.lastError };
}

async function handleUpdate(update) {
  const msg = update && (update.message || update.edited_message);
  if (!msg || !msg.chat) return;

  const chatId = msg.chat.id;
  const isPrivate = msg.chat.type === "private";
  const text = (msg.text || "").trim();
  const caption = (msg.caption || "").trim();

  // في الشات الخاص بيرد على كل حاجة. في الجروب بس لما الرسالة أو الكابشن فيهم «دحيح».
  if (!isPrivate && !mentionsDuhha(text + " " + caption)) return;
  const replyTo = isPrivate ? null : msg.message_id;

  try {
    if (Array.isArray(msg.photo) && msg.photo.length) {
      const biggest = msg.photo[msg.photo.length - 1];
      const res = await answerPhoto(biggest, caption);
      await say(chatId, res.ok ? res.answer : "مش قادر أشوف الصورة دلوقتي. جرّب تبعتها تاني، أو اكتبلي السؤال.", replyTo);
      return;
    }

    if (!text) return;

    if (/^\/start\b/.test(text) || /^\/help\b/.test(text)) {
      await say(chatId, "أهلاً، أنا دحيح. ابعتلي سؤالك في المنهج أو صورة المسألة وأنا أحلها معاك خطوة بخطوة.", replyTo);
      return;
    }

    const res = await answerText(text);
    if (res.ok) {
      await say(chatId, res.answer, replyTo);
    } else if (res.sawOverload) {
      await say(chatId, "الموديل عليه ضغط دلوقتي. استنى دقيقة وجرّب تاني.", replyTo);
    } else {
      await say(chatId, "مش قادر أجاوب دلوقتي. جرّب تاني بعد لحظة.", replyTo);
    }
  } catch (err) {
    console.error("Update failed:", err);
    await say(chatId, "حصلت مشكلة عندي. جرّب تاني بعد لحظة.", replyTo);
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  // لو حطيت TELEGRAM_WEBHOOK_SECRET، لازم تليجرام يبعته في الهيدر.
  if (SECRET) {
    const got = req.headers["x-telegram-bot-api-secret-token"];
    if (got !== SECRET) {
      return res.status(401).json({ ok: false, error: "bad secret token" });
    }
  }

  if (!TG_TOKEN) {
    console.error("TELEGRAM_BOT_TOKEN is not set");
    return res.status(500).json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not set" });
  }

  let update = req.body;
  if (typeof update === "string") {
    try {
      update = JSON.parse(update);
    } catch (e) {
      update = null;
    }
  }

  // رد فوري لتليجرام، وبعدها الشغل (Vercel بيستنى الـ promise بتاع الـ handler).
 
   await handleUpdate(update)
   res.status(200).json({ ok: true });
}
