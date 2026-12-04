import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/mellow-manager/',
  plugins: [react()],
  build: { outDir: 'dist' },
});
