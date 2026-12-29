import "server-only";
/**
 * SMS par Brevo, payants : proposés seulement si SMS_SENDER est renseigné. SMS_COUNTRIES limite les indicatifs servis,
 * pour qu'un robot ne puisse pas faire partir des SMS vers des destinations coûteuses.
 */
export const smsEnabled = () => !!process.env.BREVO_API_KEY && !!process.env.SMS_SENDER;
const allowed = () => (process.env.SMS_COUNTRIES || "221,223,224,225,226,227,228,229,33").split(",").map((x) => x.trim()).filter(Boolean);
export const smsReaches = (phone: string) => allowed().some((d) => phone.startsWith(`+${d}`));
export async function sendSms(phone: string, content: string): Promise<boolean> {
  if (!smsEnabled() || !smsReaches(phone)) return false;
  try {
    const r = await fetch(process.env.BREVO_SMS_URL || "https://api.brevo.com/v3/transactionalSMS/send", {
      method: "POST", headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ sender: process.env.SMS_SENDER!.slice(0, 11), recipient: phone.slice(1), content, type: "transactional" }),
    });
    if (!r.ok) console.error(JSON.stringify({ at: "sms", status: r.status }));
    return r.ok;
  } catch { console.error(JSON.stringify({ at: "sms", status: "unreachable" })); return false; }
}
