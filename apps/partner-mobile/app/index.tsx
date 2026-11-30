import { useEffect, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { View, ActivityIndicator } from 'react-native';
import { useAuthStore } from '../src/store/auth.store';
import { wagApi } from '../src/lib/api';
import { colors } from '@wag/design-tokens';
import { wasApproved, rememberApproval } from '../src/lib/approval';

export default function Index() {
  const { isAuthenticated, isLoading } = useAuthStore();
  const [status, setStatus] = useState<'checking' | 'approved' | 'pending'>('checking');
  const userId = useAuthStore((s) => s.userId);

  useEffect(() => {
    if (!isAuthenticated) return;
    // A returning partner whose application is still pending should land
    // back on the pending-approval screen, not the main tabs — status only
    // flips once staff approves them (see (auth)/pending-approval.tsx).
    let left = false;
    const check = () => wagApi.partner.getProfile()
      .then(async (p: any) => {
        const approved = p?.status === 'approved';
        await rememberApproval(userId, approved);
        return approved ? ('approved' as const) : ('pending' as const);
      });
    // Someone approved last time goes straight in (the app opens at once, also from a notification) and is checked
    // behind the scenes. Anyone else waits for the answer.
    wasApproved(userId).then((known) => {
      if (known) {
        setStatus('approved');
        check().then((now) => { if (now === 'pending') router.replace('/(auth)/pending-approval'); }).catch(() => {});
      } else {
        check()
          .then((now) => { if (!left) setStatus(now); })
          .catch(() => { if (!left) setStatus('approved'); }); // fail open rather than stranding a logged-in user
      }
    });
    return () => { left = true; };
  }, [isAuthenticated, userId]);

  if (isLoading || (isAuthenticated && status === 'checking')) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.canvas }}>
        <ActivityIndicator size="large" color={colors.brandBrown} />
      </View>
    );
  }

  if (!isAuthenticated) return <Redirect href="/(auth)/login" />;
  return status === 'pending'
    ? <Redirect href="/(auth)/pending-approval" />
    : <Redirect href="/(tabs)/jobs" />;
}
