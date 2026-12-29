import { sendVerification } from "@/server/account";
import { ApiError, authed, rateLimit } from "@/server/http";
export const POST = authed(async ({ s }) => { if (!s.email) throw new ApiError(409, "none", "Votre compte n'a pas d'adresse e-mail."); await rateLimit(`verify:${s.userId}`, 3, 60); return { sent: await sendVerification(s.userId, s.email) }; });
