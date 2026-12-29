import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Updates to the tables need a direct connection. Hosts that hand out a
    // pooled address for the app (Neon, Supabase) give this one separately.
    // DATABASE_URL_UNPOOLED is the name Vercel uses when it creates the database.
    url:
      process.env["DIRECT_DATABASE_URL"] ||
      process.env["DATABASE_URL_UNPOOLED"] ||
      process.env["DATABASE_URL"],
  },
});
