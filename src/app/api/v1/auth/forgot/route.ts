import { z } from "zod";
import { sendReset } from "@/server/account";
import { emailEnabled } from "@/server/email";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { after } from "next/server";
import { findUser, limitSms, parseContact, sendCode } from "@/server/contact";
export const POST = open(async ({ read }) => {
  const b = await read(z.object({ login: z.string().max(200).optional(), email: z.string().max(200).optional() })), who = parseContact(b.login ?? b.email);
  if (who.phone) {
    await limitSms(who.phone, await clientIp());
    // Après la réponse : sa durée ne dit pas si le compte existe.
    after(async () => { const u = await findUser(who); if (u) await sendCode({ id: u.id, phone: who.phone, locale: u.locale }); });
    return { channel: "sms", phone: who.phone };
  }
  const { email } = who as { email: string };
  if (!emailEnabled()) throw new ApiError(503, "email_unavailable", "L'envoi d'e-mails n'est pas configuré. Contactez votre administrateur.");
  await rateLimit(`forgot:${await clientIp()}`, 10, 60);
  await rateLimit(`forgot:${email}`, 3, 60);
  await sendReset(email); // même réponse que le compte existe ou non
  return { channel: "email" };
});
