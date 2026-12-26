import { cookies } from "next/headers";
import { ApiError, open } from "@/server/http";
import { PENDING_COOKIE, enterFromKudi, readPass } from "@/server/kudi";
/** Accord explicite de l'administrateur Kudi : crée l'espace Jigi lié à son organisation. */
export const POST = open(async ({ s }) => {
  const jar = await cookies();
  const p = readPass(jar.get(PENDING_COOKIE)?.value ?? "");
  if (!p || p.exp * 1000 < Date.now()) throw new ApiError(410, "expired", "La demande a expiré. Rouvrez Jigi depuis Kudi.");
  const r = await enterFromKudi(p, s?.userId ?? null, true);
  if (!r.ok) throw new ApiError(409, r.reason, r.reason === "login" ? "Un compte Jigi existe déjà avec votre adresse : connectez-vous d'abord, puis rouvrez Jigi depuis Kudi." : "Activation impossible.");
  jar.delete(PENDING_COOKIE);
});
