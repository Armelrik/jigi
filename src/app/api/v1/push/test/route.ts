import { z } from "zod";
import { authed, rateLimit } from "@/server/http";
import { sendPush } from "@/server/push";
/** Notification d'essai, vers cet appareil seulement. */
export const POST = authed(async ({ s, read }) => {
  const { endpoint } = await read(z.object({ endpoint: z.string().max(1000) }));
  await rateLimit(`push-test:${s.userId}`, 10, 10);
  return { sent: await sendPush([{ userId: s.userId, ttl: 60, urgent: true, payload: ({ t }) => ({ title: "Jigi", body: t("Les notifications fonctionnent sur cet appareil."), url: "/parametres", tag: "essai" }) }], { endpoint }) > 0 };
});
