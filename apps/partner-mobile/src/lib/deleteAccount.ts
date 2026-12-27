import { Alert } from 'react-native';
import { router } from 'expo-router';
import { wagApi } from './api';

const SUBJECT = 'Delete my partner account';

/**
 * Google Play asks every app with sign-up for a way to delete the account. A partner's goes to the team as a support
 * ticket instead of happening at once: open jobs, pay and dues have to be settled first.
 */
export function askToDeleteAccount() {
  Alert.alert('Delete your account?', 'We will send your request to our team. They will settle any open jobs and payments with you, then delete your account and your Aadhaar details.', [
    { text: 'Keep my account', style: 'cancel' },
    { text: 'Send request', style: 'destructive', onPress: send },
  ]);
}

async function send() {
  try {
    const open = (await wagApi.support.listTickets()).find((t) => t.subject === SUBJECT && t.status !== 'resolved');
    const ticket = open ?? (await wagApi.support.createTicket({ subject: SUBJECT, description: 'Please delete my partner account and my details.' }));
    router.push({ pathname: '/account/support/[id]', params: { id: ticket.id } } as any);
  } catch (err: any) {
    Alert.alert('Request not sent', err?.message ?? 'Check your connection and try again.');
  }
}
