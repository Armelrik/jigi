import { search } from "@/server/chat";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { listPeople } from "@/server/people";
export const GET = authed(async ({ s, query }) => {
  const q = (query.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return { messages: [], people: [] };
  return withTenant(s.tenantId, async (tx) => ({ messages: await search(tx, s, q), people: (await listPeople(tx, s.role)).filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6) }));
});
