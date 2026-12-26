import { z } from "zod";
import { listFiles } from "@/server/files";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s, query }) => {
  const folder = query.get("dossier"), kind = query.get("type"), before = new Date(query.get("avant") ?? "");
  return withTenant(s.tenantId, (tx) => listFiles(tx, s, { q: (query.get("q") ?? "").trim().slice(0, 100), kind: kind === "images" || kind === "documents" ? kind : undefined, teamId: z.uuid().safeParse(query.get("equipe")).data, folderId: folder === "aucun" ? null : z.uuid().safeParse(folder).data, before: Number.isNaN(before.getTime()) ? undefined : before }));
});
