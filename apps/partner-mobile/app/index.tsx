import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/store/auth.store';
import { openingPage } from '../src/lib/startup';

export default function Index() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return <Redirect href={isAuthenticated ? openingPage() : '/(auth)/login'} />;
}
