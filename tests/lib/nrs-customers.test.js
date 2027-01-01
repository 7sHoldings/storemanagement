import { describe, it, expect } from 'vitest';
import { memberToCustomer, fetchNrsMembers } from '@/lib/nrs-customers';

describe('NRS members → customers', () => {
  it('maps a member row', () => {
    const r = memberToCustomer({ cell_phone: '+19037187148', customer_name: 'Keshon Hollis', email: 'k@x.com', total_points: 430, consumer_id: 4491332, messaging_optin: null }, 'store-1');
    expect(r).toMatchObject({ store_id: 'store-1', phone: '9037187148', name: 'Keshon Hollis', email: 'k@x.com', loyalty_points: 430, nrs_consumer_id: '4491332', nrs_messaging_optin: false });
  });
  it('falls back to the loyalty id and drops bad numbers', () => {
    expect(memberToCustomer({ loyalty_membership_id: '9035551234' }, 's').phone).toBe('9035551234');
    expect(memberToCustomer({ cell_phone: '12345' }, 's')).toBeNull();
    expect(memberToCustomer({ cell_phone: '+19035551234', name: '' }, 's').name).toBeNull();
  });
  it('pages until a short page', async () => {
    const calls = [];
    const fetchImpl = async (url, opts) => {
      const { offset } = JSON.parse(opts.body);
      calls.push(offset);
      const n = offset === 0 ? 500 : 3;
      expect(opts.headers['papi-token']).toBe('tok');
      return { ok: true, json: async () => ({ result: Array.from({ length: n }, (_, i) => ({ cell_phone: `+1903555${String(offset + i).padStart(4, '0')}` })) }) };
    };
    const rows = await fetchNrsMembers(61345, { fetchImpl, token: 'tok' });
    expect(rows).toHaveLength(503);
    expect(calls).toEqual([0, 500]);
  });
});
