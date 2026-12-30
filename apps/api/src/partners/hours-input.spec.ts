import { workingHours } from './hours-input';

const mon = { day: 'mon', startTime: '09:00', endTime: '18:00' };
describe('workingHours', () => {
  it('accepts a normal week and an empty one', () => {
    expect(workingHours([mon, { ...mon, day: 'tue' }])).toHaveLength(2);
    expect(workingHours([])).toEqual([]);
  });
  it('refuses anything unusable', () => {
    for (const bad of [undefined, null, {}, 'x', [null], [mon, mon], [{ ...mon, day: 'monday' }], [{ ...mon, startTime: '9am' }],
      [{ ...mon, endTime: '09:00' }], [{ ...mon, startTime: 5 }], [{ ...mon, endTime: '24:00' }]]) expect(workingHours(bad)).toBeNull();
  });
});
