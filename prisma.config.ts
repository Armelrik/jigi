import "dotenv/config";
import { defineConfig } from "prisma/config";

// DATABASE_URL (rôle propriétaire) ne sert qu'aux migrations ; l'application n'utilise que APP_DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
