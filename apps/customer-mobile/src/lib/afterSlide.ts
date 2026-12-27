import { useEffect, useState } from 'react';
import { useNavigation } from 'expo-router';

/** False while the page is still sliding in, then true: for a map or a keyboard, which would make the slide stutter. */
export function useAfterSlide() {
  const navigation = useNavigation();
  const [done, setDone] = useState(false);
  useEffect(() => {
    const go = () => setDone(true);
    const off = navigation.addListener('transitionEnd' as never, go as never);
    // A page opened with no slide (from a notification, say) never sends the event.
    const t = setTimeout(go, 600);
    return () => { off(); clearTimeout(t); };
  }, [navigation]);
  return done;
}
