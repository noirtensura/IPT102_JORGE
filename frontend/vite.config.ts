import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwind()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  esbuild: { jsx: 'automatic' },
  build: {
    lib: { entry: 'src/main.tsx', formats: ['es'], fileName: () => 'scanner.js', cssFileName: 'scanner' },
    outDir: '../assets/recognition',
    emptyOutDir: false,
    minify: 'esbuild',
  },
});
