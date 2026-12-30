// Complète app.json selon l'environnement de build.
module.exports = ({ config }) => {
  const id = process.env.APP_ID;
  // Le trafic non chiffré ne sert qu'aux essais sur un réseau local.
  const cleartext = (process.env.EXPO_PUBLIC_SERVER_URL || 'ws://').startsWith('ws://');
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: id || config.ios.bundleIdentifier },
    android: { ...config.android, package: id || config.android.package },
    plugins: [...config.plugins, ['expo-build-properties', { android: { usesCleartextTraffic: cleartext } }]],
  };
};
