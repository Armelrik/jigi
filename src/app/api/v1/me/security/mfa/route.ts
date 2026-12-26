import { z } from "zod";
import { authed } from "@/server/http";
import { confirmMfa, disableMfa, startMfa } from "@/server/security";
const password = z.string().max(200), code = z.string().max(30);
export const POST = authed(async ({ s, read }) => startMfa(s, (await read(z.object({ password }))).password));
export const PATCH = authed(async ({ s, read }) => confirmMfa(s, (await read(z.object({ code }))).code));
export const DELETE = authed(async ({ s, read }) => { const b = await read(z.object({ password, code })); await disableMfa(s, b.password, b.code); });
