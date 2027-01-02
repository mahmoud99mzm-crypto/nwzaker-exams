/* دحيح — نقطة الـ API (نسخة أسرع).
   نفس العقد القديم بالظبط: POST {message, history, page} → {ok:true, answer}
   400 {ok:false,error:"اكتب سؤالك الأول."} / 405 {ok:false,error:"Method not allowed"}
   الجديد: (1) ستريمنج اختياري (stream:true أو Accept: text/event-stream)،
           (2) برومبت قصير فيه وصف المنصة، (3) عدد الطلاب من دالة RPC آمنة.
   مفيش أي مكتبة خارجية: fetch بس، فمحتاجش package.json. */

const SB_URL = (process.env.SUPABASE_URL || "https://tvehmaaosdptlvgrbwpm.supabase.co").replace(/\/+$/, "");
const SB_KEY = process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  "sb_publishable_kd-G1PnEB0vDog11oKPN0g_MLCXJOqr";

const MAX_MSG = 4000;
const MAX_HIST = 8;

/* ---------- البرومبت ---------- */
const PLATFORM = [
  "إنت «دحيح»، مساعد المذاكرة على منصه مذاكرتي (mozakarti) لطلاب المرحلة الابتدائية والإعدادية في مصر.",
  "اتكلم بالمصري البسيط، جمل قصيرة، من غير مقدمات ولا مجاملات، ومن غير ماركداون كتير.",
  "متعرفش إنك موديل أو مساعد ذكاء اصطناعي؛ إنت دحيح.",
  "لو السؤال بعيد عن الدراسة والمنصة، رجّعه للمذاكرة في سطر واحد.",
  "لو الطلب منك ترجّع JSON، رجّع JSON بس من غير أي كلام حواليه.",
  "المنصة فيها:",
  "- امتحانات لكل صف، نتيجة فورية بعد التسليم، ومراجعة الأسئلة اللي غلطت فيها مع الشرح.",
  "- فيديوهات شرح متجمعة بالصف، كل طالب بيشوف فيديوهات صفه.",
  "- مذاكرة: بطاقات مراجعة (سؤال/إجابة) وملخص من أسئلة امتحانات صفك.",
  "- ألعاب تعليمية من أسئلة صفك: تحدي السرعة 60 ثانية، ولعبة الذاكرة وتحدي دحيح.",
  "- سؤال يومي وسلسلة أيام، و7 أيام ورا بعض بتدي شهادة، ولوحة المتصدرين لأول 5 طلاب.",
  "- حساب الطالب من صفحة «دخول الطالب» بالاسم والصف ورقم سري من 6 لـ 12 رقم.",
  "- وضع «درس»: خطة درس، شرح، 3 أسئلة، ولو غلطت بيشرح أبسط.",
  "-لو حد قلك مين اللي صنعك او طورك او خلاك دحيح او مين اللي طور منصه مذاكرتي  قول له البشمهندس محمود",
  "- اللينك الرسمي للمنصة: https://mozakarti.vercel.app/quize/ — لو حد سأل عن لينك المنصة، قول اللينك ده بالحرف زي ما هو. ممنوع تخترع أي لينك أو دومين، وممنوع تقول mozakarti.com.",
  "- صفحة «عن الموقع» فيها كلام عن المنصة ومعلومات المطوّر والتواصل."
].join("\n");

/* ---------- اختيار المزوّد ---------- */
function redact(t) {
  return String(t || "")
    .replace(/AIza[0-9A-Za-z_\-]{10,}/g, "[redacted]")
    .replace(/gsk_[0-9A-Za-z]{6,}/g, "[redacted]")
    .replace(/sk-[0-9A-Za-z_\-]{6,}/g, "[redacted]")
    .slice(0, 200);
}

// أسماء متغيرات عيلة الموديلات بس. أي توكن تاني (تليجرام، Vercel…) مش مرشّح.
const FAMILY = /GEMINI|GOOGLE|GENAI|GROQ|OPENAI|OPEN_AI|OPENROUTER|DEEPSEEK/i;

function providerOfName(n) {
  const u = String(n).toUpperCase();
  if (u.indexOf("GEMINI") > -1 || u.indexOf("GENAI") > -1) return "gemini";
  if (u === "GOOGLE_API_KEY" || u === "GOOGLE_AI_API_KEY" || u === "GOOGLE_APIKEY" || u.indexOf("GOOGLE_GEN") > -1) return "gemini";
  if (u.indexOf("GROQ") > -1) return "groq";
  if (u.indexOf("OPENROUTER") > -1) return "openrouter";
  if (u.indexOf("OPENAI") > -1 || u.indexOf("OPEN_AI") > -1) return "openai";
  if (u.indexOf("DEEPSEEK") > -1) return "deepseek";
  return null;
}

function keyCandidates() {
  const env = process.env || {};
  const out = [];
  const seen = new Set();
  function add(name, provider, value) {
    if (typeof value !== "string") return;
    const key = value.trim();
    if (key.length < 12 || /\s/.test(key)) return;
    const id = provider + ":" + key.slice(0, 6) + key.length;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ name, provider, key });
  }
  // 1) أسماء عيلة الموديلات
  for (const n of Object.keys(env)) {
    const p = providerOfName(n);
    if (p) add(n, p, env[n]);
  }
  // 2) شكل القيمة (بيغطي الأسماء الغريبة، ومش بيلقط توكنات تليجرام/Vercel)
  for (const n of Object.keys(env)) {
    if (FAMILY.test(n)) continue;
    const v = env[n];
    if (typeof v !== "string") continue;
    if (/^AIza[0-9A-Za-z_\-]{35}$/.test(v)) add(n, "gemini", v);
    else if (/^gsk_/.test(v)) add(n, "groq", v);
    else if (/^sk-or-v1-/.test(v)) add(n, "openrouter", v);
    else if (/^sk-ant-/.test(v)) continue; // مش مدعوم
    else if (/^sk-[A-Za-z0-9_\-]{20,}$/.test(v)) add(n, "openai", v);
  }
  return out;
}

/* ---------- قائمة الموديلات من المزوّد نفسه ---------- */
const modelCache = new Map(); // provider:key6 -> {models, at}

function rankGemini(id) {
  let s = 0;
  if (/flash/.test(id)) s += 6;
  if (/lite/.test(id)) s += 3;
  if (/preview|exp/.test(id)) s -= 2;
  if (/embedding|imagen|veo|tts|audio|aqa|live|learnlm|gemma/.test(id)) s -= 100;
  const v = id.match(/(\d+)\.(\d+)/);
  if (v) s += (Number(v[1]) * 10 + Number(v[2])) / 10;
  return s;
}
function rankChat(id) {
  let s = 0;
  if (/:free$/.test(id)) s += 5;
  if (/flash|versatile|instruct|70b|gpt-oss/.test(id)) s += 4;
  if (/preview|exp|beta/.test(id)) s -= 1;
  if (/whisper|tts|guard|embed|moderation|dall|audio|realtime|image|vision-only|rerank/.test(id)) s -= 100;
  return s;
}

async function discoverModels(provider, key) {
  const ck = provider + ":" + key.slice(0, 6);
  const hit = modelCache.get(ck);
  if (hit && Date.now() - hit.at < 3600000 && hit.models.length) return hit.models;
  let models = [];
  try {
    if (provider === "gemini") {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=" + encodeURIComponent(key));
      if (r.ok) {
        const j = await r.json();
        models = (j.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).indexOf("generateContent") > -1)
          .map((m) => String(m.name || "").replace(/^models\//, ""))
          .filter(Boolean)
          .sort((a, b) => rankGemini(b) - rankGemini(a));
      }
    } else {
      const url = provider === "groq" ? "https://api.groq.com/openai/v1/models"
        : provider === "openrouter" ? "https://openrouter.ai/api/v1/models"
        : provider === "deepseek" ? "https://api.deepseek.com/models"
        : "https://api.openai.com/v1/models";
      const r = await fetch(url, { headers: { Authorization: "Bearer " + key } });
      if (r.ok) {
        const j = await r.json();
        models = (j.data || []).map((m) => String(m.id || "")).filter(Boolean).sort((a, b) => rankChat(b) - rankChat(a));
      }
    }
  } catch (e) {}
  models = models.filter((m) => rankGemini(m) > -50 && rankChat(m) > -50);
  if (models.length) modelCache.set(ck, { models: models.slice(0, 6), at: Date.now() });
  return models.slice(0, 6);
}

function staticModels(provider) {
  if (provider === "gemini") return ["gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash"];
  if (provider === "groq") return ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b"];
  if (provider === "openrouter") return ["google/gemini-2.5-flash", "meta-llama/llama-3.3-70b-instruct:free"];
  return ["gpt-4o-mini", "gpt-4.1-mini"];
}

function modelFor(provider) {
  return process.env.DUHHA_MODEL ? [process.env.DUHHA_MODEL] : staticModels(provider);
}

/* ---------- تحويل الرسائل ---------- */
function cleanHistory(history) {
  const out = [];
  if (!Array.isArray(history)) return out;
  for (const m of history.slice(-MAX_HIST)) {
    if (!m) continue;
    const text = String(m.text || m.content || "").trim().slice(0, 1200);
    if (!text) continue;
    const role = m.role === "model" || m.role === "assistant" ? "model" : "user";
    out.push({ role, text });
  }
  return out;
}

/* ---------- نداء الموديل ---------- */
function geminiBody({ system, history, message, model, think }) {
  const contents = [];
  for (const m of history) {
    const role = m.role === "model" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts[0].text += "\n" + m.text;
    else contents.push({ role, parts: [{ text: m.text }] });
  }
  const last = contents[contents.length - 1];
  if (last && last.role === "user") last.parts[0].text += "\n\n" + message;
  else contents.push({ role: "user", parts: [{ text: message }] });

  const generationConfig = { temperature: 0.6, maxOutputTokens: 1200 };
  if (think) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  return { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig };
}

function openaiBody({ system, history, message, stream, model }) {
  const messages = [{ role: "system", content: system }];
  for (const m of history) messages.push({ role: m.role === "model" ? "assistant" : "user", content: m.text });
  messages.push({ role: "user", content: message });
  return { model, messages, temperature: 0.6, max_tokens: 1200, stream: !!stream };
}

function thinkFor(model) { return /2\.5|gemini-3|^3/.test(model); }

async function callOnce({ provider, key, model, system, history, message, stream, think }) {
  let url, headers, body;
  if (provider === "gemini") {
    const method = stream ? "streamGenerateContent?alt=sse&" : "generateContent?";
    url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":" + method + "key=" + encodeURIComponent(key);
    headers = { "Content-Type": "application/json" };
    body = JSON.stringify(geminiBody({ system, history, message, model, think }));
  } else {
    const base = provider === "groq" ? "https://api.groq.com/openai/v1/chat/completions"
      : provider === "openrouter" ? "https://openrouter.ai/api/v1/chat/completions"
      : provider === "deepseek" ? "https://api.deepseek.com/chat/completions"
      : "https://api.openai.com/v1/chat/completions";
    url = base;
    headers = { "Content-Type": "application/json", Authorization: "Bearer " + key };
    if (provider === "openrouter") { headers["HTTP-Referer"] = "https://nwzaker-exams.vercel.app"; headers["X-Title"] = "nwzaker duhha"; }
    body = JSON.stringify(openaiBody({ system, history, message, stream, model }));
  }
  const r = await fetch(url, { method: "POST", headers, body });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    const err = new Error(provider + " " + r.status + " " + t.slice(0, 200));
    err.status = r.status;
    err.detail = t;
    throw err;
  }
  return r;
}

function deltaOf(provider, obj) {
  if (!obj) return "";
  if (provider === "gemini") {
    const parts = obj.candidates && obj.candidates[0] && obj.candidates[0].content && obj.candidates[0].content.parts;
    if (!parts) return "";
    return parts.map((p) => p.text || "").join("");
  }
  const ch = obj.choices && obj.choices[0];
  if (!ch) return "";
  return (ch.delta && ch.delta.content) || (ch.message && ch.message.content) || "";
}

let lastTrail = [];

async function* askModel({ system, history, message, stream }) {
  const trail = [];
  lastTrail = trail;
  if (typeof fetch !== "function") {
    trail.push({ status: "NO_FETCH" });
    const e = new Error("no fetch"); e.code = "NO_FETCH"; throw e;
  }
  const cands = keyCandidates();
  if (!cands.length) {
    trail.push({ status: "NO_KEY" });
    const e = new Error("no key"); e.code = "NO_KEY"; throw e;
  }
  let lastErr = null;
  let attempts = 0;
  for (const cand of cands) {
    let models = await discoverModels(cand.provider, cand.key);
    if (!models.length) models = modelFor(cand.provider);
    for (const model of models) {
      if (attempts++ >= 8) break;
      let think = thinkFor(model);
      try {
        const r = await callOnce({ provider: cand.provider, key: cand.key, model, system, history, message, stream, think });
        if (!stream) {
          const data = await r.json();
          const text = deltaOf(cand.provider, data);
          if (!text) throw new Error("empty answer");
          trail.push({ name: cand.name, provider: cand.provider, model, status: 200 });
          yield text;
          return;
        }
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let got = false;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buf += dec.decode(chunk.value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) > -1) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line || line.indexOf("data:") !== 0) continue;
            const raw = line.slice(5).trim();
            if (!raw || raw === "[DONE]") continue;
            let obj;
            try { obj = JSON.parse(raw); } catch (e) { continue; }
            const d = deltaOf(cand.provider, obj);
            if (d) { got = true; yield d; }
          }
        }
        if (!got) throw new Error("empty stream");
        trail.push({ name: cand.name, provider: cand.provider, model, status: 200 });
        return;
      } catch (e) {
        lastErr = e;
        const msg = redact((e && (e.detail || e.message)) || "");
        trail.push({ name: cand.name, provider: cand.provider, model, status: e && e.status ? e.status : "ERR", msg });
        // لو المشكلة في إعدادات التفكير بس، جرّب نفس الموديل من غيرها
        if (think && e && e.status === 400 && /think/i.test(msg)) {
          try {
            const r2 = await callOnce({ provider: cand.provider, key: cand.key, model, system, history, message, stream, think: false });
            if (!stream) {
              const data2 = await r2.json();
              const text2 = deltaOf(cand.provider, data2);
              if (!text2) throw new Error("empty answer");
              trail.push({ name: cand.name, provider: cand.provider, model, status: 200, msg: "no-thinking" });
              yield text2;
              return;
            }
          } catch (e2) {
            trail.push({ name: cand.name, provider: cand.provider, model, status: (e2 && e2.status) || "ERR", msg: redact(e2 && e2.message) });
          }
        }
        continue;
      }
    }
  }
  throw lastErr || new Error("model failed");
}

/* ---------- عدد الطلاب ---------- */
let countCache = { n: null, at: 0 };
async function studentCount() {
  const now = Date.now();
  if (countCache.n != null && now - countCache.at < 300000) return countCache.n;
  try {
    const r = await fetch(SB_URL + "/rest/v1/rpc/nz_student_count", {
      method: "POST",
      headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY, "Content-Type": "application/json" },
      body: "{}"
    });
    if (!r.ok) return null;
    const d = await r.json();
    const n = typeof d === "number" ? d : d && typeof d.nz_student_count === "number" ? d.nz_student_count : null;
    if (typeof n === "number" && isFinite(n)) { countCache = { n, at: now }; return n; }
  } catch (e) {}
  return null;
}

const COUNT_RE = /(كام|كم)\s*(طالب|طالبة|طالبه|واحد|مستخدم|حد\s*مسجل)|عدد\s*(الطلاب|الطلبة|الطلبه|المستخدمين|المسجلين|طلاب)/;
function wantsCount(msg) { return COUNT_RE.test(msg); }
function isPureCount(msg) {
  if (!wantsCount(msg)) return false;
  var rest = msg
    .replace(COUNT_RE, " ")
    .replace(/[\u061F?,.:!،؛\s]/g, "")
    .replace(/على|في|المنصة|منصتكم|الموقع|دلوقتي|دلوقت|هو|هي|إيه|ايه|يعني|الآن|الان|إجمالي|اجمالي|بتاع|بتاعت/g, "");
  return rest.length <= 12;
}
function countAnswer(n) { return "على منصة مذاكرتي دلوقتي " + n.toLocaleString("en-US") + " طالب مسجل."; }

/* ---------- الهاندلر ---------- */
function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", "POST, OPTIONS");
    res.end();
    return;
  }

  if (req.method === "GET") {
    if (/[?&]diag=1/.test(String(req.url || ""))) {
      let answer = null, err = null;
      try {
        let acc = "";
        for await (const d of askModel({ system: "رد بكلمة واحدة بس.", history: [], message: "قول تمام", stream: false })) acc += d;
        answer = acc.trim().slice(0, 40);
      } catch (e) {
        err = e && e.code ? e.code : redact(e && e.message);
      }
      return json(res, 200, {
        ok: !!answer,
        answer,
        error: err,
        candidates: keyCandidates().map((c) => ({ name: c.name, provider: c.provider, len: c.key.length })),
        discovered: await Promise.all(keyCandidates().map(async (c) => ({ provider: c.provider, models: await discoverModels(c.provider, c.key) }))),
        attempts: lastTrail,
        count: await studentCount()
      });
    }
    if (/[?&]ping=1/.test(String(req.url || ""))) {
      const cands = keyCandidates();
      return json(res, 200, {
        ok: true,
        candidates: cands.map((c) => ({ name: c.name, provider: c.provider })),
        provider: cands.length ? cands[0].provider : null,
        model: cands.length ? modelFor(cands[0].provider)[0] : null,
        count: await studentCount()
      });
    }
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  if (req.method !== "POST") return json(res, 405, { ok: false, error: "Method not allowed" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { return json(res, 500, { ok: false, error: "حصل خطأ في السيرفر." }); }
  }
  if (!body || typeof body !== "object") body = {};

  const message = String(body.message || body.q || body.text || "").trim().slice(0, MAX_MSG);
  if (!message) return json(res, 400, { ok: false, error: "اكتب سؤالك الأول." });

  const grade = String(body.grade || "").trim().slice(0, 40);
  const history = cleanHistory(body.history);
  const accept = String((req.headers && (req.headers.accept || req.headers.Accept)) || "");
  const stream = body.stream === true || accept.indexOf("text/event-stream") > -1;

  const n = wantsCount(message) ? await studentCount() : null;

  let system = PLATFORM;
  if (grade) system += "\nالطالب في: " + grade + ".";
  if (n != null) {
    system += "\nعدد الطلاب المسجلين على المنصة حاليًا: " + n + " طالب. لو اتسألت عن عدد الطلاب استخدم الرقم ده بالظبط ومتقولش إنك مش عارف.";
  }

  // سؤال عن العدد بس: نرد من غير نداء موديل (أسرع وأدق)
  if (n != null && isPureCount(message)) {
    const answer = countAnswer(n);
    if (!stream) return json(res, 200, { ok: true, answer });
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    if (typeof res.flushHeaders === "function") res.flushHeaders();
    res.write("data: " + JSON.stringify({ delta: answer }) + "\n\n");
    res.write("data: " + JSON.stringify({ done: true, answer }) + "\n\n");
    res.end();
    return;
  }

  if (!keyCandidates().length) {
    return json(res, 500, { ok: false, code: "NO_KEY", error: "المساعد مش متظبط: مفتاح الموديل ناقص في إعدادات Vercel." });
  }

  if (!stream) {
    try {
      let answer = "";
      for await (const d of askModel({ system, history, message, stream: false })) answer += d;
      answer = answer.trim();
      if (!answer) throw new Error("empty");
      return json(res, 200, { ok: true, answer });
    } catch (e) {
      return json(res, 502, { ok: false, error: "المساعد مش راد دلوقتي. جرّب تاني بعد لحظة." });
    }
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const send = (o) => { try { res.write("data: " + JSON.stringify(o) + "\n\n"); } catch (e) {} };
  let full = "";
  try {
    for await (const d of askModel({ system, history, message, stream: true })) {
      full += d;
      send({ delta: d });
    }
    if (!full.trim()) throw new Error("empty");
  } catch (e) {
    if (!full.trim()) {
      try {
        let answer = "";
        for await (const d of askModel({ system, history, message, stream: false })) answer += d;
        if (answer.trim()) { full = answer.trim(); send({ delta: full }); }
      } catch (e2) {}
    }
    if (!full.trim()) send({ error: "المساعد مش راد دلوقتي. جرّب تاني بعد لحظة." });
  }
  if (full.trim()) send({ done: true, answer: full.trim() });
  res.end();
};
