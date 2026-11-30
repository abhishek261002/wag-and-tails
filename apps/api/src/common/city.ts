// Case/whitespace-insensitive city match, since "Kanpur", "kanpur " and
// "KANPUR" should all be treated as the same operating city regardless of
// how a partner or an address record happens to have it capitalized.
export function normalizeCity(city: string): string {
  return city.trim().toLowerCase();
}

/**
 * The names a booking's city goes by: the address's own city, and the website city chosen for the booking. They
 * differ where the website splits one city ("Mumbai" on the address, "South Mumbai" on the website).
 */
export function bookingCities(addressCity: string | null | undefined, websiteCityName?: string | null): string[] {
  const names = [addressCity, websiteCityName].filter((c): c is string => !!c && !!c.trim()).map((c) => c.trim());
  return names.filter((c, i) => names.findIndex((x) => normalizeCity(x) === normalizeCity(c)) === i);
}

/** Whether a partner working in `partnerCity` serves a booking known by any of these names. */
export function servesCity(partnerCity: string | null | undefined, names: string[]): boolean {
  const mine = normalizeCity(partnerCity ?? '');
  return !!mine && names.some((c) => normalizeCity(c) === mine);
}

/** The website's name for one of its city ids, or null (not a website booking, or the city is unknown). */
export async function websiteCityName(
  prisma: { wpCity: { findUnique(args: { where: { id: string } }): PromiseLike<{ name: string } | null> } },
  wpCityId: string | null | undefined
): Promise<string | null> {
  if (!wpCityId) return null;
  return (await prisma.wpCity.findUnique({ where: { id: wpCityId } }))?.name ?? null;
}
