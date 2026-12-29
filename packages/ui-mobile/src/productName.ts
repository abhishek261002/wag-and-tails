/**
 * Shop names are written for search: "Product – size or colour | selling points". Where the product was already chosen
 * (an order), only the product and its size or colour are shown.
 */
export function shortProductName(name: string, variant?: string | null): { title: string; detail: string } {
  const full = String(name ?? '').trim();
  const details: string[] = [];
  let title = '';
  full.split(/\s*\|\s*/).forEach((part, i) => {
    const [head, ...rest] = part.split(/\s+[–—-]\s+/);
    if (i === 0) title = (head ?? '').trim();
    details.push(...rest.map((r) => r.trim()).filter(Boolean));
  });
  const v = String(variant ?? '').trim();
  // "Standard" is what the shop calls a product without options.
  if (v && !/^(standard|default)$/i.test(v) && !full.toLowerCase().includes(v.toLowerCase())) details.push(v);
  return { title: title || full, detail: details.join(', ') };
}
