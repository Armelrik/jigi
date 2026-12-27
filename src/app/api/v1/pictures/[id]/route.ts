import { withTenant } from "@/server/db";
import { authed, notFound } from "@/server/http";
/** Photo d'un collègue ou logo, réservés aux membres de l'espace. L'image d'un identifiant ne change jamais. */
export const GET = authed(async ({ s, params }) => {
  const p = await withTenant(s.tenantId, (tx) => tx.picture.findUnique({ where: { id: params.id! } }));
  if (!p) throw notFound("Image");
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": p.mime, "Cache-Control": "private, max-age=604800, immutable", Vary: "Cookie, Authorization" } });
});
