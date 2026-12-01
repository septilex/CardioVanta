import "server-only";

import { PrismaClient } from "@prisma/client";

/**
 * Server-only Prisma Client singleton for PostgreSQL research metadata.
 *
 * Keeps one client instance across Next.js hot reloads in development and across warm serverless invocations in
 * production, preventing connection-pool exhaustion. Never imported by client components ("server-only").
 */
const globalForPrisma = globalThis as typeof globalThis & {
  __cardiovantaPrisma?: PrismaClient;
};

export function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === "test" ? [] : process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export function getPrismaClient(): PrismaClient {
  if (process.env.NODE_ENV !== "production") {
    if (!globalForPrisma.__cardiovantaPrisma) {
      globalForPrisma.__cardiovantaPrisma = createPrismaClient();
    }
    return globalForPrisma.__cardiovantaPrisma;
  }
  if (!globalForPrisma.__cardiovantaPrisma) {
    globalForPrisma.__cardiovantaPrisma = createPrismaClient();
  }
  return globalForPrisma.__cardiovantaPrisma;
}
