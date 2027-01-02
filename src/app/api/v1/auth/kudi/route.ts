import { z } from "zod";
import { enterApp } from "@/server/app-login";
import { clientIp, open, rateLimit } from "@/server/http";
/** Fin de la connexion par Kudi dans l'application : le code rapporté du navigateur contre un jeton. */
export const POST = open(async ({ read }) => {
  const b = await read(z.object({ code: z.string().max(2_000), verifier: z.string().regex(/^[\w-]{43}$/) }));
  await rateLimit(`login-ip:${await clientIp()}`, 60, 15);
  return { token: await enterApp(b.code, b.verifier) };
});
