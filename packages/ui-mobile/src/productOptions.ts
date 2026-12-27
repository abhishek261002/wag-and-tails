/** One size, colour or flavour of a store product. */
export interface ProductOption {
  id: string;
  name: string;
  retailPrice: number | string;
  mrp: number | string;
  stockQty: number;
  imageUrl?: string | null;
  /** What a partner pays. Only the partner app asks for it. */
  tradePrice?: number | string;
}

/** Which price a screen charges, and which printed price it strikes through (0 when none). */
export interface PriceRule {
  pay: (o: { retailPrice?: unknown; tradePrice?: unknown; mrp?: unknown }) => number;
  was: (o: { retailPrice?: unknown; tradePrice?: unknown; mrp?: unknown }) => number;
}

/** Customers pay the website price and see the MRP struck through. */
export const customerPrices: PriceRule = {
  pay: (o) => Number(o.retailPrice),
  was: (o) => Number(o.mrp),
};

/** Partners pay the partner price; the website price is struck through when it is higher, otherwise the MRP. */
export const partnerPrices: PriceRule = {
  pay: (o) => Number(o.tradePrice),
  was: (o) => {
    const pay = Number(o.tradePrice);
    const reference = pay < Number(o.retailPrice) ? Number(o.retailPrice) : Number(o.mrp);
    return reference > pay ? reference : 0;
  },
};

const SIZE = /^(x{0,2}-?small|medium|x{0,2}-?large|x{0,2}s|m|x{0,2}l|\d+(\.\d+)?\s*(ml|l|litres?|liters?|g|gm|kg|cm|inch|inches))$/i;
const COLOUR = /^(black|white|blue|red|green|yellow|orange|pink|purple|violet|grey|gray|brown|beige|cream|maroon|navy|turquoise|peach)$/i;

type Described = ReturnType<typeof describe>;
/** Worked out once for each product the server sent: a store page asks for the same ones on every redraw. */
const described = new WeakMap<PriceRule, WeakMap<object, Described>>();

/** What a store card needs to know about a product's options. */
export function describeOptions(product: any, prices: PriceRule = customerPrices): Described {
  let known = described.get(prices);
  if (!known) described.set(prices, (known = new WeakMap()));
  let answer = known.get(product);
  if (!answer) known.set(product, (answer = describe(product, prices)));
  return answer;
}

function describe(product: any, prices: PriceRule) {
  const options: ProductOption[] = [...(product.variants ?? [])].sort((a, b) => prices.pay(a) - prices.pay(b));
  // The cheapest one in stock: the price shown on the card.
  const cheapest = options.find((v) => v.stockQty > 0);
  const several = options.length > 1;
  // Some products differ by colour or flavour, so "size" is only said when every option really is one.
  const noun = options.every((v) => SIZE.test(String(v.name).trim())) ? 'size' : 'option';
  const shown = cheapest ?? options[0];
  return {
    options,
    cheapest,
    several,
    noun,
    soldOut: options.length > 0 && !cheapest,
    price: prices.pay(shown ?? product),
    mrp: prices.was(shown ?? product),
    /** True when the other options cost something different, so the card says "From". */
    from: several && new Set(options.map((v) => prices.pay(v))).size > 1,
  };
}

// ───────── rows of choices in the product drawer ─────────

export interface OptionGroup {
  label: 'Size' | 'Colour' | 'Option';
  values: string[];
}

const SIZE_RANK = ['xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large'];
const LETTER_RANK = ['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl'];

/** "200 ml" → 200 ml, "1 litre" → 1000 ml, "1 kg" → 1000 g; null for anything that is not an amount. */
function amountOf(name: string): { amount: number; unit: 'ml' | 'g' } | null {
  const m = /^(\d+(?:\.\d+)?)\s*(ml|l|litres?|liters?|g|gm|kg)$/i.exec(name.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2]!.toLowerCase();
  if (u === 'ml') return { amount: n, unit: 'ml' };
  if (u === 'g' || u === 'gm') return { amount: n, unit: 'g' };
  if (u === 'kg') return { amount: n * 1000, unit: 'g' };
  return { amount: n * 1000, unit: 'ml' };
}

function sizeRank(value: string): number {
  const v = value.trim().toLowerCase();
  const word = SIZE_RANK.indexOf(v);
  if (word >= 0) return word;
  const letter = LETTER_RANK.indexOf(v);
  if (letter >= 0) return letter;
  return amountOf(v)?.amount ?? Number.parseFloat(v);
}

/**
 * Splits option names into rows of choices. "Large / Black" style names give two rows (size and colour); everything
 * else is one row. `parts(option)` is the value the option has in each row.
 */
export function groupOptions(options: ProductOption[]) {
  const split = options.map((o) => String(o.name).split(' / ').map((s) => s.trim()));
  const rows = split.length > 0 && split[0]!.length > 1 && split.every((p) => p.length === split[0]!.length) ? split[0]!.length : 1;
  const parts = (o: ProductOption) => (rows === 1 ? [String(o.name).trim()] : String(o.name).split(' / ').map((s) => s.trim()));
  const groups: OptionGroup[] = Array.from({ length: rows }, (_, i) => {
    const values = [...new Set(options.map((o) => parts(o)[i]!))];
    if (values.every((v) => SIZE.test(v))) return { label: 'Size', values: values.sort((a, b) => sizeRank(a) - sizeRank(b)) };
    return { label: values.every((v) => COLOUR.test(v)) ? 'Colour' : 'Option', values };
  });
  return { groups, parts };
}

/**
 * The option to switch to when `value` is pressed in row `row`: one in stock if there is one, keeping as many of the
 * other rows' current choices as possible.
 */
export function pickOption(options: ProductOption[], parts: (o: ProductOption) => string[], current: ProductOption, row: number, value: string, prices: PriceRule = customerPrices): ProductOption | undefined {
  const now = parts(current);
  const kept = (o: ProductOption) => parts(o).filter((p, i) => i !== row && p === now[i]).length;
  return options
    .filter((o) => parts(o)[row] === value)
    .sort((a, b) => Number(b.stockQty > 0) - Number(a.stockQty > 0) || kept(b) - kept(a) || prices.pay(a) - prices.pay(b))[0];
}

/** Price per 100 ml or 100 g, only when every option is an amount of the same kind so they can be compared. */
export function unitPriceOf(options: ProductOption[], selected: ProductOption, prices: PriceRule = customerPrices) {
  if (options.length < 2) return null;
  const amounts = options.map((o) => amountOf(String(o.name)));
  if (amounts.some((a) => !a || a.amount <= 0 || a.unit !== amounts[0]!.unit)) return null;
  const per100 = (i: number) => (prices.pay(options[i]!) * 100) / amounts[i]!.amount;
  const index = options.findIndex((o) => o.id === selected.id);
  if (index < 0) return null;
  const mine = per100(index);
  return {
    price: Math.round(mine),
    unit: amounts[0]!.unit,
    /** True only when no other option is as cheap for the same amount. */
    best: options.every((_, i) => i === index || per100(i) > mine + 0.005),
  };
}
