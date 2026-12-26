import { listFiles } from "@/server/files";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
export const GET = authed(({ s, query }) => {
  const kind = query.get("type"), before = new Date(query.get("avant") ?? "");
  return withTenant(s.tenantId, (tx) => listFiles(tx, s, { q: (query.get("q") ?? "").trim().slice(0, 100), kind: kind === "images" || kind === "documents" ? kind : undefined, before: Number.isNaN(before.getTime()) ? undefined : before }));
});
