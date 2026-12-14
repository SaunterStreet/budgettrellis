import { dbHealthCheck } from '@budgettrellis/database';

export const dynamic = 'force-dynamic';

export async function GET() {
  const db = await dbHealthCheck();
  return Response.json(
    {
      ok: db,
      service: 'budgettrellis-web',
      db,
      time: new Date().toISOString(),
    },
    { status: db ? 200 : 503 },
  );
}
