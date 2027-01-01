import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/pricebook-stores';
import { syncNrsCustomers } from '@/lib/nrs-customers';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Owner-only: pull every store's NRS loyalty member list into the customer list.
export async function POST() {
  const gate = await requireOwner();
  if (gate.error) return NextResponse.json({ error: gate.error }, { status: gate.status });
  try {
    const results = await syncNrsCustomers(gate.admin);
    return NextResponse.json({ results });
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Sync failed' }, { status: 500 });
  }
}
