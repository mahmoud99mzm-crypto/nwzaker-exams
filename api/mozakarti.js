/* =====================================================================
   مذاكرتي - بوت تليجرام على Vercel (ويب هوك)
   ---------------------------------------------------------------------
   • بيرد بنفس عقل «دحيح» اللي في /api/duhha: نفس البرومبت، نفس مفاتيح
     الموديل، نفس منطق عدّ الطلاب والامتحانات. مفيش نسخة تانية من البرومبت
     هنا، فلو عدّلت دحيح، البوت بيتعدل معاه لوحده.
   • من غير أي مكتبة خارجية: fetch بس (زي باقي ملفات api/).
   • تليجرام بيسمح بـ4096 حرف للرسالة الواحدة → الرد الطويل بيتقسم.
   • الرد بيتوقف عند 20 ثانية كحد أقصى، وتليجرام بيستنى 60 ثانية،
     فمفيش إعادة إرسال ولا رسائل مكررة.
   ===================================================================== */

const BOT_NAME = "مذاكرتي";
const SITE_URL = "https://mozakarti.vercel.app/quize/";
const TG_BASE = "https://api.telegram.org";

const MAX_TG_CHARS = 4000;        // 4096 حد تليجرام، بنسيب هامش للإيموجي
const BRAIN_BUDGET_MS = 20000;    // أقصى وقت للموديل
const TG_TIMEOUT_MS = 8000;       // أقصى وقت لنداء تليجرام
const HISTORY_TURNS = 6;          // آخر 6 رسايد بتتبعت للموديل كسياق
const HISTORY_TTL_MS = 2 * 60 * 60 * 1000;

/* ------------------------- إعدادات البيئة ------------------------- */

function botToken() {
  return (process.env.MOZAKARTI_BOT_TOKEN || "").trim();
}

function webhookSecret() {
  return (process.env.MOZAKARTI_WEBHOOK_SECRET || "").trim();
}

function brainUrl(host) {
  const custom = (process.env.MOZAKARTI_BRAIN_URL || "").trim();
  if (custom) return custom;
  return "https://" + host + "/api/duhha";
}

/* ------------------------- أدوات صغيرة ------------------------- */

function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

function header(req, name) {
  const h = req.headers || {};
  return h[name] || h[name.toLowerCase()] || h[name.toUpperCase()] || "";
}

function requestHost(req) {
  return header(req, "x-forwarded-host") || header(req, "host") || "";
}

function queryOf(req) {
  const out = {};
  const url = String(req.url || "");
  const q = url.indexOf("?");
  if (q > -1) {
    for (const part of url.slice(q + 1).split("&")) {
      if (!part) continue;
      const i = part.indexOf("=");
      const k = decodeURIComponent(i === -1 ? part : part.slice(0, i));
      const v = decodeURIComponent(i === -1 ? "" : part.slice(i + 1));
      out[k] = v;
    }
  }
  // req.query بتاعت Vercel بتكمّل على اللي طلع من الرابط
  if (req.query && typeof req.query === "object") {
    for (const k of Object.keys(req.query)) {
      if (out[k] === undefined) out[k] = req.query[k];
    }
  }
  return out;
}

async function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch (e) { return null; }
  }
  if (Buffer.isBuffer(req.body)) {
    try { return JSON.parse(req.body.toString("utf8")); } catch (e) { return null; }
  }
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

/* ------------------------- نداءات تليجرام ------------------------- */

async function tgCall(method, payload, timeoutMs) {
  const token = botToken();
  if (!token) return { ok: false, description: "MOZAKARTI_BOT_TOKEN مش متظبط" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || TG_TIMEOUT_MS);
  try {
    const r = await fetch(TG_BASE + "/bot" + token + "/" + method, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => null);
    if (data && typeof data === "object") return data;
    return { ok: false, description: "رد غير مفهوم من تليجرام (" + r.status + ")" };
  } catch (e) {
    return { ok: false, description: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

/* اسم البوت (@username) - بنجيبه مرة واحدة وبنخزنه */
let botUsernameCache = { value: null, at: 0 };
async function botUsername() {
  const now = Date.now();
  if (botUsernameCache.value && now - botUsernameCache.at < 3600000) return botUsernameCache.value;
  const me = await tgCall("getMe", {}, 6000);
  const name = me && me.ok && me.result ? me.result.username || null : null;
  if (name) botUsernameCache = { value: name, at: now };
  return name;
}

/* ------------------------- تقسيم الرد الطويل ------------------------- */

function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff;
}

function splitMessage(text, limit) {
  const max = limit || MAX_TG_CHARS;
  let rest = String(text || "").replace(/\r\n/g, "\n").trim();
  if (!rest) return [];
  const parts = [];

  while (rest.length > max) {
    // نقطع عند آخر سطر جديد، وبعدين آخر مسافة، وبعدين عند الحد بالظبط
    let cut = rest.lastIndexOf("\n", max);
    if (cut < Math.floor(max * 0.6)) cut = rest.lastIndexOf(" ", max);
    if (cut <= 0) cut = max;
    // لو القطع وقع في نص إيموجي (surrogate pair) نرجع خطوة
    if (cut > 0 && isHighSurrogate(rest.charCodeAt(cut - 1))) cut -= 1;
    if (cut <= 0) cut = max;

    const piece = rest.slice(0, cut).trim();
    if (piece) parts.push(piece);
    rest = rest.slice(cut).trim();
  }

  if (rest) parts.push(rest);
  return parts;
}

async function sendText(chatId, text, replyToMessageId) {
  const payload = {
    chat_id: chatId,
    text,
    // من غير parse_mode عن قصد: أي علامة تنسيق غلط بتخلي تليجرام يرفض الرسالة كلها
    link_preview_options: { is_disabled: true },
  };
  if (replyToMessageId) {
    payload.reply_parameters = { message_id: replyToMessageId, allow_sending_without_reply: true };
  }
  return tgCall("sendMessage", payload);
}

async function sendAnswer(chatId, text, replyToMessageId) {
  const parts = splitMessage(text);
  if (!parts.length) return { ok: true, sent: 0 };

  let sent = 0;
  for (let i = 0; i < parts.length; i++) {
    // الرد على رسالة المستخدم في أول جزء بس
    const r = await sendText(chatId, parts[i], i === 0 ? replyToMessageId : null);
    if (!r.ok) return { ok: false, sent, description: r.description || "" };
    sent += 1;
  }
  return { ok: true, sent };
}

/* ------------------------- الذاكرة القصيرة ------------------------- */

const historyStore = new Map(); // chatId -> { at, turns: [{role, text}] }

function getHistory(chatId) {
  const rec = historyStore.get(chatId);
  if (!rec) return [];
  if (Date.now() - rec.at > HISTORY_TTL_MS) {
    historyStore.delete(chatId);
    return [];
  }
  return rec.turns.slice(-HISTORY_TURNS);
}

function rememberTurn(chatId, userText, botText) {
  const rec = historyStore.get(chatId) || { at: Date.now(), turns: [] };
  rec.at = Date.now();
  rec.turns.push({ role: "user", text: String(userText).slice(0, 800) });
  rec.turns.push({ role: "model", text: String(botText).slice(0, 800) });
  if (rec.turns.length > HISTORY_TURNS * 2) rec.turns = rec.turns.slice(-HISTORY_TURNS * 2);
  historyStore.set(chatId, rec);

  // مانسيبش الذاكرة تكبر على الفاضي (النسخة بتعيش دقايق وبتتصفّر لوحدها)
  if (historyStore.size > 300) {
    const oldest = historyStore.keys().next().value;
    historyStore.delete(oldest);
  }
}

const seenUpdates = new Map(); // update_id -> time
function alreadyHandled(updateId) {
  if (updateId === undefined || updateId === null) return false;
  const key = String(updateId);
  const now = Date.now();
  if (seenUpdates.has(key)) return true;
  seenUpdates.set(key, now);
  if (seenUpdates.size > 500) {
    for (const [k, t] of seenUpdates) {
      if (now - t > 10 * 60 * 1000) seenUpdates.delete(k);
    }
  }
  return false;
}

/* ------------------------- عقل دحيح ------------------------- */

async function askBrain(host, message, history) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BRAIN_BUDGET_MS);
  try {
    const r = await fetch(brainUrl(host), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ message, history, stream: false }),
      signal: ctrl.signal,
    });
    const data = await r.json().catch(() => null);
    if (r.ok && data && data.ok && data.answer) {
      return { ok: true, answer: String(data.answer) };
    }
    return {
      ok: false,
      status: r.status,
      error: (data && (data.error || data.code)) || "",
    };
  } catch (e) {
    const aborted = e && (e.name === "AbortError" || /abort/i.test(String(e.message || "")));
    return { ok: false, timeout: aborted, error: String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------- رسايل البوت ------------------------- */

const MSG = {
  welcome:
    "أهلًا 👋 أنا «" + BOT_NAME + "»، مساعد المذاكرة بتاع منصة مذاكرتي.\n\n" +
    "اسألني أي حاجة في المنهج أو في المنصة وأنا أجاوبك:\n" +
    "• «اشرحلي درس الكهرباء»\n" +
    "• «امتحان الجبر فيه كام سؤال؟»\n" +
    "• «قولي أسئلة أذاكر بيها الأحياء»\n\n" +
    "المنصة: " + SITE_URL + "\n\n" +
    "أوامر سريعة: /help و /id",
  empty: "مفيش نص أوصله 🙏 ابعت سؤالك مكتوب وأنا أجاوبك.",
  nonText: "برد على الكلام المكتوب بس دلوقتي 🙏 اكتب سؤالك وأنا معاك.",
  busy: "المساعد عليه ضغط دلوقتي. استنى دقيقة وجرّب تاني.",
  timeout: "السؤال خد وقت أطول من اللازم. جرّب تسأل أقصر شوية.",
  config: "المساعد مش متظبط على السيرفر (مفتاح الموديل ناقص). قول للمهندس محمود.",
  generic: "حصلت مشكلة وأنا بجهز الرد. جرّب تاني بعد لحظة.",
};

function helpText(username) {
  const mention = username ? "@" + username : "اسم البوت مع @";
  return (
    "طريقة الاستخدام:\n" +
    "1) اكتب سؤالك في رسالة عادية وأنا أرد عليك.\n" +
    "2) في الجروبات: اكتب " + mention + " أو اعمل Reply على رسالة البوت.\n" +
    "3) /id بيوريك رقم الشات.\n\n" +
    "أنا بفهم في المنهج وفي حاجات المنصة: الامتحانات، الفيديوهات، وعدد الأسئلة."
  );
}

/* ------------------------- الويب هوك ------------------------- */

async function handleMessage(host, update) {
  const msg = update.message || update.edited_message;
  if (!msg || !msg.chat) return { ok: true, skipped: "no-message" };

  const chat = msg.chat;
  const chatId = chat.id;
  const messageId = msg.message_id;
  const from = msg.from || {};

  if (from.is_bot) return { ok: true, skipped: "from-bot" };

  const chatType = chat.type || "private";
  const text = String(msg.text || "").trim();
  const username = await botUsername();

  // في الجروبات: نرد بس لو البوت مذكور أو الرسالة رد على رسالة البوت أو أمر
  if (chatType !== "private") {
    const repliedToBot =
      msg.reply_to_message && msg.reply_to_message.from && msg.reply_to_message.from.is_bot === true;
    const mentioned = username ? text.toLowerCase().indexOf("@" + username.toLowerCase()) > -1 : false;
    const isCommand = text.charAt(0) === "/";
    if (!repliedToBot && !mentioned && !isCommand) return { ok: true, skipped: "group-not-addressed" };
  }

  if (!text) {
    if (msg.photo || msg.voice || msg.audio || msg.document || msg.video || msg.sticker) {
      await sendText(chatId, MSG.nonText, messageId);
      return { ok: true, replied: "non-text" };
    }
    await sendText(chatId, MSG.empty, messageId);
    return { ok: true, replied: "empty" };
  }

  const command = text.match(/^\/([A-Za-z0-9_]{1,32})(?:@[A-Za-z0-9_]{1,64})?(?:\s+([\s\S]*))?$/);
  if (command) {
    const name = command[1].toLowerCase();
    const rest = String(command[2] || "").trim();
    if (name === "start" || name === "help" || name === "about") {
      const body = name === "help" ? helpText(username) : MSG.welcome;
      await sendText(chatId, body, messageId);
      return { ok: true, replied: "command-" + name };
    }
    if (name === "id" || name === "chatid") {
      await sendText(chatId, "رقم الشات: " + chatId + "\nنوعه: " + chatType, messageId);
      return { ok: true, replied: "command-id" };
    }
    if (!rest) {
      await sendText(chatId, helpText(username), messageId);
      return { ok: true, replied: "command-unknown" };
    }
    // أمر فيه سؤال وراه: بنمشي بيه كسؤال عادي
  }

  // شيل @username لو مذكور في النص
  let question = text;
  if (username) question = question.replace(new RegExp("@" + username + "\\b", "gi"), "").trim();
  if (command && command[2]) question = String(command[2]).trim();
  if (!question) {
    await sendText(chatId, helpText(username), messageId);
    return { ok: true, replied: "empty-after-strip" };
  }

  // مؤشر «بيكتب…» عشان المستخدم يشوف إن فيه حاجة بتحصل
  tgCall("sendChatAction", { chat_id: chatId, action: "typing" }, 4000).catch(() => {});

  const history = getHistory(chatId);
  const result = await askBrain(host, question.slice(0, 1500), history);

  if (!result.ok) {
    let body = MSG.generic;
    if (result.timeout) body = MSG.timeout;
    else if (result.status === 500 && /NO_KEY|مفتاح/.test(String(result.error || ""))) body = MSG.config;
    else if (result.status === 429 || result.status === 503) body = MSG.busy;
    await sendText(chatId, body, messageId);
    return { ok: true, replied: "error", status: result.status || null, timeout: !!result.timeout };
  }

  const sent = await sendAnswer(chatId, result.answer, messageId);
  if (sent.ok) rememberTurn(chatId, question, result.answer);

  return { ok: true, replied: "answer", chunks: sent.sent || 0 };
}

/* ------------------------- الهاندلر ------------------------- */

module.exports = async function handler(req, res) {
  const host = requestHost(req);

  /* ---------- GET: فحص + تنصيب الويب هوك ---------- */
  if (req.method === "GET" || req.method === "HEAD") {
    const q = queryOf(req);

    if (q.setup !== undefined) {
      if (!botToken()) {
        return json(res, 200, { ok: false, step: "env", error: "حط MOZAKARTI_BOT_TOKEN في Environment Variables على Vercel الأول." });
      }
      const secret = webhookSecret();
      if (secret && q.key !== secret) {
        return json(res, 200, { ok: false, step: "auth", error: "الرابط محتاج ?setup=1&key=<MOZAKARTI_WEBHOOK_SECRET>" });
      }

      const url = "https://" + host + "/api/mozakarti";
      const payload = {
        url,
        allowed_updates: ["message"],
        drop_pending_updates: true,
        max_connections: 20,
      };
      if (secret) payload.secret_token = secret;

      const set = await tgCall("setWebhook", payload, 10000);
      const info = await tgCall("getWebhookInfo", {}, 8000);
      const me = await tgCall("getMe", {}, 8000);

      return json(res, 200, {
        ok: set.ok === true,
        step: set.ok === true ? "done" : "setWebhook",
        bot: me && me.result ? me.result.username : null,
        bot_name: me && me.result ? me.result.first_name : null,
        webhook_url: url,
        secret_token: secret ? "set" : "none",
        telegram: set,
        info: info && info.result ? info.result : info,
      });
    }

    if (q.diag !== undefined) {
      const env = {
        MOZAKARTI_BOT_TOKEN: !!botToken(),
        MOZAKARTI_WEBHOOK_SECRET: !!webhookSecret(),
        MOZAKARTI_BRAIN_URL: (process.env.MOZAKARTI_BRAIN_URL || "").trim() || "(افتراضي: /api/duhha)",
        GEMINI_API_KEY: !!(process.env.GEMINI_API_KEY || "").trim(),
        GROQ_API_KEY: !!(process.env.GROQ_API_KEY || "").trim(),
      };
      const me = botToken() ? await tgCall("getMe", {}, 6000) : { ok: false };
      const info = botToken() ? await tgCall("getWebhookInfo", {}, 6000) : { ok: false };

      let brain = { ok: false };
      try {
        const r = await fetch("https://" + host + "/api/duhha?ping=1", { headers: { Accept: "application/json" } });
        brain = await r.json().catch(() => ({ ok: false, status: r.status }));
      } catch (e) {
        brain = { ok: false, error: String((e && e.message) || e) };
      }

      return json(res, 200, {
        ok: !!(me && me.ok && me.ok === true),
        env,
        bot: me && me.result ? me.result.username : null,
        webhook: info && info.result ? info.result : null,
        brain,
      });
    }

    const username = botToken() ? await botUsername() : null;
    return json(res, 200, {
      ok: true,
      bot: username,
      name: BOT_NAME,
      note: "افتح ?diag=1 للفحص، أو ?setup=1 (ومعاه &key=…) لتنصيب الويب هوك.",
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  /* ---------- POST: ويب هوك تليجرام ---------- */
  res.setHeader("Cache-Control", "no-store");

  const secret = webhookSecret();
  if (secret) {
    const got = header(req, "x-telegram-bot-api-secret-token");
    if (got !== secret) return json(res, 401, { ok: false, error: "unauthorized" });
  }

  let update = null;
  try {
    update = await readBody(req);
  } catch (e) {
    update = null;
  }
  if (!update || typeof update !== "object") return json(res, 200, { ok: true, skipped: "bad-body" });

  if (alreadyHandled(update.update_id)) return json(res, 200, { ok: true, skipped: "duplicate" });

  try {
    const result = await handleMessage(host, update);
    return json(res, 200, result);
  } catch (err) {
    console.error("mozakarti handler error:", (err && (err.stack || err.message)) || err);
    const msg = update.message;
    if (msg && msg.chat && msg.chat.id && msg.text) {
      try { await sendText(msg.chat.id, MSG.generic, msg.message_id); } catch (e) {}
    }
    // دايمًا 200 عشان تليجرام مايعملش إعادة إرسال ويعمل رسايل مكررة
    return json(res, 200, { ok: true, replied: "exception" });
  }
};

/* مدة التنفيذ: تليجرام بيستنى 60 ثانية، وإحنا طالبين 30 (وبنسيب 10 احتياطي). */
module.exports.config = { maxDuration: 30 };
