// api/tgtest.js — اختبار: يرد «وصلت» على أي رسالة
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
    if (req.query && req.query.setup) {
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

  let u = req.body;
  if (typeof u === "string") { try { u = JSON.parse(u); } catch (e) { u = null; } }
  const msg = u && (u.message || u.edited_message);
  let sent = null;

  if (msg && msg.chat) {
    sent = await tg("sendMessage", { chat_id: msg.chat.id, text: "وصلت ✅ البوت شغال" });
  }

  return res.status(200).json({ ok: true, got: !!msg, sent: sent });
}
