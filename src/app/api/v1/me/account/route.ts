import { cookies } from "next/headers";
import { z } from "zod";
import { deleteAccount } from "@/server/deletion";
import { authed } from "@/server/http";
import { COOKIE } from "@/server/session";
export const DELETE = authed(async ({ s, read }) => { await deleteAccount(s, (await read(z.object({ password: z.string().max(200).optional() }))).password); (await cookies()).delete(COOKIE); });
