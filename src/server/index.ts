import page from '../client/index.html';
import { initPhysics, parseRecording, runReplay } from '../core/index.ts';

await initPhysics();

/** Replays a shot recorded in the browser with the same core and returns the hash Bun gets. */
async function verify(request: Request): Promise<Response> {
  try {
    const recording = parseRecording(await request.json());
    return Response.json({ ...runReplay(recording), runtime: `Bun ${Bun.version}` });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'bad request';
    return Response.json({ error: message }, { status: 400 });
  }
}

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: 8 * 1024 * 1024,
  development: process.env.NODE_ENV !== 'production',
  routes: {
    '/': page,
    '/api/verify': { POST: verify },
  },
});

console.log(`pilkarzyk is running at ${server.url}`);
