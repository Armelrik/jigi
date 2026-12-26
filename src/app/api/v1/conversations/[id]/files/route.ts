import { z } from "zod";
import { startUpload } from "@/server/files";
import { authed, rateLimit } from "@/server/http";
export const POST = authed(async ({ s, params, read }) => {
  const b = await read(z.object({ name: z.string().min(1).max(500), size: z.number().int().min(1, "Ce fichier est vide.").max(2 ** 31 - 1), mime: z.string().max(200).default("") }));
  await rateLimit(`file:${s.membershipId}`, 60, 10);
  return startUpload(s, params.id!, b);
});
