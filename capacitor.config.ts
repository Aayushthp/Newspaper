import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aayushthp.dailyaegis',
  appName: 'The Daily Aegis',
  webDir: 'public',
  server: {
    url: "http://localhost:3000",
    cleartext: true
  }
};

export default config;
