import type { Product } from '@wag/shared-types';
import { peekCached, putCached } from '@wag/ui-mobile';

type Known = Product & { variants?: any[] };

/** Call as a product is tapped: its page then opens with the picture, name and price already there. */
export const rememberProduct = (product: { id: string }) => putCached(`seen:${product.id}`, product);

/**
 * What the app already knows of a product from a list it showed. The same product as the server's own page, except that
 * lists leave out the sizes that are sold out.
 */
export function knownProduct(id: string): Known | undefined {
  const inList = (key: string) => peekCached<{ data?: Known[] }>(key)?.data?.find((p) => p.id === id);
  return peekCached<Known>(`seen:${id}`) ?? inList('store:front') ?? inList('store:best') ?? inList('store:again');
}
