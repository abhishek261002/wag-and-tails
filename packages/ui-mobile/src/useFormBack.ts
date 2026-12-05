import { useEffect, useRef } from 'react';
import { Alert, BackHandler } from 'react-native';

/**
 * The phone's Back button for a multi-step form: go back one step, and when it is the first step with something already
 * typed, ask before leaving (everything typed would be lost). Returns `back`, the same behaviour for the screen's own
 * arrow, so both do the same thing.
 *
 *   step      0 is the first step
 *   goStep    go to the previous step
 *   dirty     something has been typed or chosen
 *   leave     leave the form (navigate away)
 */
export function useFormBack({ step, goStep, dirty, leave }: { step: number; goStep: () => void; dirty: boolean; leave: () => void }) {
  const latest = useRef({ step, goStep, dirty, leave });
  latest.current = { step, goStep, dirty, leave };

  const back = () => {
    const s = latest.current;
    if (s.step > 0) { s.goStep(); return; }
    if (!s.dirty) { s.leave(); return; }
    Alert.alert('Leave this form?', 'What you have typed will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => latest.current.leave() },
    ]);
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return back;
}
