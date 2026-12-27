import { Redirect } from 'expo-router';
import { useAuthStore } from '../src/store/auth.store';

/** The opening screen covers the app until it is known who is signed in, so there is nothing to show here. */
export default function Index() {
  const { isAuthenticated, isLoading } = useAuthStore();
  if (isLoading) return null;
  return <Redirect href={isAuthenticated ? '/(tabs)/home' : '/(auth)/login'} />;
}
