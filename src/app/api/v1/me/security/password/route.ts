import { z } from "zod";
import { authed } from "@/server/http";
import { changePassword } from "@/server/security";
export const POST = authed(async ({ s, read }) => { const b = await read(z.object({ current: z.string().max(200), password: z.string() })); await changePassword(s, b.current, b.password); });
