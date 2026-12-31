// Helpers for promo texts: phone formatting, the exact text a customer gets,
// and how many SMS segments it costs.

export const OPT_OUT_FOOTER = 'Reply STOP to opt out';

// "7s Vape Love - Denison" -> "7s Vape Love Denison"
export function storeSenderName(storeName = '') {
  return String(storeName).replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

// Carriers expect the business name up front and an opt-out line at the end.
export function buildPromoText(message, storeName) {
  const body = String(message || '').trim();
  const name = storeSenderName(storeName);
  return `${name ? `${name}: ` : ''}${body}\n${OPT_OUT_FOOTER}`;
}

// Accepts "(903) 555-1234", "+1 903 555 1234", "9035551234"; returns 10 digits or null.
export function normalizePhone(input) {
  let d = String(input || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return /^[2-9]\d{9}$/.test(d) ? d : null;
}

export function formatPhone(digits) {
  const d = String(digits || '');
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d;
}

// GSM-7 texts fit 160 chars (153 per part when split); anything with emoji or
// other non-GSM characters drops to 70 (67 per part).
const GSM = /^[A-Za-z0-9 @£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;
export function smsSegments(text) {
  const t = String(text || '');
  const gsm = GSM.test(t);
  const single = gsm ? 160 : 70;
  const multi = gsm ? 153 : 67;
  const len = [...t].length;
  return { length: len, unicode: !gsm, segments: len <= single ? 1 : Math.ceil(len / multi) };
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function describeSchedule(p) {
  if (p?.schedule !== 'weekly') return 'One-time';
  const day = WEEKDAYS[p.send_weekday] ?? '?';
  return `Every ${day}${p.send_time ? ` at ${formatTime(p.send_time)}` : ''}`;
}

export function formatTime(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  if (Number.isNaN(h)) return '';
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${ap}`;
}

// Who a promo would actually reach: agreed to texts and not opted out.
export function isReachable(c) {
  return !!c?.sms_consent && !c?.opted_out_at;
}
