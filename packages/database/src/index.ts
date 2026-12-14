import { PrismaClient } from './generated/prisma/client';

export * from './generated/prisma/client';

let db: PrismaClient | null = null;

/**
 * Process-wide PrismaClient singleton. In dev, attach the query logger only
 * when explicitly requested via env to keep logs clean.
 */
export function getDb(): PrismaClient {
  if (!db) {
    db = new PrismaClient({
      log: process.env['PRISMA_LOG'] === 'query' ? ['query', 'error', 'warn'] : ['error'],
    });
  }
  return db;
}

export async function dbHealthCheck(): Promise<boolean> {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
