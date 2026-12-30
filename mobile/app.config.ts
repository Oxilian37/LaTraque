import type { ExpoConfig } from 'expo/config';

const id = process.env.APP_ID || 'fr.latraque.app';
const loc = 'La Traque utilise ta position pendant une partie pour arbitrer le jeu.';
const locAlways = 'La Traque suit ta position pendant une partie, même écran verrouillé, pour t’alerter et arbitrer le jeu.';

const config: ExpoConfig = {
  name: 'La Traque',
  slug: 'la-traque',
  scheme: 'latraque',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0B1020',
  ios: {
    bundleIdentifier: id,
    supportsTablet: false,
    infoPlist: {
      CFBundleDevelopmentRegion: 'fr',
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: ['location', 'audio'],
    },
  },
  android: {
    package: id,
    adaptiveIcon: { backgroundColor: '#0B1020', foregroundImage: './assets/android-icon-foreground.png', monochromeImage: './assets/android-icon-monochrome.png' },
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_LOCATION', 'RECORD_AUDIO', 'VIBRATE', 'WAKE_LOCK', 'POST_NOTIFICATIONS'],
    blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW'],
    predictiveBackGestureEnabled: false,
  },
  web: { favicon: './assets/favicon.png', lang: 'fr', name: 'La Traque', themeColor: '#0B1020', backgroundColor: '#0B1020' },
  plugins: [
    ['expo-location', {
      locationWhenInUsePermission: loc,
      locationAlwaysAndWhenInUsePermission: locAlways,
      locationAlwaysPermission: locAlways,
      locationFullAccuracyPermission: 'La position précise est nécessaire pour détecter les rencontres entre joueurs.',
      motionUsagePermission: false,
      isIosBackgroundLocationEnabled: true,
      isAndroidBackgroundLocationEnabled: true,
      isAndroidForegroundServiceEnabled: true,
    }],
    ['react-native-audio-api', {
      iosBackgroundMode: true,
      iosMicrophonePermission: 'Le micro sert au talkie. Aucun son n’est enregistré.',
      androidPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'android.permission.FOREGROUND_SERVICE_MICROPHONE'],
      androidForegroundService: true,
      androidFSTypes: ['mediaPlayback', 'microphone'],
    }],
    ['expo-notifications', { color: '#C8F560', enableRemoteNotifications: false, icon: './assets/notification-icon.png' }],
    // Le HTTP en clair ne sert qu'aux tests sur réseau local.
    ['expo-build-properties', { android: { usesCleartextTraffic: (process.env.EXPO_PUBLIC_SERVER_URL || 'ws://').startsWith('ws://') } }],
  ],
  extra: process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {},
};
export default config;
