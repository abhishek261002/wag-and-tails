import { hoursSummary, hoursView, isOnDuty, splitByDuty, weekOf, type HoursRow } from './working-hours.js';

// An instant from India time (IST = UTC+5:30). 2026-12-07 is a Monday, 2026-12-13 a Sunday.
const ist = (date: string, hm: string) => new Date(`${date}T${hm}:00+05:30`);
const MON = '2026-12-07';
const SUN = '2026-12-13';
const monToSat = (start = '09:00', end = '19:00'): HoursRow[] => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((day) => ({ day, startTime: start, endTime: end }));

describe('partners\' working hours', () => {
  describe('a partner who never saved hours', () => {
    it('works every day, 9:00 am to 7:00 pm', () => {
      expect(isOnDuty([], ist(MON, '09:00'))).toBe(true);
      expect(isOnDuty([], ist(SUN, '14:00'))).toBe(true);
      expect(isOnDuty(null, ist(MON, '18:59'))).toBe(true);
      expect(isOnDuty([], ist(MON, '19:00'))).toBe(false);
      expect(isOnDuty([], ist(MON, '08:59'))).toBe(false);
      expect(hoursSummary([])).toBe('Every day 9:00 am – 7:00 pm');
    });
  });

  describe('a job\'s time against the hours that day', () => {
    it('includes the start time and excludes the end time', () => {
      const rows = monToSat('10:00', '16:00');
      expect(isOnDuty(rows, ist(MON, '10:00'))).toBe(true);
      expect(isOnDuty(rows, ist(MON, '15:59'))).toBe(true);
      expect(isOnDuty(rows, ist(MON, '16:00'))).toBe(false);
      expect(isOnDuty(rows, ist(MON, '09:30'))).toBe(false);
    });

    it('is off on a day with no hours saved', () => {
      expect(isOnDuty(monToSat(), ist(SUN, '11:00'))).toBe(false);
    });

    it('uses India time, not the server clock: 8 pm IST is 14:30 UTC', () => {
      const lateEvening = new Date('2026-12-07T14:30:00Z'); // 8:00 pm IST on Monday
      expect(isOnDuty(monToSat(), lateEvening)).toBe(false);
      const morning = new Date('2026-12-07T04:00:00Z'); // 9:30 am IST on Monday
      expect(isOnDuty(monToSat(), morning)).toBe(true);
    });

    it('takes the day from India time too: 10 pm Sunday UTC is already Monday in India', () => {
      const earlyMonday = new Date('2026-12-06T22:00:00Z'); // 3:30 am IST Monday: before hours
      expect(isOnDuty(monToSat(), earlyMonday)).toBe(false);
      const sundayNightUtc = new Date('2026-12-06T03:45:00Z'); // 9:15 am IST Sunday: Sunday is off
      expect(isOnDuty(monToSat(), sundayNightUtc)).toBe(false);
    });
  });

  describe('the line shown to the admin', () => {
    it('groups days that share the same hours', () => {
      expect(hoursSummary(monToSat())).toBe('Mon–Sat 9:00 am – 7:00 pm · Sun off');
    });

    it('splits a week with a short Saturday', () => {
      const rows = [...monToSat().filter((r) => r.day !== 'sat'), { day: 'sat', startTime: '10:00', endTime: '16:00' }];
      expect(hoursSummary(rows)).toBe('Mon–Fri 9:00 am – 7:00 pm · Sat 10:00 am – 4:00 pm · Sun off');
    });

    it('lists scattered off days', () => {
      const rows = ['mon', 'wed', 'fri'].map((day) => ({ day, startTime: '09:00', endTime: '19:00' }));
      expect(hoursSummary(rows)).toBe('Mon 9:00 am – 7:00 pm · Wed 9:00 am – 7:00 pm · Fri 9:00 am – 7:00 pm · Tue, Thu, Sat, Sun off');
    });

    it('says when it is the saved default or a saved week, and who is on duty now', () => {
      expect(hoursView([]).saved).toBe(false);
      const v = hoursView(monToSat(), ist(MON, '12:00'));
      expect(v.saved).toBe(true);
      expect(v.onDutyNow).toBe(true);
      expect(v.week.sun).toBeNull();
      expect(weekOf(monToSat()).mon).toEqual({ start: '09:00', end: '19:00' });
    });
  });

  describe('who is rung about a job', () => {
    const rowsFor = (map: Record<string, HoursRow[]>) => ({
      partnerAvailability: { findMany: async ({ where }: any) => (where.partnerId.in as string[]).flatMap((id) => (map[id] ?? []).map((r) => ({ partnerId: id, ...r }))) },
    }) as any;
    const db = rowsFor({ alone: monToSat('09:00', '19:00'), early: monToSat('06:00', '12:00'), sundayOnly: [{ day: 'sun', startTime: '09:00', endTime: '19:00' }] });

    it('rings partners on duty at the job time and skips the rest', async () => {
      const r = await splitByDuty(db, ['alone', 'early', 'sundayOnly', 'neverSaved'], ist(MON, '15:00'));
      expect([...r.onDuty].sort()).toEqual(['alone', 'neverSaved']);
      expect(r.skipped.sort()).toEqual(['early', 'sundayOnly']);
    });

    it('does not limit a job with no fixed time (a walk wanted right now)', async () => {
      const r = await splitByDuty(db, ['alone', 'early', 'sundayOnly'], null);
      expect(r.onDuty.size).toBe(3);
      expect(r.skipped).toEqual([]);
    });

    it('asks the database nothing when nobody is listed', async () => {
      const r = await splitByDuty({ partnerAvailability: { findMany: async () => { throw new Error('should not be called'); } } } as any, [], ist(MON, '15:00'));
      expect(r.onDuty.size).toBe(0);
    });
  });
});
