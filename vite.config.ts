import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { rollupOptions: { input: ['index.html', 'app.html', 'evidence.html'] } } });
