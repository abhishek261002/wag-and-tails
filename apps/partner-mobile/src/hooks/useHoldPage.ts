import { useEffect } from 'react';
import { BackHandler } from 'react-native';
import { useNavigation } from 'expo-router';

/** While a booking or order is being placed: neither the phone's Back button nor a swipe may leave the page halfway. */
export function useHoldPage(busy: boolean) {
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !busy });
    if (!busy) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [busy, navigation]);
}
