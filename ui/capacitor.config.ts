import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The phone app: the same pages as the website, kept inside the app, with the API of the server in .env.app.
 * The id is also in config/gadget.php of the server, and can never change once the app is in a store.
 */
const config: CapacitorConfig = {
  appId: 'net.geckox.gadget',
  appName: 'মোবাইল শপ ম্যানেজার',
  webDir: 'dist-app',
  backgroundColor: '#F2F4F7',
  plugins: {
    // The app hides it when it knows what to show.
    SplashScreen: { launchAutoHide: false, backgroundColor: '#15171C' },
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover', style: 'DARK' },
  },
}
export default config
