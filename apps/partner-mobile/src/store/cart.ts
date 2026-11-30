import { createCart } from '@wag/ui-mobile';
import { wagApi } from '../lib/api';

/** The one store cart every screen reads. */
export const cart = createCart(wagApi.store);
