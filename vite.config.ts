import { colyseus } from 'colyseus/vite';
import { defineConfig } from 'vite';

const PORT = 3000;

export default defineConfig({
  plugins: [
    // tunnel would put the game on a public address with one key press.
    colyseus({ serverEntry: '/src/server/index.ts', port: PORT, serveClient: true, tunnel: false }),
  ],
  server: { port: PORT, strictPort: true },
});
