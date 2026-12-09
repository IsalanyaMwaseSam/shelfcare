import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.shelfcare.pharmacy',
  appName: 'ShelfCare',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    // When building a mobile APK/IPA that talks to your hosted server,
    // set VITE_API_URL in client/.env.production before running `npm run mobile:sync`.
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#0F6E5D',
    },
  },
};

export default config;
