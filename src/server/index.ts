import page from '../client/index.html';

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  // Without hot reloading every page load is built from the files on disk. With it, the server
  // missed changes now and then and served a mix of old and new files.
  development: process.env.NODE_ENV !== 'production' && { hmr: false },
  routes: {
    '/': page,
  },
});

console.log(`The game is running at ${server.url}`);
