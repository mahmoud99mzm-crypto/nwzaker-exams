// api/tgtest.js — اختبار صغير: يرد «وصلت» على أي رسالة، من غير أي موديل
export const config = { maxDuration: 30 };

const token = () => (process.env.TELEGRAM_BOT_TOKEN || "").trim();

async function tg(method, payload) {
  const r = await fetch("https://api.telegram.org/bot" + token() + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });
  return r.json().catch(() => ({}));
}

export default async function handler(req, res) {
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";

  if (req.method === "GET") {
    if (!token()) return res.status(200).json({ ok: false, error: "TELEGRAM_BOT_TOKEN مش موجود" });
    if (req.query && (req.query.setup || req.query.setup === "")) {
      const hook = await tg("setWebhook", {
        url: "https://" + host + "/api/tgtest",
        allowed_updates: ["message"],
        drop_pending_updates: true,
      });
      const info = await tg("getWebhookInfo", {});
      return res.status(200).json({ ok: hook.ok === true, hook, info: info.result || null });
    }
    return res.status(200).json({ ok: true, token: true, note: "افتح ?setup=1" });
  }

  const u = req.body || {};
  const msg = u.message || u.edited_message;
  res.status(200).json({ ok: true });
  if (!msg || !msg.chat) return;
  await tg("sendMessage", { chat_id: msg.chat.id, text: "وصلت ✅ البوت شغال" });
}
