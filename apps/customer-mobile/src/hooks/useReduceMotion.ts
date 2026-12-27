import { AccessibilityInfo } from 'react-native';

let reduced = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduced = v; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { reduced = v; });

/** "Remove animations" is on in the phone's settings. Ask at the moment something is about to move. */
export const reduceMotion = () => reduced;
