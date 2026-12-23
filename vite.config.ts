import { defineConfig } from 'vite';
import paquete from './package.json' with { type: 'json' };

/** Cambia en cada publicación: el juego la compara con version.json para saber si está anticuado. */
const compilacion = (process.env.GITHUB_SHA ?? 'local').slice(0, 7);

export default defineConfig({
  // Rutas relativas: el juego funciona en cualquier carpeta del servidor.
  base: './',
  define: {
    __VERSION__: JSON.stringify(paquete.version),
    __COMPILACION__: JSON.stringify(compilacion),
  },
  plugins: [{
    name: 'version-publicada',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ compilacion }) });
    },
  }],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
