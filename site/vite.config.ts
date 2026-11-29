import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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
        target: 'https://beyindtime.firebaseapp.com',
        changeOrigin: true,
      },
      '/__/firebase': {
        target: 'https://beyindtime.firebaseapp.com',
        changeOrigin: true,
      },
    },
  },
});
