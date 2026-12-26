import { z } from "zod";
import { withTenant } from "@/server/db";
import { authed } from "@/server/http";
import { createTeam, listTeams } from "@/server/teams";
import { Name } from "@/lib/schemas";
export const GET = authed(({ s }) => withTenant(s.tenantId, (tx) => listTeams(tx, s)));
export const POST = authed(async ({ s, read }) => { const b = await read(z.object({ name: Name("le nom de l'équipe"), description: z.string().trim().max(300).optional(), memberIds: z.array(z.uuid()).max(200).default([]) })); return withTenant(s.tenantId, (tx) => createTeam(tx, s, b)); });
