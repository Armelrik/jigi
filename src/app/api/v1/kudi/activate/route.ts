import { cookies } from "next/headers";
import { z } from "zod";
import { ApiError, open } from "@/server/http";
import { PENDING_COOKIE, enterFromKudi, linkFromKudi, readPass } from "@/server/kudi";
/** Accord explicite de l'administrateur Kudi : crée l'espace Jigi de son organisation, ou relie `espace`, qu'il possède déjà. */
export const POST = open(async ({ s, read }) => {
  const { espace } = await read(z.object({ espace: z.union([z.uuid(), z.literal("")]).optional() }));
  const jar = await cookies();
  const p = readPass(jar.get(PENDING_COOKIE)?.value ?? "");
  if (!p || p.exp * 1000 < Date.now()) throw new ApiError(410, "expired", "La demande a expiré. Rouvrez Jigi depuis Kudi.");
  if (espace) {
    if (!s || !(await linkFromKudi(p, s.userId, espace))) throw new ApiError(409, "link", "Cet espace ne peut pas être relié : il faut en être propriétaire, et qu'il ne soit pas déjà relié à Kudi.");
    jar.delete(PENDING_COOKIE); return;
  }
  const r = await enterFromKudi(p, s?.userId ?? null, true);
  if (!r.ok) throw new ApiError(409, r.reason, r.reason === "login" ? "Un compte Jigi existe déjà avec votre adresse : connectez-vous d'abord, puis rouvrez Jigi depuis Kudi." : "Activation impossible.");
  jar.delete(PENDING_COOKIE);
});
