/**
 * The address a partner has to find: "QA Flat 12, Shahnajaf Road, Hazratganj, Lucknow 226001".
 * Parts already written on an earlier line (people often type the city or pincode there) are not repeated.
 */
export function addressText(a: { line1: string; line2?: string | null; city?: string | null; pincode?: string | null }): string {
  const clean = (s?: string | null) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/^[\s,]+|[\s,]+$/g, '');
  let out = clean(a.line1);
  const line2 = clean(a.line2);
  if (line2 && !out.toLowerCase().includes(line2.toLowerCase())) out += `${out ? ', ' : ''}${line2}`;
  const words = () => out.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const city = clean(a.city);
  const pin = clean(a.pincode);
  // Only the last words count for the city: "Lucknow Road, Kanpur" still needs its own city.
  const endsWithCity = !!city && out.toLowerCase().replace(/[\s,\-0-9]+$/, '').endsWith(city.toLowerCase());
  if (city && !endsWithCity) out += `${out ? ', ' : ''}${city}`;
  if (pin && !words().includes(pin)) out += ` ${pin}`;
  return out.trim();
}
