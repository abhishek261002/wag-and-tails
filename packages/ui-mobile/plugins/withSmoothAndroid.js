// Two things Android can only do from its own resource files, written at the end of `expo prebuild`:
//
// 1. The opening screen. The phone draws it before any of our JavaScript runs, so the loading bar has to be part of
//    the system splash itself. Android 12+ plays an animated drawable there; older versions show a still one.
//    The picture comes from assets/opening.json, which OpeningScreen draws too, so the hand-over cannot be seen.
//    Everything stays inside the circle Android 12+ cuts the icon to (192 of the 288dp canvas).
// 2. The page slide. react-native-screens' "ios_from_right" runs 200 ms at an even pace; files with the same names in
//    the app replace the library's, so pages leave quickly and settle softly instead.
//
// It works on the finished files (withFinalizedMod), so its place in the plugins list does not matter.
const fs = require('fs');
const path = require('path');
const { withFinalizedMod, XML } = require('expo/config-plugins');
/** The app's own assets/opening.json, read when the build runs. */
let opening;

const NAME = 'splash_intro';
const THEME = 'Theme.App.SplashScreen';
const HEAD = '<?xml version="1.0" encoding="utf-8"?>\n';
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';

// The bar arrives most of the way at once, then keeps creeping, so a slow start never looks stuck.
const ARRIVE_MS = 700;
const CREEP_MS = 5000;
const arriveAt = () => opening.holdAt - 0.06;

/** The bar is a round-ended line, so its drawn length is the trimmed part plus both ends. */
const trim = (filled) => Number(((opening.bar.w * filled - opening.bar.h) / (opening.bar.w - opening.bar.h)).toFixed(4));

function vector(barColor, filled, root = NS) {
  const { size, logo, name, tag, est, estOpacity, bar } = opening;
  const line = `M${bar.x + bar.h / 2},${bar.y + bar.h / 2}h${bar.w - bar.h}`;
  const stroke = `android:pathData="${line}" android:strokeWidth="${bar.h}" android:strokeLineCap="round"`;
  return `<vector ${root} android:width="${size}dp" android:height="${size}dp" android:viewportWidth="${size}" android:viewportHeight="${size}">
  <path android:fillColor="#FFFFFFFF" android:fillType="evenOdd" android:pathData="${logo}" />
  <path android:fillColor="#FFFFFFFF" android:pathData="${name}" />${tag ? `
  <path android:fillColor="${barColor}" android:pathData="${tag}" />` : ''}
  <path android:fillColor="#FFFFFFFF" android:fillAlpha="${estOpacity}" android:pathData="${est}" />
  <path android:strokeColor="#2EFFFFFF" ${stroke} />
  <path android:name="bar" android:strokeColor="${barColor}" android:trimPathEnd="${trim(filled)}" ${stroke} />
</vector>`;
}

function animated(barColor) {
  const step = (from, to, ms, curve) => `        <objectAnimator android:propertyName="trimPathEnd" android:valueType="floatType" android:valueFrom="${from}" android:valueTo="${to}" android:duration="${ms}">
          <aapt:attr name="android:interpolator"><pathInterpolator android:pathData="${curve}" /></aapt:attr>
        </objectAnimator>`;
  return `<animated-vector ${NS} xmlns:aapt="http://schemas.android.com/aapt">
  <aapt:attr name="android:drawable">
${vector(barColor, opening.bar.h / opening.bar.w, '')}
  </aapt:attr>
  <target android:name="bar">
    <aapt:attr name="android:animation">
      <set android:ordering="sequentially">
${step(0, trim(arriveAt()), ARRIVE_MS, 'M0,0C0.2,0.6 0.3,1 1,1')}
${step(trim(arriveAt()), trim(opening.holdAt), CREEP_MS, 'M0,0C0.3,0.4 0.6,1 1,1')}
      </set>
    </aapt:attr>
  </target>
</animated-vector>`;
}

const PAGE_MS = 320;
const slide = (from, to) => `<translate ${NS} android:duration="${PAGE_MS}" android:interpolator="@interpolator/wag_page" android:fromXDelta="${from}" android:toXDelta="${to}" />`;

function files(barColor) {
  return {
    [`drawable/${NAME}.xml`]: vector(barColor, opening.stillAt),
    [`drawable-v31/${NAME}.xml`]: animated(barColor),
    'interpolator/wag_page.xml': `<pathInterpolator ${NS} android:pathData="M0,0C0.22,0.7 0.24,1 1,1" />`,
    'anim/rns_ios_from_right_foreground_open.xml': slide('100%', '0%'),
    'anim/rns_ios_from_right_background_open.xml': slide('0%', '-30%'),
    'anim/rns_ios_from_right_background_close.xml': slide('-30%', '0%'),
    'anim/rns_ios_from_right_foreground_close.xml': slide('0%', '100%'),
  };
}

module.exports = function withSmoothAndroid(config, { barColor = '#F07B2C' } = {}) {
  return withFinalizedMod(config, ['android', async (cfg) => {
    opening = JSON.parse(fs.readFileSync(path.join(cfg.modRequest.projectRoot, 'assets/opening.json'), 'utf8'));
    const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
    for (const [name, xml] of Object.entries(files(barColor))) {
      const file = path.join(res, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${HEAD}${xml}\n`);
    }

    const stylesFile = path.join(res, 'values/styles.xml');
    const styles = await XML.readXMLAsync({ path: stylesFile });
    const theme = (styles.resources.style ?? []).find((s) => s.$.name === THEME);
    // Better to stop the build than to ship an opening screen without the bar.
    if (!theme) throw new Error(`withSmoothAndroid: style ${THEME} not found; expo-splash-screen must be in plugins`);
    const set = (name, value) => {
      theme.item = [...(theme.item ?? []).filter((i) => i.$.name !== name), { $: { name }, _: value }];
    };
    set('windowSplashScreenAnimatedIcon', `@drawable/${NAME}`);
    set('windowSplashScreenAnimationDuration', String(ARRIVE_MS + CREEP_MS));
    await XML.writeXMLAsync({ path: stylesFile, xml: styles });
    return cfg;
  }]);
};
