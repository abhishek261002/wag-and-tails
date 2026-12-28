export interface ServiceGroup { title: string; items: string[] }

// First match wins, so "Paw massage" is paws (not massage) and "Face haircutting" is a haircut (not face).
const GROUPS: [title: string, match: RegExp][] = [
  ['Extra charges', /^extra:/i],
  ['Paws & nails', /\b(paws?|nails?)\b/i],
  ['Haircut', /hair|trim|styling|clipping|sanitary/i],
  ['Face & teeth', /\b(ears?|eyes?|teeth|tooth|dental|mouth|face)\b/i],
  ['Skin & comfort', /\b(ticks?|fleas?|massage|skin)\b/i],
  ['Bath & coat', /bath|shampoo|condition|dry|comb|brush|fragranc|perfume|matting/i],
];
const ORDER = ['Bath & coat', 'Haircut', 'Face & teeth', 'Paws & nails', 'Skin & comfort', 'Also included', 'Extra charges'];

/** The website types some services in Title Case and some not; shown the same way here. Notes on charges keep their own capitals. */
const tidy = (s: string) => {
  const t = s.trim();
  if (/^extra:/i.test(t)) return t.replace(/^extra:\s*/i, '');
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
};

/** A package's services sorted by type of care. Anything unknown lands under "Also included", never dropped. */
export function groupServices(services: string[]): ServiceGroup[] {
  const by: Record<string, string[]> = {};
  for (const s of services) {
    const title = GROUPS.find(([, re]) => re.test(s.trim()))?.[0] ?? 'Also included';
    (by[title] ??= []).push(tidy(s));
  }
  return ORDER.filter((t) => by[t]).map((title) => ({ title, items: by[title]! }));
}
