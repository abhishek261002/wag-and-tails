import type { Prisma } from '@prisma/client';

// The store's filters (pet, size, combo) and its search, worked out from what the website already sends: product names,
// the Pet attribute and the variation names. Nothing extra has to be filled in on the website.

/** Pet sizes in order, with every spelling the website uses for them ("Medium", "Medium / Black", "M"). */
export const PET_SIZES = [
  { key: 'xs', label: 'X-Small', names: ['x-small', 'extra small', 'xs'] },
  { key: 's', label: 'Small', names: ['small', 's'] },
  { key: 'm', label: 'Medium', names: ['medium', 'm'] },
  { key: 'l', label: 'Large', names: ['large', 'l'] },
  { key: 'xl', label: 'X-Large', names: ['x-large', 'extra large', 'xl'] },
  { key: 'xxl', label: 'XX-Large', names: ['xx-large', 'xxl', '2xl'] },
] as const;

const insensitive = 'insensitive' as const;

/**
 * Products marked Dog/Cat on the website (Pet attribute or dog/cat tag), else ones whose name says so ("… for Dogs &
 * Cats", "Cat Harness"): most website products are not marked at all.
 */
export function petWhere(pet: 'dog' | 'cat'): Prisma.ProductWhereInput {
  const words = pet === 'dog' ? [' dog', 'puppy', 'puppies'] : [' cat', 'kitten'];
  return {
    OR: [
      { tags: { has: pet } },
      { AND: [{ tags: { isEmpty: true } }, { OR: [{ name: { startsWith: pet, mode: insensitive } }, ...words.map((w) => ({ name: { contains: w, mode: insensitive } }))] }] },
    ],
  };
}

/** Products that have this size in stock now. Null for a size we do not know. */
export function sizeWhere(key: string): Prisma.ProductWhereInput | null {
  const size = PET_SIZES.find((s) => s.key === key);
  if (!size) return null;
  return {
    variants: {
      some: {
        stockQty: { gt: 0 },
        OR: size.names.flatMap((n) => [
          { name: { equals: n, mode: insensitive } },
          { name: { startsWith: `${n} /`, mode: insensitive } },
        ]),
      },
    },
  };
}

/** Several things sold together: "Collar & Leash Set", "Grooming Kit", "Combo", "Pack of 3". Whole words only. */
export function comboWhere(): Prisma.ProductWhereInput {
  const words = ['combo', 'set', 'kit', 'bundle', 'hamper'];
  return {
    OR: [
      ...words.flatMap((w) => [
        { name: { equals: w, mode: insensitive } },
        { name: { startsWith: `${w} `, mode: insensitive } },
        { name: { endsWith: ` ${w}`, mode: insensitive } },
        { name: { contains: ` ${w} `, mode: insensitive } },
        { name: { contains: ` ${w},`, mode: insensitive } },
      ]),
      { name: { contains: 'pack of ', mode: insensitive } },
      // A product put in a "Combos" category on the website.
      { category: { name: { contains: 'combo', mode: insensitive } } },
    ],
  };
}

/** Every word must be in the product's name or its category, in any order: "dog shampoo" finds "Shampoo for Dogs". */
export function searchWhere(search: string): Prisma.ProductWhereInput[] {
  return search.trim().split(/\s+/).filter(Boolean).slice(0, 8).map((word) => {
    // "harnesses" also finds "harness", "leashes" finds "leash", "beds" finds "bed".
    const stem = word.length > 5 && /(sh|ss|ch|x)es$/i.test(word) ? word.slice(0, -2) : word.length > 3 && /[^s]s$/i.test(word) ? word.slice(0, -1) : word;
    return {
      OR: [
        { name: { contains: stem, mode: insensitive } },
        { category: { name: { contains: stem, mode: insensitive } } },
      ],
    };
  });
}
