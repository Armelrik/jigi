import { z } from "zod";
import { sendReset } from "@/server/account";
import { emailEnabled } from "@/server/email";
import { ApiError, clientIp, open, rateLimit } from "@/server/http";
import { Email } from "@/lib/schemas";
export const POST = open(async ({ read }) => {
  const { email } = await read(z.object({ email: Email }));
  if (!emailEnabled()) throw new ApiError(503, "email_unavailable", "L'envoi d'e-mails n'est pas configuré. Contactez votre administrateur.");
  await rateLimit(`forgot:${await clientIp()}`, 10, 60);
  await rateLimit(`forgot:${email}`, 3, 60);
  await sendReset(email); // même réponse que le compte existe ou non
});
