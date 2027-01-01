// Pulls each store's full NRS loyalty member list (the "Manage Customers"
// screen of NRS's Contact My Customers site) into our customers table.
// Endpoint found in the CRM site's traffic:
//   POST https://ucp.nrsplus.com/consumer/directory/fetch/{nrs_store_id}
//   header papi-token: <merchant token>, body {offset, limit}
import { normalizePhone } from '@/lib/promo-text';

const UCP_BASE = 'https://ucp.nrsplus.com';
const PAGE = 500;
const MAX_PAGES = 60; // 30k members per store — far above today's ~2k

export async function fetchNrsMembers(nrsStoreId, { fetchImpl = fetch, token = process.env.NRS_USER_TOKEN } = {}) {
  if (!token) throw new Error('NRS_USER_TOKEN not set');
  const all = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetchImpl(`${UCP_BASE}/consumer/directory/fetch/${nrsStoreId}`, {
      method: 'POST',
      headers: {
        'papi-token': token,
        'Content-Type': 'application/json',
        Origin: 'https://crm-merchant.nrsplus.com',
        Referer: 'https://crm-merchant.nrsplus.com/',
      },
      body: JSON.stringify({ offset: page * PAGE, limit: PAGE }),
    });
    if (!res.ok) throw new Error(`NRS member list (store ${nrsStoreId}) → HTTP ${res.status}`);
    const json = await res.json();
    const rows = Array.isArray(json?.result) ? json.result : [];
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}

// NRS member → customers row (null when the phone isn't a usable US number).
export function memberToCustomer(m, storeId) {
  const phone = normalizePhone(m?.cell_phone || m?.loyalty_membership_id);
  if (!phone) return null;
  const name = (m.customer_name || m.name || [m.ucp_first_name, m.ucp_last_name].filter(Boolean).join(' ') || '').trim();
  return {
    store_id: storeId,
    phone,
    name: name || null,
    email: (m.email || '').trim() || null,
    loyalty_points: Number.isFinite(Number(m.total_points)) ? Math.round(Number(m.total_points)) : null,
    nrs_consumer_id: m.consumer_id != null ? String(m.consumer_id) : null,
    nrs_messaging_optin: !!m.messaging_optin,
    updated_at: new Date().toISOString(),
  };
}

export async function syncNrsCustomers(admin, { fetchImpl } = {}) {
  const { data: stores, error } = await admin.from('stores').select('id, name, nrs_store_id').eq('is_active', true);
  if (error) throw error;
  // Stores in parallel: NRS takes ~7s per 500-member page, so one store at a
  // time would run past the function limit.
  return Promise.all((stores || []).filter((s) => s.nrs_store_id).map(async (st) => {
    try {
      const members = await fetchNrsMembers(st.nrs_store_id, fetchImpl ? { fetchImpl } : {});
      const seen = new Set();
      const rows = [];
      for (const m of members) {
        const r = memberToCustomer(m, st.id);
        if (r && !seen.has(r.phone)) { seen.add(r.phone); rows.push(r); }
      }
      for (let i = 0; i < rows.length; i += 500) {
        // Upsert only the NRS-owned fields; consent/opt-out we record stay as they are.
        const { error: upErr } = await admin.from('customers').upsert(rows.slice(i, i + 500), { onConflict: 'store_id,phone' });
        if (upErr) throw upErr;
      }
      return { store: st.name, members: members.length, saved: rows.length };
    } catch (e) {
      return { store: st.name, error: e.message };
    }
  }));
}
