import "server-only";
/** Envoi par Brevo. Sans clé, renvoie false : l'écran affiche alors le lien à copier. */
export const emailEnabled = () => !!process.env.BREVO_API_KEY;
/** Domaines réservés aux essais (RFC 2606) : y écrire ne produit que des rejets, qui abîment la réputation de l'expéditeur. */
export const undeliverable = (to: string) => /(@|\.)(test|example|invalid|localhost|example\.(com|net|org))$/i.test(to.trim());
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendEmail(m: { to: string; subject: string; intro: string; button: string; url: string; note?: string; ics?: string }): Promise<boolean> {
  if (!emailEnabled() || (undeliverable(m.to) && !process.env.BREVO_API_URL)) return false;
  const [, name = "Jigi", email = "no-reply@erpkudi.com"] = /^(.*?)\s*<(.+)>$/.exec(process.env.EMAIL_FROM || "Jigi <no-reply@erpkudi.com>") ?? [];
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0b1020"><h2 style="color:#2d6bff">Jigi</h2><p style="white-space:pre-line">${esc(m.intro)}</p><p><a href="${esc(m.url)}" style="background:#2d6bff;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(m.button)}</a></p>${m.note ? `<p style="color:#5d6882;font-size:13px">${esc(m.note)}</p>` : ""}</div>`;
  try {
    const r = await fetch(process.env.BREVO_API_URL || "https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ sender: { name, email }, to: [{ email: m.to }], subject: m.subject, htmlContent: html, textContent: `${m.intro}\n\n${m.url}\n\n${m.note ?? ""}`, ...(m.ics ? { attachment: [{ name: "reunion.ics", content: Buffer.from(m.ics).toString("base64") }] } : {}) }),
    });
    if (!r.ok) console.error(JSON.stringify({ at: "email", status: r.status }));
    return r.ok;
  } catch { console.error(JSON.stringify({ at: "email", status: "unreachable" })); return false; }
}
