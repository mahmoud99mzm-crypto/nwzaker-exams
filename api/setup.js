// api/setup.js — يشغّل ويب هوك البوت من غير ما تكتب التوكن في اللينك
export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const path = (process.env.TELEGRAM_WEBHOOK_PATH || "/api/telegram").trim();
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  const target = "https://" + host + path;

  if (!token) {
    return res.status(200).json({
      ok: false,
      step: "env",
      error: "TELEGRAM_BOT_TOKEN مش موجود في Vercel (أو مش متحدد على Production)",
    });
  }

  const me = await fetch("https://api.telegram.org/bot" + token + "/getMe")
    .then((r) => r.json())
    .catch((e) => ({ ok: false, description: String(e) }));

  if (!me || me.ok !== true) {
    return res.status(200).json({
      ok: false,
      step: "getMe",
      error: "التوكن غلط — تليجرام مش عارف البوت ده",
      telegram: me,
    });
  }

  const url =
    "https://api.telegram.org/bot" + token + "/setWebhook" +
    "?url=" + encodeURIComponent(target) +
    "&allowed_updates=" + encodeURIComponent('["message"]');

  const hook = await fetch(url).then((r) => r.json()).catch((e) => ({ ok: false, description: String(e) }));

  return res.status(200).json({
    ok: hook && hook.ok === true,
    step: hook && hook.ok === true ? "done" : "setWebhook",
    bot: me.result ? me.result.username : null,
    webhook: target,
    telegram: hook,
  });
}
