import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'cd.matchly.civilization3d',
  appName: 'AI Civilization 3D',
  webDir: 'public',
  android: {
    // Le jeu est purement client côté ; le serveur est un simple CDN statique
    // pour l'APK. Le WebView charge les fichiers bundles dans l'APK.
    backgroundColor: '#0d1420',
    server: { androidScheme: 'https' },
    allowMixedContent: false,
  },
};

export default config;
