/** Where this partner's earnings go, in a few words ("your bank account ending 1234"), or null when nothing is saved. */
export function payToText(p: any): string | null {
  if (p?.upiId) return `your UPI ID ${p.upiId}`;
  if (p?.bankAccountNumber) return `your bank account ending ${String(p.bankAccountNumber).slice(-4)}`;
  return null;
}
