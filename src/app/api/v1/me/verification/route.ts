import { sendVerification } from "@/server/account";
import { authed, rateLimit } from "@/server/http";
export const POST = authed(async ({ s }) => { await rateLimit(`verify:${s.userId}`, 3, 60); return { sent: await sendVerification(s.userId, s.email) }; });
