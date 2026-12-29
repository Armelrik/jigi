import { can, type Role } from "@/domain/roles";
import type { PresenceStatus, Person } from "@/lib/types";
import type { Tx } from "./db";

const ONLINE_MS = 2 * 60_000;
export function presenceOf(m: { presence: "AUTO" | "BUSY" | "DND"; lastSeenAt: Date | null }, now = Date.now()): PresenceStatus {
  if (!m.lastSeenAt || now - m.lastSeenAt.getTime() > ONLINE_MS) return "offline";
  return m.presence === "BUSY" ? "busy" : m.presence === "DND" ? "dnd" : "online";
}
export async function listPeople(tx: Tx, role: Role): Promise<Person[]> {
  const rows = await tx.membership.findMany({ where: { status: "ACTIVE" }, include: { user: { select: { displayName: true, email: true, phone: true } }, picture: { select: { id: true } } } });
  return rows.map((m) => ({ id: m.id, name: m.user.displayName, title: m.title, role: m.role, email: m.user.email, phone: can(role, "members.manage") ? m.user.phone : null, presence: presenceOf(m), photo: m.picture?.id ?? null })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
