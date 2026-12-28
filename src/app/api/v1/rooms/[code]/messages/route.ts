import { z } from "zod";
import { open } from "@/server/http";
import { roomMessages, sayInRoom } from "@/server/meetings";
export const GET = open(({ s, params }) => roomMessages(params.code!, s));
export const POST = open(async ({ s, params, read }) => sayInRoom(params.code!, s, await read(z.object({ id: z.uuid(), body: z.string().trim().min(1).max(2000) }))));
