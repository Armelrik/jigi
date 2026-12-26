import { z } from "zod";
import { authed } from "@/server/http";
import { revokeSessions } from "@/server/security";
/** Sans identifiant : ferme toutes les autres sessions. */
export const DELETE = authed(async ({ s, read }) => revokeSessions(s, (await read(z.object({ id: z.uuid().optional() }))).id));
