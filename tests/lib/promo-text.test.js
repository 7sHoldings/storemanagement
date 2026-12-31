import { describe, it, expect } from 'vitest';
import { buildPromoText, normalizePhone, formatPhone, smsSegments, describeSchedule, storeSenderName, isReachable } from '@/lib/promo-text';

describe('promo text', () => {
  it('names the store and adds the opt-out line', () => {
    expect(buildPromoText(' 20% off vapes this weekend ', '7s Vape Love - Denison'))
      .toBe('7s Vape Love Denison: 20% off vapes this weekend\nReply STOP to opt out');
    expect(storeSenderName('7s Smoke and Vape World - Bells')).toBe('7s Smoke and Vape World Bells');
  });
  it('normalizes US phone numbers', () => {
    expect(normalizePhone('(903) 555-1234')).toBe('9035551234');
    expect(normalizePhone('+1 903 555 1234')).toBe('9035551234');
    expect(normalizePhone('555-1234')).toBeNull();
    expect(normalizePhone('1035551234')).toBeNull();
    expect(formatPhone('9035551234')).toBe('(903) 555-1234');
  });
  it('counts SMS segments', () => {
    expect(smsSegments('a'.repeat(160))).toMatchObject({ segments: 1, unicode: false });
    expect(smsSegments('a'.repeat(161)).segments).toBe(2);
    expect(smsSegments('Deal 🔥')).toMatchObject({ segments: 1, unicode: true });
    expect(smsSegments('🔥'.repeat(71)).segments).toBe(2);
  });
  it('describes schedules', () => {
    expect(describeSchedule({ schedule: 'once' })).toBe('One-time');
    expect(describeSchedule({ schedule: 'weekly', send_weekday: 5, send_time: '10:00' })).toBe('Every Friday at 10:00 AM');
    expect(describeSchedule({ schedule: 'weekly', send_weekday: 0, send_time: '18:30' })).toBe('Every Sunday at 6:30 PM');
  });
  it('only reaches consenting, not opted-out customers', () => {
    expect(isReachable({ sms_consent: true })).toBe(true);
    expect(isReachable({ sms_consent: false })).toBe(false);
    expect(isReachable({ sms_consent: true, opted_out_at: '2026-12-01' })).toBe(false);
  });
});
