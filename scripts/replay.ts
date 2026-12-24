import { initPhysics, parseRecording, runReplay } from '../src/core/index.ts';

await initPhysics();

const path = process.argv[2];
if (!path) {
  console.error('usage: bun run replay <file.json>');
  process.exit(2);
}

const recording = parseRecording(await Bun.file(path).json());
const result = runReplay(recording);
console.log(`runtime        Bun ${Bun.version}`);
console.log(`ticks          ${result.ticks}`);
console.log(`recorded hash  ${recording.finalHash}`);
console.log(`replayed hash  ${result.finalHash}`);
console.log(result.matches ? 'MATCH' : 'MISMATCH');
process.exit(result.matches ? 0 : 1);
