'use client';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Loading, Alert, PageHeader, Button, Field, Modal, EmptyState, StorePills } from '@/components/UI';
import { Card, Badge } from '@/components/ui';
import { storeShortName } from '@/lib/utils';
import {
  buildPromoText, normalizePhone, formatPhone, smsSegments, describeSchedule,
  isReachable, WEEKDAYS,
} from '@/lib/promo-text';

const inputCls = 'w-full h-10 px-3 rounded-lg border border-[#E4E4E7] bg-white text-[14px] text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#A21CAF]';
const TEST_PHONE_KEY = 'promos.testPhone';

// Texting is not connected yet: until a provider is wired in, promos are
// saved (draft or weekly schedule) and the Send buttons explain why they wait.
const SENDING_CONNECTED = false;

export default function PromosPage() {
  const { supabase, isOwner, user } = useAuth();
  const [tab, setTab] = useState('promos');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [stores, setStores] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [promos, setPromos] = useState([]);
  const [sends, setSends] = useState([]);
  const [editing, setEditing] = useState(null); // promo object or {} for new

  const load = async () => {
    setErr('');
    try {
      const [st, cu, pr, se] = await Promise.all([
        supabase.from('stores').select('id, name').eq('is_active', true).order('name'),
        fetchAllCustomers(supabase),
        supabase.from('promos').select('*').order('created_at', { ascending: false }),
        supabase.from('promo_sends').select('*').order('sent_at', { ascending: false }).limit(200),
      ]);
      for (const r of [st, pr, se]) if (r.error) throw r.error;
      setStores(st.data || []);
      setCustomers(cu);
      setPromos(pr.data || []);
      setSends(se.data || []);
    } catch (e) {
      setErr(e?.message || 'Could not load promos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (isOwner) load(); else setLoading(false); }, [isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  const audience = useMemo(() => {
    const m = {};
    for (const s of stores) m[s.id] = { total: 0, reachable: 0, optedOut: 0 };
    for (const c of customers) {
      const a = m[c.store_id];
      if (!a) continue;
      a.total++;
      if (isReachable(c)) a.reachable++;
      if (c.opted_out_at) a.optedOut++;
    }
    return m;
  }, [stores, customers]);

  if (!isOwner) return <div className="text-[var(--text-muted)] text-center py-20">Owner access required</div>;
  if (loading) return <Loading />;

  const storeName = (id) => storeShortName(stores.find((s) => s.id === id)?.name || '');

  return (
    <div className="max-w-[1100px]">
      <PageHeader title="Promos" subtitle="Weekly deals by text, sent only to each store's own customers">
        {tab === 'promos' && <Button onClick={() => setEditing({})}>+ New promo</Button>}
      </PageHeader>

      {err && <Alert type="error">{err}</Alert>}
      {!SENDING_CONNECTED && (
        <Alert type="warning">
          Texting isn&apos;t connected yet, so nothing is sent. You can write promos and set weekly schedules now; they start sending once a texting service is connected.
        </Alert>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5">
        {stores.map((s) => (
          <Card key={s.id} padding="sm">
            <div className="text-[13px] font-semibold text-[#18181B] truncate">{storeShortName(s.name)}</div>
            <div className="text-[22px] font-semibold tabular-nums leading-tight mt-1">{audience[s.id]?.total ?? 0}</div>
            <div className="text-[12px] text-[#71717A]">customers · {audience[s.id]?.reachable ?? 0} agreed to texts</div>
          </Card>
        ))}
      </div>

      <div role="tablist" className="flex gap-1 border-b border-[#E4E4E7] mb-4">
        {[['promos', 'Promos'], ['customers', 'Customers'], ['history', 'Sent history']].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`h-10 px-3 -mb-px border-b-2 text-[14px] ${tab === k ? 'border-[#A21CAF] text-[#86198F] font-semibold' : 'border-transparent text-[#52525B] font-medium'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'promos' && (
        <PromoList promos={promos} storeName={storeName} audience={audience}
          onEdit={setEditing} supabase={supabase} reload={load} setErr={setErr} />
      )}
      {tab === 'customers' && (
        <CustomersTab stores={stores} customers={customers} setCustomers={setCustomers} supabase={supabase} setErr={setErr} reload={load} />
      )}
      {tab === 'history' && (
        sends.length === 0
          ? <Card><EmptyState title="No promos sent yet" message="Each send will show here with how many texts went out, were delivered, failed, or opted out." /></Card>
          : (
            <Card padding="sm">
              <table className="w-full text-[13px]">
                <thead><tr className="text-left text-[#71717A]"><th className="py-2 px-2">When</th><th className="px-2">Promo</th><th className="px-2">Store</th><th className="px-2 text-right">Sent</th><th className="px-2 text-right">Delivered</th><th className="px-2 text-right">Failed</th><th className="px-2 text-right">Opted out</th></tr></thead>
                <tbody>
                  {sends.map((r) => (
                    <tr key={r.id} className="border-t border-[#F4F4F5]">
                      <td className="py-2 px-2">{new Date(r.sent_at).toLocaleString()}</td>
                      <td className="px-2">{promos.find((p) => p.id === r.promo_id)?.title || '—'}</td>
                      <td className="px-2">{storeName(r.store_id)}</td>
                      <td className="px-2 text-right tabular-nums">{r.recipients}</td>
                      <td className="px-2 text-right tabular-nums">{r.delivered}</td>
                      <td className="px-2 text-right tabular-nums">{r.failed}</td>
                      <td className="px-2 text-right tabular-nums">{r.opted_out}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )
      )}

      {editing && (
        <PromoEditor promo={editing} stores={stores} audience={audience} supabase={supabase} userId={user?.id}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </div>
  );
}

async function fetchAllCustomers(supabase) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('customers')
      .select('id, store_id, phone, name, loyalty_points, first_seen, last_seen, visits, sms_consent, opted_out_at, source')
      .order('last_seen', { ascending: false, nullsFirst: false }).order('loyalty_points', { ascending: false, nullsFirst: false })
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

function statusBadge(p) {
  if (p.status === 'scheduled') return <Badge variant="success">Weekly on</Badge>;
  if (p.status === 'paused') return <Badge variant="warning">Paused</Badge>;
  if (p.status === 'sent') return <Badge variant="info">Sent</Badge>;
  return <Badge>Draft</Badge>;
}

function PromoList({ promos, storeName, audience, onEdit, supabase, reload, setErr }) {
  if (!promos.length) {
    return <Card><EmptyState title="No promos yet" message="Write this week's deal, pick the stores, and add a picture if you like." action={<Button onClick={() => onEdit({})}>+ New promo</Button>} /></Card>;
  }
  const setStatus = async (p, status) => {
    const { error } = await supabase.from('promos').update({ status, updated_at: new Date().toISOString() }).eq('id', p.id);
    if (error) setErr(error.message); else reload();
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    const { error } = await supabase.from('promos').delete().eq('id', p.id);
    if (error) return setErr(error.message);
    if (p.image_path) await supabase.storage.from('promos').remove([p.image_path]);
    reload();
  };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {promos.map((p) => {
        const reach = p.store_ids.reduce((n, id) => n + (audience[id]?.reachable || 0), 0);
        return (
          <Card key={p.id}>
            <div className="flex items-start gap-3">
              {p.image_url && <img src={p.image_url} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0 border border-[#E4E4E7]" />}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[15px] font-semibold text-[#18181B] truncate">{p.title}</span>
                  {statusBadge(p)}
                </div>
                <div className="text-[12px] text-[#71717A] mt-0.5">
                  {p.store_ids.map(storeName).join(', ')} · {describeSchedule(p)} · reaches {reach}
                </div>
                <p className="text-[13px] text-[#3F3F46] mt-2 whitespace-pre-wrap break-words line-clamp-3">{p.message}</p>
              </div>
            </div>
            <div className="flex gap-2 mt-3 flex-wrap">
              <Button variant="secondary" onClick={() => onEdit(p)}>Edit</Button>
              {p.schedule === 'weekly' && p.status !== 'scheduled' && <Button variant="secondary" onClick={() => setStatus(p, 'scheduled')}>Turn weekly on</Button>}
              {p.status === 'scheduled' && <Button variant="secondary" onClick={() => setStatus(p, 'paused')}>Pause</Button>}
              <Button variant="danger" onClick={() => remove(p)}>Delete</Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function PromoEditor({ promo, stores, audience, supabase, userId, onClose, onSaved }) {
  const isNew = !promo.id;
  const [title, setTitle] = useState(promo.title || '');
  const [message, setMessage] = useState(promo.message || '');
  const [storeIds, setStoreIds] = useState(promo.store_ids || []);
  const [schedule, setSchedule] = useState(promo.schedule || 'weekly');
  const [weekday, setWeekday] = useState(promo.send_weekday ?? 5);
  const [time, setTime] = useState(promo.send_time || '10:00');
  const [imageUrl, setImageUrl] = useState(promo.image_url || '');
  const [imagePath, setImagePath] = useState(promo.image_path || '');
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [testPhone, setTestPhone] = useState(() => (typeof window !== 'undefined' && localStorage.getItem(TEST_PHONE_KEY)) || '');
  const [testNote, setTestNote] = useState('');

  const previewStore = stores.find((s) => s.id === storeIds[0])?.name || stores[0]?.name || '';
  const preview = buildPromoText(message || 'Your message here', previewStore);
  const seg = smsSegments(preview);
  const reach = storeIds.reduce((n, id) => n + (audience[id]?.reachable || 0), 0);
  const previewSrc = file ? URL.createObjectURL(file) : imageUrl;

  const toggleStore = (id) => setStoreIds((ids) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

  const save = async (status) => {
    setErr('');
    if (!title.trim()) return setErr('Give the promo a name.');
    if (!message.trim()) return setErr('Write the promo text.');
    if (!storeIds.length) return setErr('Pick at least one store.');
    setSaving(true);
    try {
      let path = imagePath, url = imageUrl;
      if (file) {
        if (file.size > 5 * 1024 * 1024) throw new Error('Picture is too big — keep it under 5 MB.');
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        path = `${new Date().toISOString().slice(0, 10)}/${Math.random().toString(36).slice(2, 10)}.${ext}`;
        const up = await supabase.storage.from('promos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
        if (up.error) throw up.error;
        url = supabase.storage.from('promos').getPublicUrl(path).data?.publicUrl || '';
        if (imagePath && imagePath !== path) await supabase.storage.from('promos').remove([imagePath]);
      }
      const row = {
        title: title.trim(),
        message: message.trim(),
        store_ids: storeIds,
        schedule,
        send_weekday: schedule === 'weekly' ? Number(weekday) : null,
        send_time: schedule === 'weekly' ? time : null,
        image_path: path || null,
        image_url: url || null,
        status,
        updated_at: new Date().toISOString(),
      };
      const res = isNew
        ? await supabase.from('promos').insert({ ...row, created_by: userId || null })
        : await supabase.from('promos').update(row).eq('id', promo.id);
      if (res.error) throw res.error;
      onSaved();
    } catch (e) {
      setErr(e?.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const removeImage = () => { setFile(null); setImageUrl(''); };

  const sendTest = () => {
    const p = normalizePhone(testPhone);
    if (!p) return setTestNote('Enter a 10-digit US phone number.');
    localStorage.setItem(TEST_PHONE_KEY, testPhone);
    setTestNote(SENDING_CONNECTED ? 'Sending…' : `Texting isn't connected yet — once it is, this sends the promo to ${formatPhone(p)} only.`);
  };

  return (
    <Modal title={isNew ? 'New promo' : 'Edit promo'} onClose={onClose} wide>
      {err && <Alert type="error">{err}</Alert>}
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0">
          <Field label="Promo name (only you see this)">
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekend vape deal" maxLength={80} />
          </Field>
          <Field label="Text message">
            <textarea className={`${inputCls} h-28 py-2 resize-y`} value={message} onChange={(e) => setMessage(e.target.value)}
              placeholder="20% off all disposables this Fri–Sun. Show this text at the counter." maxLength={1000} />
            <div className="text-[12px] text-[#71717A] mt-1">
              {seg.length} characters · {seg.segments} text{seg.segments > 1 ? ' parts' : ''}{seg.unicode ? ' (emoji make texts shorter)' : ''}
            </div>
          </Field>
          <Field label="Picture (optional)">
            {previewSrc ? (
              <div className="flex items-center gap-3">
                <img src={previewSrc} alt="Promo" className="w-20 h-20 rounded-lg object-cover border border-[#E4E4E7]" />
                <Button variant="secondary" onClick={removeImage}>Remove</Button>
              </div>
            ) : (
              <input type="file" accept="image/jpeg,image/png,image/gif" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-[13px]" />
            )}
          </Field>
          <Field label="Send to customers of">
            <div className="flex flex-wrap gap-1.5">
              {stores.map((s) => {
                const on = storeIds.includes(s.id);
                return (
                  <button key={s.id} type="button" aria-pressed={on} onClick={() => toggleStore(s.id)}
                    className={`h-9 px-3 rounded-full border text-[13px] ${on ? 'bg-[#FAE8FF] border-[#E9C4EE] text-[#86198F] font-semibold' : 'bg-white border-[#E4E4E7] text-[#52525B] font-medium'}`}>
                    {storeShortName(s.name)} · {audience[s.id]?.reachable || 0}
                  </button>
                );
              })}
            </div>
            <div className="text-[12px] text-[#71717A] mt-1">Each store&apos;s customers get the text from that store only. Reaches {reach} customer{reach === 1 ? '' : 's'} who agreed to texts.</div>
          </Field>
          <Field label="When">
            <div className="flex flex-wrap gap-2 items-center">
              <select className={`${inputCls} w-auto`} value={schedule} onChange={(e) => setSchedule(e.target.value)}>
                <option value="weekly">Every week</option>
                <option value="once">One time</option>
              </select>
              {schedule === 'weekly' && (
                <>
                  <select className={`${inputCls} w-auto`} value={weekday} onChange={(e) => setWeekday(e.target.value)}>
                    {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                  </select>
                  <input type="time" className={`${inputCls} w-auto`} value={time} onChange={(e) => setTime(e.target.value)} />
                  <span className="text-[12px] text-[#71717A]">Central time</span>
                </>
              )}
            </div>
          </Field>
        </div>

        <div>
          <div className="text-[13px] font-medium text-[#3F3F46] mb-1.5">What customers see</div>
          <div className="rounded-2xl bg-[#F4F4F5] p-3">
            {previewSrc && <img src={previewSrc} alt="" className="w-full rounded-xl mb-2 object-cover max-h-48" />}
            <div className="bg-white rounded-2xl rounded-bl-md px-3 py-2 text-[14px] text-[#18181B] whitespace-pre-wrap break-words shadow-sm">{preview}</div>
          </div>
          <div className="mt-4">
            <div className="text-[13px] font-medium text-[#3F3F46] mb-1.5">Send a test to your phone</div>
            <div className="flex gap-2">
              <input className={inputCls} inputMode="tel" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="(469) 555-1234" />
              <Button variant="secondary" onClick={sendTest}>Test</Button>
            </div>
            {testNote && <div className="text-[12px] text-[#71717A] mt-1">{testNote}</div>}
          </div>
        </div>
      </div>

      <div className="flex gap-2 justify-end mt-5 flex-wrap">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="secondary" disabled={saving} onClick={() => save('draft')}>Save draft</Button>
        {schedule === 'weekly'
          ? <Button disabled={saving} onClick={() => save('scheduled')}>{saving ? 'Saving…' : 'Save & turn weekly on'}</Button>
          : <Button disabled={saving || !SENDING_CONNECTED} title={SENDING_CONNECTED ? '' : 'Texting not connected yet'} onClick={() => save('sent')}>Send now</Button>}
      </div>
    </Modal>
  );
}

function CustomersTab({ stores, customers, setCustomers, supabase, setErr, reload }) {
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState('');
  const syncFromNrs = async () => {
    setSyncing(true); setSyncNote('Getting every store\'s loyalty members from NRS — about a minute…');
    try {
      const res = await fetch('/api/customers/sync-nrs', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const parts = (json.results || []).map((r) => r.error ? `${storeShortName(r.store)}: failed (${r.error})` : `${storeShortName(r.store)} ${r.saved}`);
      setSyncNote(`Updated from NRS — ${parts.join(' · ')}`);
      await reload();
    } catch (e) {
      setSyncNote(`Couldn't refresh from NRS: ${e.message}`);
    } finally {
      setSyncing(false);
    }
  };
  const [store, setStore] = useState(stores[0]?.id || '');
  const [q, setQ] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [addNote, setAddNote] = useState('');
  const [busy, setBusy] = useState(false);

  const list = customers.filter((c) => (!store || c.store_id === store) && (!q || c.phone.includes(q.replace(/\D/g, '') || '~') || (c.name || '').toLowerCase().includes(q.toLowerCase())));
  const shown = list.slice(0, 300);
  const storeLabel = storeShortName(stores.find((s) => s.id === store)?.name || '');

  const patch = async (ids, values) => {
    setBusy(true);
    const { error } = await supabase.from('customers').update({ ...values, updated_at: new Date().toISOString() }).in('id', ids);
    setBusy(false);
    if (error) return setErr(error.message);
    setCustomers((cs) => cs.map((c) => ids.includes(c.id) ? { ...c, ...values } : c));
  };

  const add = async () => {
    setAddNote('');
    const p = normalizePhone(newPhone);
    if (!p) return setAddNote('Enter a 10-digit US phone number.');
    if (!store) return setAddNote('Pick a store first.');
    setBusy(true);
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase.from('customers')
      .upsert({ store_id: store, phone: p, sms_consent: true, opted_out_at: null, source: 'manual', first_seen: today, last_seen: today }, { onConflict: 'store_id,phone' })
      .select('id, store_id, phone, name, loyalty_points, first_seen, last_seen, visits, sms_consent, opted_out_at, source').single();
    setBusy(false);
    if (error) return setAddNote(error.message);
    setCustomers((cs) => [data, ...cs.filter((c) => c.id !== data.id)]);
    setNewPhone('');
    setAddNote(`Added ${formatPhone(p)} to ${storeLabel} as agreed to texts.`);
  };

  const notAgreed = list.filter((c) => !c.sms_consent && !c.opted_out_at);

  return (
    <div>
      <StorePills stores={stores} value={store} onChange={setStore} showAll={false} />
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <Button variant="secondary" disabled={syncing} onClick={syncFromNrs}>{syncing ? 'Refreshing…' : 'Refresh from NRS'}</Button>
        <span className="text-[12px] text-[#71717A]">{syncNote || 'Pulls every store\'s NRS loyalty members. Also runs by itself every morning.'}</span>
      </div>
      <Card className="mb-3">
        <div className="text-[14px] font-semibold text-[#18181B] mb-1">Add a customer who signed up for texts</div>
        <p className="text-[12px] text-[#71717A] mb-2">For customers who said yes at the counter. They&apos;re added to {storeLabel || 'this store'} as agreed to texts.</p>
        <div className="flex gap-2 max-w-md">
          <input className={inputCls} inputMode="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="(903) 555-1234" />
          <Button disabled={busy} onClick={add}>Add</Button>
        </div>
        {addNote && <div className="text-[12px] text-[#71717A] mt-1">{addNote}</div>}
      </Card>

      <div className="flex gap-2 items-center mb-2 flex-wrap">
        <input className={`${inputCls} max-w-[220px]`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search phone or name" />
        <span className="text-[13px] text-[#71717A]">{list.length} customers</span>
        {notAgreed.length > 0 && (
          <Button variant="secondary" className="ml-auto" disabled={busy}
            onClick={() => { if (window.confirm(`Mark all ${notAgreed.length} ${storeLabel} customers shown as agreed to texts? Only do this if they actually agreed.`)) patch(notAgreed.map((c) => c.id), { sms_consent: true }); }}>
            Mark all shown as agreed
          </Button>
        )}
      </div>

      <Card padding="sm">
        {shown.length === 0 ? <EmptyState title="No customers" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] min-w-[600px]">
              <thead><tr className="text-left text-[#71717A]"><th className="py-2 px-2">Phone</th><th className="px-2">Name</th><th className="px-2 text-right">Points</th><th className="px-2">Last visit</th><th className="px-2">Texts</th><th className="px-2" /></tr></thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} className="border-t border-[#F4F4F5]">
                    <td className="py-2 px-2 tabular-nums whitespace-nowrap">{formatPhone(c.phone)}</td>
                    <td className="px-2 truncate max-w-[180px]">{c.name || '—'}</td>
                    <td className="px-2 text-right tabular-nums">{c.loyalty_points ?? '—'}</td>
                    <td className="px-2 whitespace-nowrap">{c.last_seen || '—'}</td>
                    <td className="px-2">
                      {c.opted_out_at ? <Badge variant="danger">Opted out</Badge>
                        : c.sms_consent ? <Badge variant="success">Agreed</Badge>
                          : <Badge>Not asked</Badge>}
                    </td>
                    <td className="px-2 text-right whitespace-nowrap">
                      {c.opted_out_at ? null : c.sms_consent
                        ? <button className="text-[12px] text-[#B91C1C] font-medium" disabled={busy} onClick={() => patch([c.id], { opted_out_at: new Date().toISOString(), sms_consent: false })}>Opt out</button>
                        : <button className="text-[12px] text-[#86198F] font-medium" disabled={busy} onClick={() => patch([c.id], { sms_consent: true })}>Mark agreed</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length > shown.length && <div className="text-[12px] text-[#71717A] p-2">Showing the 300 most recent. Search to find others.</div>}
          </div>
        )}
      </Card>
    </div>
  );
}
