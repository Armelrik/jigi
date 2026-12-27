import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PICTURE_MAX_BYTES, PICTURE_MAX_SIDE, readImage } from "@/domain/pictures";
import type { Tx } from "./db";
import { ApiError } from "./http";
import type { AppSession } from "./session";

export const PictureBody = z.object({ data: z.string().max(Math.ceil(PICTURE_MAX_BYTES / 3) * 4, "Cette image est trop lourde.") });
/** Une image par membre, une par espace (`membershipId` nul : logo). Nouvel identifiant à chaque changement : les caches n'ont rien à deviner. */
export async function setPicture(tx: Tx, s: AppSession, membershipId: string | null, base64: string) {
  const data = Buffer.from(base64, "base64"), info = readImage(data);
  if (!info || !info.width || !info.height || info.width > PICTURE_MAX_SIDE || info.height > PICTURE_MAX_SIDE) throw new ApiError(422, "image", "Image non reconnue. Choisissez une photo JPEG ou PNG.");
  await tx.picture.deleteMany({ where: { membershipId } });
  const id = randomUUID();
  await tx.picture.create({ data: { id, tenantId: s.tenantId, membershipId, mime: info.mime, data } });
  return { id };
}
export const removePicture = (tx: Tx, membershipId: string | null) => tx.picture.deleteMany({ where: { membershipId } });
export const logoId = async (tx: Tx) => (await tx.picture.findFirst({ where: { membershipId: null }, select: { id: true } }))?.id ?? null;
/** Logo intégré à la page, pour les personnes qui n'ont pas de session (invitation, salle de réunion). */
export async function logoInline(tx: Tx) { const p = await tx.picture.findFirst({ where: { membershipId: null } }); return p && `data:${p.mime};base64,${Buffer.from(p.data).toString("base64")}`; }
