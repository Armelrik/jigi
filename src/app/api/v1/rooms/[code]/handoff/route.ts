import { appUrl } from "@/server/env";
import { issueHandoff } from "@/server/handoff";
import { authed } from "@/server/http";
import { roomInfo } from "@/server/meetings";
/** Lien d'ouverture d'un appel depuis l'application mobile. */
export const POST = authed(async ({ s, params }) => {
  await roomInfo(params.code!, s);
  return { url: `${appUrl()}/r/${params.code}/ouvrir?jeton=${issueHandoff({ code: params.code!, userId: s.userId, tenantId: s.tenantId })}` };
});
