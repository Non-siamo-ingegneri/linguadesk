import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkStorageHealth } from '@/lib/crypto/storage';

export async function GET() {
  let dbUp = false;
  let storageUp = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbUp = true;
  } catch {
    dbUp = false;
  }

  storageUp = await checkStorageHealth();

  const healthy = dbUp && storageUp;
  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      database: dbUp ? 'up' : 'down',
      storage: storageUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
