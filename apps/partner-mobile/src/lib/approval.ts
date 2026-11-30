import * as SecureStore from 'expo-secure-store';

// Whether this account was approved the last time the server was asked, so the next launch need not wait for it.
// Kept per account: someone else signing in on the same phone is checked afresh.
const key = (userId: string) => `wag_partner_approved_${userId.replace(/[^A-Za-z0-9._-]/g, '')}`;

export async function wasApproved(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  try {
    return (await SecureStore.getItemAsync(key(userId))) === '1';
  } catch {
    return false;
  }
}

export async function rememberApproval(userId: string | null, approved: boolean): Promise<void> {
  if (!userId) return;
  try {
    if (approved) await SecureStore.setItemAsync(key(userId), '1');
    else await SecureStore.deleteItemAsync(key(userId));
  } catch {
    // No saved answer just means the next launch asks the server first.
  }
}
