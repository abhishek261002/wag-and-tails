import type { AddOn, GroomingPackage } from '@wag/shared-types';

/** Labels for the progress bar. With the website connected the address is chosen right after the pet. */
export const groomingSteps = (websiteConnected: boolean) => [websiteConnected ? 'Pet & address' : 'Pet', 'Package', 'Time', 'Checkout'];

interface Chosen {
  package: GroomingPackage | null;
  addOns: AddOn[];
}

/** List price of what is chosen so far. Coupons and the website's final quote come at review. */
export const groomingTotal = (d: Chosen) => Number(d.package?.price ?? 0) + d.addOns.reduce((s, a) => s + Number(a.price), 0);

export const groomingSummary = (d: Chosen) => {
  const extras = d.addOns.length;
  return `${d.package?.name ?? 'Package'}${extras ? ` and ${extras} extra${extras === 1 ? '' : 's'}` : ''}`;
};
