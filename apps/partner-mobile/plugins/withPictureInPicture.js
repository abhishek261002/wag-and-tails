// Lets the main activity shrink into a picture-in-picture window (used by the navigation screen), and keeps the
// app from restarting when the window changes size.
const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

module.exports = function withPictureInPicture(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity.$['android:supportsPictureInPicture'] = 'true';
    activity.$['android:resizeableActivity'] = 'true';
    const needed = ['keyboard', 'keyboardHidden', 'orientation', 'screenSize', 'smallestScreenSize', 'screenLayout', 'uiMode'];
    const have = (activity.$['android:configChanges'] || '').split('|').filter(Boolean);
    activity.$['android:configChanges'] = Array.from(new Set([...have, ...needed])).join('|');
    return cfg;
  });
};
