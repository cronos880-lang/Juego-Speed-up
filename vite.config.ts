import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas: el juego funciona en cualquier carpeta del servidor.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
