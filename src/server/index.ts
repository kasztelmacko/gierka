import page from '../client/index.html';

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  development: process.env.NODE_ENV !== 'production',
  routes: {
    '/': page,
  },
});

console.log(`pilkarzyk is running at ${server.url}`);
