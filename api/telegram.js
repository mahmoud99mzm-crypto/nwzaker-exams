// api/telegram.js — بوت "فهمها" على تليجرام
//
// الملف ده CommonJS بشكل متعمد: المشروع مفيهوش package.json، وأي ملف ESM تحت /api
// بيتقدم كملف ثابت بدل ما يتبني كدالة، وده اللي كان بيكسر الشغل قبل كده.
// فمفيش import ولا export هنا، بس require و module.exports.
//
// وأهم قاعدة: Vercel بيجمّد الدالة أول ما الرد يتبعت، فأي fetch مش متستنى بيتقطع في نصه.
// عشان كده كل حاجة هنا متستنية بالـ await: الموديل، وبعده sendMessage، وبعد كده بس نرجّع 200.

const {
  askBrain,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_B64,
  DEFAULT_BUDGET_MS,
} = require("./_brain.js");

const TELEGRAM_API = "https://api.telegram.org";
// تليجرام بيسمح بـ 4096، بنسيب هامش عشان الإيموجي بيتحسب بحرفين
const MAX_MESSAGE_CHARS = 4000;
// بنسيب من الميزانية جزء لآخر خطوة: إرسال الرد نفسه
const SEND_RESERVE_MS = 5000;
const MIN_BRAIN_BUDGET_MS = 4000;
const MAX_BUDGET_MS = 120000;
const TYPING_TIMEOUT_MS = 2000;
const FILE_TIMEOUT_MS = 12000;
const SEND_TIMEOUT_MS = 10000;

const FALLBACK_BOT_USERNAME = "Dahheh_bot";

// اسم البوت بيتجاب من getMe مرة واحدة على كل نسخة من الدالة، ويتمسك في الميموري.
// ولو حبيت تثبته من غير أي طلب، حط TELEGRAM_BOT_USERNAME في Environment Variables.
let botUsernameCache = (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "").trim();

// تحديثات شفناها خلاص، عشان لو تليجرام بعت نفس التحديث تاني ما نردش مرتين
const seenUpdateIds = new Set();

const MSG = {
  welcome: "أهلاً، أنا فهمها. ابعت سؤالك أو صورة المسألة وأنا أشرحها.",
  empty: "ابعت سؤالك في رسالة، أو صورة المسألة وأنا أشرحها.",
  imageTooBig: "الصورة كبيرة أوي على تليجرام، ابعت صورة أصغر أو اكتب السؤال نص.",
  imageBad: "الصورة مش مقروءة عندي، جرّب صورة أوضح.",
  overload: "الموديل عليه ضغط دلوقتي، ابعت تاني بعد لحظة.",
  timeout: "السؤال واخد وقت أطول من المسموح، فمقدرتش أكمله. ابعت تاني أو قصّره شوية.",
  config: "البوت مش مضبوط على السيرفر، كلّم المهندس محمود.",
  generic: "حصلت مشكلة عندي وأنا بجهز الرد. ابعت السؤال تاني بعد لحظة.",
};

// ===== أدوات صغيرة =====

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function withDeadline(promise, ms, fallback) {
  let timer;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), Math.max(1, ms));
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

function timeoutSignal(ms) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), Math.max(1, ms));
  return { signal: controller.signal, done: () => clearTimeout(id) };
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function respond(res, status, body) {
  try {
    if (res && typeof res.status === "function") {
      res.status(status);
      if (typeof res.json === "function") res.json(body);
      else if (typeof res.end === "function") res.end(JSON.stringify(body));
      return;
    }
    if (res) {
      res.statusCode = status;
      if (typeof res.setHeader === "function") res.setHeader("Content-Type", "application/json");
      if (typeof res.end === "function") res.end(JSON.stringify(body));
    }
  } catch (e) {
    console.error("respond failed:", e && e.message);
  }
}

// ===== تليجرام =====

async function tgCall(token, method, payload, timeoutMs) {
  const t = timeoutSignal(timeoutMs);
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: t.signal,
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const desc = data && data.description ? data.description : `HTTP ${res.status}`;
      console.error(`Telegram ${method} failed:`, res.status, desc);
      return { ok: false, description: desc, status: res.status };
    }
    return { ok: true, result: data.result };
  } catch (e) {
    console.error(`Telegram ${method} error:`, e && (e.name || e.message));
    return { ok: false, description: (e && e.message) || "network", status: 0 };
  } finally {
    t.done();
  }
}

// بنجيب اسم البوت من getMe لو مش متظبط في env، ونرجع للاسم المعروف لو الطلب فشل
async function getBotUsername(token) {
  if (botUsernameCache) return botUsernameCache;
  const r = await tgCall(token, "getMe", {}, 4000);
  const username = r.ok && r.result && r.result.username ? String(r.result.username) : "";
  botUsernameCache = username || FALLBACK_BOT_USERNAME;
  return botUsernameCache;
}

// تليجرام بيبعت مقاسات الصورة مرتبة من الأصغر للأكبر، بس بنحسبها بنفسنا عشان نبقى مطمنين
function pickLargestPhoto(photos) {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  let best = photos[0];
  for (const p of photos) {
    if (!p) continue;
    const a = (p.width || 0) * (p.height || 0) || p.file_size || 0;
    const b = (best.width || 0) * (best.height || 0) || best.file_size || 0;
    if (a >= b) best = p;
  }
  return best || null;
}

function guessMimeFromPath(p) {
  const s = String(p || "").toLowerCase();
  if (s.endsWith(".png")) return "image/png";
  if (s.endsWith(".webp")) return "image/webp";
  if (s.endsWith(".heic")) return "image/heic";
  if (s.endsWith(".heif")) return "image/heif";
  return "image/jpeg";
}

// تنزيل الصورة من تليجرام وتحويلها base64. بيرجع { image } أو { tooBig: true }
async function downloadPhoto(token, photo) {
  if (photo.file_size && photo.file_size > MAX_IMAGE_BYTES) return { tooBig: true };

  const info = await tgCall(token, "getFile", { file_id: photo.file_id }, FILE_TIMEOUT_MS);
  const filePath = info.ok && info.result && info.result.file_path;
  if (!filePath) {
    console.error("getFile بلا file_path:", info.description || "unknown");
    return { failed: true };
  }

  const t = timeoutSignal(FILE_TIMEOUT_MS);
  try {
    const res = await fetch(`${TELEGRAM_API}/file/bot${token}/${filePath}`, { signal: t.signal });
    if (!res.ok) {
      console.error("تنزيل الصورة فشل:", res.status);
      return { failed: true };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_IMAGE_BYTES) return { tooBig: true };
    const data = buf.toString("base64");
    if (data.length > MAX_IMAGE_B64) return { tooBig: true };
    return { image: { mimeType: guessMimeFromPath(filePath), data } };
  } catch (e) {
    console.error("تنزيل الصورة اتقطع:", e && (e.name || e.message));
    return { failed: true };
  } finally {
    t.done();
  }
}

// ===== تنظيف النص =====

// في الجروب الرسالة بتيجي "@Dahheh_bot يا" أو "/start@Dahheh_bot"،
// ولو بعتناها للموديل كده هيشوف اسم البوت ويتهته. فبنشيلهم قبل أي حاجة.
function cleanText(raw, botUsername) {
  let t = String(raw || "");

  // أمر في أول الرسالة، بالشكل /start أو /start@Dahheh_bot
  t = t.replace(/^\s*\/[A-Za-z0-9_]{1,64}(@[A-Za-z0-9_]{1,64})?(\s+|$)/, " ");

  // منشن البوت في أي مكان في الرسالة
  if (botUsername) {
    t = t.replace(new RegExp("@" + escapeRe(botUsername) + "(?![A-Za-z0-9_])", "gi"), " ");
  }

  // أي منشن تاني في أول الرسالة (زي منشن حد تاني قبل الكلام)
  t = t.replace(/^\s*(@[A-Za-z0-9_]{1,64}[\s,،:]*)+/, " ");

  return t.replace(/\s+/g, " ").trim();
}

// ===== تقسيم الرد الطويل =====

function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

function splitMessage(text, limit = MAX_MESSAGE_CHARS) {
  let rest = String(text || "").trim();
  if (!rest) return [];
  const parts = [];

  while (rest.length > limit) {
    // بنقطع عند آخر سطر جديد، وبعد كده عند آخر مسافة، وبعد كده عند الحد بالظبط
    let cut = rest.lastIndexOf("\n", limit);
    if (cut < Math.floor(limit * 0.6)) cut = rest.lastIndexOf(" ", limit);
    if (cut <= 0) cut = limit;
    // لو القطع وقع في نص إيموجي بنرجع خطوة
    if (cut > 0 && isHighSurrogate(rest.charCodeAt(cut - 1))) cut -= 1;
    if (cut <= 0) cut = limit;

    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }

  if (rest) parts.push(rest);
  return parts;
}

// ===== الإرسال =====

async function sendText(token, chatId, text, replyToMessageId) {
  const payload = {
    chat_id: chatId,
    text,
    // من غير parse_mode عن قصد: البرومبت بيمنع علامات التنسيق، وأي علامة غلط
    // مع parse_mode بتخلي تليجرام يرفض الرسالة كلها بخطأ 400
    link_preview_options: { is_disabled: false },
  };
  if (replyToMessageId) {
    payload.reply_parameters = {
      message_id: replyToMessageId,
      allow_sending_without_reply: true,
    };
  }
  return tgCall(token, "sendMessage", payload, SEND_TIMEOUT_MS);
}

async function sendAnswer(token, chatId, text, replyToMessageId) {
  const parts = splitMessage(text);
  if (parts.length === 0) return { ok: true, sent: 0 };

  let sent = 0;
  for (let i = 0; i < parts.length; i++) {
    // بنرد على رسالة المستخدم في أول جزء بس، عشان الجروب ما يتلخبطش
    const r = await sendText(token, chatId, parts[i], i === 0 ? replyToMessageId : null);
    if (!r.ok) return { ok: false, sent, description: r.description };
    sent += 1;
  }
  return { ok: true, sent };
}

function arabicFor(result) {
  const kind = result && result.kind;
  if (kind === "empty") return MSG.empty;
  if (kind === "image") return MSG.imageBad;
  if (kind === "overload") return MSG.overload;
  if (kind === "timeout") return MSG.timeout;
  if (kind === "config") return MSG.config;
  return MSG.generic;
}

// ===== الهاندلر =====

module.exports = async function handler(req, res) {
  const startedAt = Date.now();

  // فحص سريع من المتصفح أو من Vercel، مش تحديث تليجرام
  if (req.method && req.method !== "POST") {
    return respond(res, 200, { ok: true, bot: "fahmha" });
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token) {
    console.error("TELEGRAM_BOT_TOKEN مش موجود في Environment Variables");
    return respond(res, 500, { ok: false, error: "missing token" });
  }

  // لو حطيت TELEGRAM_WEBHOOK_SECRET وقت setWebhook، أي طلب من غيره بيترفض
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (secret) {
    const got = req.headers && req.headers["x-telegram-bot-api-secret-token"];
    if (got !== secret) {
      console.error("webhook secret mismatch — طلب مش من تليجرام، اتجاهل");
      return respond(res, 200, { ok: true });
    }
  }

  let update = req.body;
  if (typeof update === "string") {
    try {
      update = JSON.parse(update);
    } catch (e) {
      update = null;
    }
  }
  if (update === undefined || update === null) {
    // لو Vercel مجهزش البودي، بنقراه بنفسنا
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      update = raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error("قراءة البودي فشلت:", e && e.message);
      update = null;
    }
  }
  if (!update || typeof update !== "object") {
    return respond(res, 200, { ok: true });
  }

  // بنتجاهل التعديلات وضغطات الأزرار: الرد عليها بيعمل ردود مكررة
  const message = update.message;
  if (!message || typeof message !== "object") {
    return respond(res, 200, { ok: true });
  }

  if (update.update_id !== undefined) {
    const key = String(update.update_id);
    if (seenUpdateIds.has(key)) {
      console.log("تحديث مكرر، اتجاهل:", key);
      return respond(res, 200, { ok: true });
    }
    seenUpdateIds.add(key);
    if (seenUpdateIds.size > 200) {
      const first = seenUpdateIds.values().next().value;
      seenUpdateIds.delete(first);
    }
  }

  const chat = message.chat || {};
  const chatId = chat.id;
  const chatType = chat.type || "private";
  const messageId = message.message_id;
  const from = message.from || {};

  if (!chatId) return respond(res, 200, { ok: true });

  // القنوات مش بتتكلم مع البوت
  if (chatType === "channel") return respond(res, 200, { ok: true });

  // أي رسالة من بوت تاني بتتجاهل، وإلا الاتنين يردوا على بعض في حلقة مقفولة
  if (from.is_bot) return respond(res, 200, { ok: true });

  // النص ممكن ييجي في text، ولو معاها صورة بييجي في caption
  const rawText =
    (typeof message.text === "string" && message.text) ||
    (typeof message.caption === "string" && message.caption) ||
    "";
  const photo = pickLargestPhoto(message.photo);

  // لا كلام ولا صورة (ستيكر، انضمام للجروب، صوت) — مفيش حاجة نرد عليها
  if (!rawText.trim() && !photo) return respond(res, 200, { ok: true });

  const botUsername = await getBotUsername(token);
  const question = cleanText(rawText, botUsername);

  // /start أو /help: الكلام كله اتشال، فبنرد بترحيب بدل ما نسكت
  if (!question && !photo) {
    const r = await sendText(token, chatId, MSG.welcome, messageId);
    if (!r.ok) console.error("إرسال الترحيب فشل:", r.description);
    return respond(res, 200, { ok: true });
  }

  // ميزانية الشغل كله. البوت بيقدر يقللها من BOT_BUDGET_MS لو حابب
  const totalBudget = clampNumber(process.env.BOT_BUDGET_MS, 10000, MAX_BUDGET_MS, DEFAULT_BUDGET_MS);
  // بنسيب SEND_RESERVE_MS للإرسال، والباقي للموديل
  const brainBudget = Math.min(totalBudget, MAX_BUDGET_MS) - (Date.now() - startedAt) - SEND_RESERVE_MS;

  // لو الصورة خدت وقت طويل ومبقى مش فاضل وقت للموديل، بنقول للمستخدم بصراحة
  if (brainBudget < MIN_BRAIN_BUDGET_MS) {
    console.error("الميزانية خلصت قبل ما نكلم الموديل، الفاضي:", brainBudget);
    await sendText(token, chatId, MSG.timeout, messageId);
    return respond(res, 200, { ok: true, answered: false });
  }

  try {
    // typing: حاجة رخيصة، وبنستناها بمهلة قصيرة عشان ما تعطلش الشغل
    const typing = tgCall(token, "sendChatAction", { chat_id: chatId, action: "typing" }, TYPING_TIMEOUT_MS)
      .catch(() => ({ ok: false }));
    await withDeadline(typing, TYPING_TIMEOUT_MS + 500, { ok: false });

    let image = null;
    if (photo) {
      const got = await downloadPhoto(token, photo);
      if (got.tooBig) {
        const r = await sendText(token, chatId, MSG.imageTooBig, messageId);
        if (!r.ok) console.error("إرسال تحذير الصورة فشل:", r.description);
        return respond(res, 200, { ok: true });
      }
      if (got.failed) {
        const r = await sendText(token, chatId, MSG.imageBad, messageId);
        if (!r.ok) console.error("إرسال تحذير الصورة فشل:", r.description);
        return respond(res, 200, { ok: true });
      }
      image = got.image || null;
    }

    // القلب: بنستنى الموديل، ومهما حصل بنرجع نتيجة، مش بنرمي استثناء للسكوت
    const result = await withDeadline(
      askBrain({
        question,
        image,
        history: [],
        budgetMs: brainBudget,
      }).catch((e) => {
        console.error("askBrain رمى استثناء:", e && (e.message || e));
        return { ok: false, kind: "error", error: (e && e.message) || "brain threw" };
      }),
      brainBudget + 1500,
      { ok: false, kind: "timeout", error: "deadline" }
    );

    if (!result || !result.ok) {
      console.error("الرد فشل:", (result && result.kind) || "unknown", (result && result.error) || "");
      const r = await sendText(token, chatId, arabicFor(result), messageId);
      if (!r.ok) console.error("إرسال رسالة الخطأ فشل:", r.description);
      return respond(res, 200, { ok: true, answered: false });
    }

    const sent = await sendAnswer(token, chatId, result.answer, messageId);
    if (!sent.ok) console.error("إرسال الرد فشل بعد", sent.sent, "جزء:", sent.description);

    // الرد اتبعت خلاص، دلوقتي بس نرجّع 200 لتليجرام
    return respond(res, 200, { ok: true, answered: true, parts: sent.sent });
  } catch (err) {
    // أي حاجة وقعت: لازم المستخدم يشوف رسالة عربية مفهومة، مش سكوت
    console.error("خطأ غير متوقع في هاندلر التليجرام:", err && (err.stack || err.message || err));
    try {
      const r = await sendText(token, chatId, MSG.generic, messageId);
      if (!r.ok) console.error("حتى رسالة الخطأ مش اتبعتت:", r.description);
    } catch (e2) {
      console.error("فشل إرسال رسالة الخطأ:", e2 && e2.message);
    }
    return respond(res, 200, { ok: true, answered: false });
  }
};
