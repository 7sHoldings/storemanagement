import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.hoisted(() => { process.env.NRS_USER_TOKEN = 'test-token'; });
vi.mock('@/lib/nrs-fetch', () => ({ nrsFetchJson: vi.fn() }));

import { nrsFetchJson } from '@/lib/nrs-fetch';
import { addInventoryCount } from '@/lib/nrs-pricebook';

let posted;
let onhand;
beforeEach(() => {
  posted = null;
  onhand = 7;
  vi.mocked(nrsFetchJson).mockImplementation(async (path, opts) => {
    if (opts?.method === 'POST') { posted = JSON.parse(opts.body); return { result: 'OK' }; }
    if (path.endsWith('/getid')) return { group_id: 9 };
    return { upcs: onhand == null ? [] : [{ upc: '111', name: 'Limitless bottle', onhand }] };
  });
});

describe('addInventoryCount', () => {
  it('adds received stock to the current on-hand', async () => {
    const r = await addInventoryCount(61345, { upc: '111', add: 12 });
    expect(r).toMatchObject({ upc: '111', before: 7, added: 12, cnt: 19 });
    expect(posted).toMatchObject({ upc: '111', cnt: '19', name: 'Limitless bottle' });
  });

  it('starts from 0 for an item that is not tracked yet', async () => {
    onhand = null;
    const r = await addInventoryCount(61345, { upc: '111', name: 'X', add: 5 });
    expect(r.cnt).toBe(5);
    expect(posted.cnt).toBe('5');
  });

  it('treats a negative on-hand (oversold) as 0', async () => {
    onhand = -3;
    expect((await addInventoryCount(61345, { upc: '111', add: 4 })).cnt).toBe(4);
  });

  it('rejects zero or bad quantities', async () => {
    await expect(addInventoryCount(61345, { upc: '111', add: 0 })).rejects.toThrow(/Invalid/);
    await expect(addInventoryCount(61345, { upc: '111', add: 'abc' })).rejects.toThrow(/Invalid/);
  });
});
