import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
/** Ouvre ou ferme la console de gestion à un compte Jigi existant : pnpm operator <e-mail> [--retirer]. Rôle propriétaire de la base exigé. */
const [email, flag] = process.argv.slice(2), db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const u = email ? await db.user.findUnique({ where: { email: email.toLowerCase() } }) : null;
if (!u) { console.error("Compte introuvable."); process.exitCode = 1; }
else if (flag === "--retirer") { await db.operator.deleteMany({ where: { userId: u.id } }); console.log("Accès à la console retiré."); }
else { await db.operator.upsert({ where: { userId: u.id }, create: { userId: u.id }, update: {} }); console.log(`Accès à la console accordé.${u.emailVerifiedAt && u.totpEnabledAt ? "" : " Il reste à confirmer l'adresse et activer la double authentification."}`); }
await db.$disconnect();
