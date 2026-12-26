import { z } from "zod";
import { Day } from "@/lib/schemas";
import { authed } from "@/server/http";
import { summarize } from "@/server/daily";
export const maxDuration = 60;
export const POST = authed(async ({ s, params, read }) => summarize(s, params.id!, (await read(z.object({ day: Day }))).day));
