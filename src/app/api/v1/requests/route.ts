import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { can } from "@/domain/roles";
import { db } from "@/server/db";
import { deliver } from "@/server/email";
import { appUrl } from "@/server/env";
import { clientIp, open, rateLimit } from "@/server/http";
import { RequestInput } from "@/server/platform";

const KIND = { COMPANY: "offre Entreprise", KUDI: "option Kudi", OTHER: "autre besoin" };
/** Demande d'offre, avec ou sans compte. Gardée dans la console ; les personnes qui gèrent Jigi sont prévenues par e-mail. */
export const POST = open(async ({ s, read }) => {
  const { site, ...b } = await read(RequestInput);
  await rateLimit(`offer:${await clientIp()}`, 5, 60);
  if (site) return; // champ invisible : rempli par un robot
  // Sans relecture : la base refuse de montrer une demande à qui ne gère pas Jigi.
  await db().offerRequest.createMany({ data: [{ id: randomUUID(), ...b, spaceId: s && can(s.role, "org.manage") ? s.tenantId : null }] });
  after(async () => {
    const ids = (await db().operator.findMany()).map((o) => o.userId), to = await db().user.findMany({ where: { id: { in: ids }, emailVerifiedAt: { not: null } }, select: { email: true } });
    const lines = [`${b.company} : ${KIND[b.kind]}`, `${b.name} · ${b.email}${b.phone ? ` · ${b.phone}` : ""}`, b.users ? `${b.users} utilisateurs` : "", b.message ?? ""].filter(Boolean);
    for (const { email } of to) if (email) await deliver({ to: email, subject: `Nouvelle demande Jigi : ${b.company}`.replace(/\s+/g, " "), intro: lines.join("\n"), button: "Ouvrir la console", url: `${appUrl()}/console` });
  });
});
