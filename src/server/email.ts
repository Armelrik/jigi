import "server-only";
/** Envoi par Brevo. Sans clé, renvoie false : l'écran affiche alors le lien à copier. */
export const emailEnabled = () => !!process.env.BREVO_API_KEY;
/** Domaines réservés aux essais (RFC 2606) : y écrire ne produit que des rejets, qui abîment la réputation de l'expéditeur. */
export const undeliverable = (to: string) => /(@|\.)(test|example|invalid|localhost|example\.(com|net|org))$/i.test(to.trim());
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

interface Mail { to: string; subject: string; intro: string; button: string; url: string; note?: string; ics?: string }
const API = () => process.env.BREVO_API_URL || "https://api.brevo.com/v3/smtp/email";
export const sendEmail = async (m: Mail) => (await deliver(m)) !== null;
/** Envoie tout de suite, ou programme l'envoi. Renvoie l'identifiant du message, null en cas d'échec. */
export async function deliver(m: Mail, at?: Date): Promise<string | null> {
  if (!emailEnabled() || (undeliverable(m.to) && !process.env.BREVO_API_URL)) return null;
  const [, name = "Jigi", email = "no-reply@erpkudi.com"] = /^(.*?)\s*<(.+)>$/.exec(process.env.EMAIL_FROM || "Jigi <no-reply@erpkudi.com>") ?? [];
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0b1020"><h2 style="color:#2d6bff">Jigi</h2><p style="white-space:pre-line">${esc(m.intro)}</p><p><a href="${esc(m.url)}" style="background:#2d6bff;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(m.button)}</a></p>${m.note ? `<p style="color:#5d6882;font-size:13px">${esc(m.note)}</p>` : ""}</div>`;
  try {
    const r = await fetch(API(), {
      method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ sender: { name, email }, to: [{ email: m.to }], subject: m.subject, ...(at ? { scheduledAt: at.toISOString() } : {}), htmlContent: html, textContent: `${m.intro}\n\n${m.url}\n\n${m.note ?? ""}`, ...(m.ics ? { attachment: [{ name: "reunion.ics", content: Buffer.from(m.ics).toString("base64") }] } : {}) }),
    });
    if (!r.ok) { console.error(JSON.stringify({ at: "email", status: r.status })); return null; }
    return ((await r.json().catch(() => null)) as { messageId?: string } | null)?.messageId ?? "";
  } catch { console.error(JSON.stringify({ at: "email", status: "unreachable" })); return null; }
}
/** Annule un envoi programmé. Trop tard, ou déjà annulé : sans conséquence. */
export async function cancelEmail(id: string) {
  try { const r = await fetch(`${API()}/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "api-key": process.env.BREVO_API_KEY ?? "" }, signal: AbortSignal.timeout(8000) }); if (!r.ok && r.status !== 404) console.error(JSON.stringify({ at: "email-cancel", status: r.status })); }
  catch { console.error(JSON.stringify({ at: "email-cancel", status: "unreachable" })); }
}
