import { z } from "zod";
import { authed } from "@/server/http";
import { respond } from "@/server/meetings";
export const POST = authed(async ({ s, params, read }) => respond(s, params.id!, (await read(z.object({ response: z.enum(["ACCEPTED", "DECLINED", "TENTATIVE"]) }))).response));
