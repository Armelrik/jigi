export type Role = "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
export const ROLE_LABEL: Record<Role, string> = { OWNER: "Propriétaire", ADMIN: "Administrateur", MANAGER: "Responsable", MEMBER: "Membre" };

export type Permission = "org.manage" | "members.manage" | "audit.read" | "usage.read" | "channels.create" | "teams.create";
const GRANTS: Record<Role, Permission[]> = {
  OWNER: ["org.manage", "members.manage", "audit.read", "usage.read", "channels.create", "teams.create"],
  ADMIN: ["org.manage", "members.manage", "audit.read", "usage.read", "channels.create", "teams.create"],
  MANAGER: ["channels.create", "teams.create", "usage.read"],
  MEMBER: ["channels.create"],
};
export const can = (role: Role, p: Permission) => GRANTS[role].includes(p);

/** Un administrateur ne touche ni au propriétaire ni aux autres administrateurs. */
export function canManageMember(actor: Role, target: Role): boolean {
  if (target === "OWNER") return false;
  return actor === "OWNER" || (actor === "ADMIN" && target !== "ADMIN");
}
/** Rôles qu'une personne peut attribuer. */
export function assignableRoles(actor: Role): Role[] {
  return actor === "OWNER" ? ["ADMIN", "MANAGER", "MEMBER"] : actor === "ADMIN" ? ["MANAGER", "MEMBER"] : [];
}
