import { prisma } from "./index.js";
import { hash } from "@node-rs/argon2";
import dotenv from "dotenv";

dotenv.config();

export async function seedDatabase() {
  const email = process.env.ADMIN_EMAIL || "admin@wraithjs.local";
  const rawPassword = process.env.ADMIN_PASSWORD || "wraithjs_admin_password_change_me";

  console.log(`[Seed] Checking admin user for: ${email}`);

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  const passwordHash = await hash(rawPassword, {
    memoryCost: 19456,
    timeCost: 2,
    outputLen: 32,
    parallelism: 1,
  });

  if (existingUser) {
    console.log(`[Seed] Admin user already exists (id: ${existingUser.id}). Updating password hash.`);
    await prisma.user.update({
      where: { email },
      data: { passwordHash },
    });
  } else {
    const newUser = await prisma.user.create({
      data: {
        email,
        passwordHash,
      },
    });
    console.log(`[Seed] Created initial admin user (id: ${newUser.id}, email: ${newUser.email}).`);
  }

  console.log("[Seed] Seeding completed successfully.");
}

// If invoked directly
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("seed.ts")) {
  seedDatabase()
    .catch((err) => {
      console.error("[Seed] Error seeding database:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
