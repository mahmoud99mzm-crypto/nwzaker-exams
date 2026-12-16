// api/setup.js — يظبط ويب هوك البوت ويوريك سبب أي فشل
export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  const path = (process.env.TELEGRAM_WEBHOOK_PATH || "/api/telegram").trim();
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  const target = "https://" + host + path;

  const env = {
    TELEGRAM_BOT_TOKEN: !!token,
    TELEGRAM_WEBHOOK_SECRET: !!secret,
    GEMINI_API_KEY: !!(process.env.GEMINI_API_KEY || "").trim(),
    GROQ_API_KEY: !!(process.env.GROQ_API_KEY || "").trim(),
  };

  if (!token) {
    return res.status(200).json({ ok: false, step: "env", error: "TELEGRAM_BOT_TOKEN مش موجود في Vercel", env });
  }

  const me = await fetch("https://api.telegram.org/bot" + token + "/getMe")
    .then((r) => r.json())
    .catch((e) => ({ ok: false, description: String(e) }));

  if (!me || me.ok !== true) {
    return res.status(200).json({ ok: false, step: "getMe", error: "التوكن غلط", env, telegram: me });
  }

  let url =
    "https://api.telegram.org/bot" + token + "/setWebhook" +
    "?url=" + encodeURIComponent(target) +
    "&allowed_updates=" + encodeURIComponent('["message"]') +
    "&drop_pending_updates=true";

  if (secret) url += "&secret_token=" + encodeURIComponent(secret);

  const hook = await fetch(url).then((r) => r.json()).catch((e) => ({ ok: false, description: String(e) }));
  const info = await fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo")
    .then((r) => r.json())
    .catch(() => null);

  return res.status(200).json({
    ok: hook && hook.ok === true,
    step: hook && hook.ok === true ? "done" : "setWebhook",
    bot: me.result ? me.result.username : null,
    env,
    webhook: info && info.result ? info.result : null,
    telegram: hook,
  });
}
