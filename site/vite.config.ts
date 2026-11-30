import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const firebaseAuthDomain = (
  process.env.FIREBASE_AUTH_DOMAIN ||
  process.env.VITE_FIREBASE_AUTH_DOMAIN ||
  'beyondtime.firebaseapp.com'
).trim();

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 8085,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/ws-chat': {
        target: 'http://localhost:8080',
        ws: true,
        changeOrigin: true,
      },
      '/__/auth': {
        target: `https://${firebaseAuthDomain}`,
        changeOrigin: true,
      },
      '/__/firebase': {
        target: `https://${firebaseAuthDomain}`,
        changeOrigin: true,
      },
    },
  },
});
