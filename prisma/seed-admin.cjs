const bcrypt = require('bcryptjs');
const { PrismaClient, UserRole } = require('@prisma/client');

const prisma = new PrismaClient();
const bcryptRounds = 12;

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('Set ADMIN_EMAIL to a valid email address before seeding.');
  }
  if (!password || password.length < 8) {
    throw new Error('Set ADMIN_PASSWORD to a password with at least 8 characters before seeding.');
  }

  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const admin = await prisma.user.upsert({
    where: { email },
    create: { email, passwordHash, role: UserRole.ADMIN },
    // Keep an existing account's password unchanged when promoting it.
    update: { role: UserRole.ADMIN },
    select: { id: true, email: true, role: true },
  });

  console.info(`Admin user ready: ${admin.email} (${admin.id})`);
}

seedAdmin()
  .catch((error) => {
    console.error('Admin seed failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
