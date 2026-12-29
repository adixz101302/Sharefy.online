import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'online.sharefy.app',
  appName: 'Sharefy',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
}

export default config
