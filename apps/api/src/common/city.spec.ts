import { bookingCities, servesCity } from './city.js';

describe('matching a partner to a booking by city', () => {
  it('goes by the address city, ignoring case and spaces', () => {
    expect(servesCity(' kanpur ', bookingCities('Kanpur'))).toBe(true);
    expect(servesCity('Lucknow', bookingCities('Kanpur'))).toBe(false);
  });

  it('also goes by the website city, where the website splits one city', () => {
    const names = bookingCities('Mumbai', 'South Mumbai');
    expect(servesCity('South Mumbai', names)).toBe(true);
    expect(servesCity('Mumbai', names)).toBe(true);
    expect(servesCity('North Mumbai', names)).toBe(false);
  });

  it('lists a city once when both names are the same', () => {
    expect(bookingCities('kanpur', 'Kanpur')).toEqual(['kanpur']);
  });

  it('matches nobody without a partner city or any booking city', () => {
    expect(servesCity(null, bookingCities('Kanpur'))).toBe(false);
    expect(servesCity('', bookingCities('', null))).toBe(false);
  });
});
