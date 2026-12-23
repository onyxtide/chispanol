import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.chispanol.app',
  appName: 'Chispañol',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: ['chispanol.com', 'media.chispanol.com', '*.firebaseapp.com', 'accounts.google.com'],
  },
  plugins: {
    StatusBar: {
      style: 'DEFAULT',
      overlaysWebView: false,
    },
  },
};

export default config;
