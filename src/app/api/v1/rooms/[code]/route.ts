import { z } from "zod";
import { Name } from "@/lib/schemas";
import { clientIp, open, rateLimit } from "@/server/http";
import { joinMeeting, renameInRoom, roomInfo } from "@/server/meetings";
export const GET = open(({ s, params }) => roomInfo(params.code!, s));
export const POST = open(async ({ s, params, read }) => {
  const { name } = await read(z.object({ name: z.string().trim().max(60).optional() }));
  if (!s) await rateLimit(`guest:${await clientIp()}`, 300, 15);
  return joinMeeting(params.code!, s, name);
});
/** Change son nom pendant la réunion. */
export const PATCH = open(async ({ s, params, read }) => { const { name } = await read(z.object({ name: Name("votre nom") })); await renameInRoom(params.code!, s, name); });
