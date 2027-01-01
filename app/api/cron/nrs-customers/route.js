import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase-server';
import { syncNrsCustomers } from '@/lib/nrs-customers';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Daily: refresh each store's customer list from NRS's loyalty member lists.
export async function GET(request) {
  const isVercelCron = request.headers.get('x-vercel-cron') === '1';
  const isBearer = request.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`;
  if (!isVercelCron && !isBearer && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const results = await syncNrsCustomers(createAdminClient());
    console.log('[nrs-customers]', JSON.stringify(results));
    return NextResponse.json({ results });
  } catch (e) {
    console.error('[nrs-customers] failed:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
