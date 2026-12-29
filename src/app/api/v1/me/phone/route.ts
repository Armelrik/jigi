import { z } from "zod";
import { checkCode, limitSms, sendCode } from "@/server/contact";
import { db } from "@/server/db";
import { ApiError, authed, clientIp } from "@/server/http";
import type { AppSession } from "@/server/session";
const own = (s: AppSession) => { if (!s.phone) throw new ApiError(409, "none", "Aucun numéro de téléphone n'est enregistré."); return s.phone; };
/** Envoie le code de confirmation. */
export const POST = authed(async ({ s }) => {
  const phone = own(s); await limitSms(phone, await clientIp());
  if (!(await sendCode({ id: s.userId, phone, locale: s.locale }))) throw new ApiError(502, "sms_failed", "Le SMS n'a pas pu partir. Réessayez plus tard.");
});
export const PATCH = authed(async ({ s, read }) => {
  const { code } = await read(z.object({ code: z.string().max(12) }));
  await checkCode(own(s), code);
  await db().user.update({ where: { id: s.userId }, data: { phoneVerifiedAt: new Date() } });
});
