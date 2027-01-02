import { makeSounds } from './sound-set.ts';

// Makes the sounds beside the page, which would stand still for that long otherwise. It is told the rate, and answers once.

self.onmessage = ({ data: rate }: MessageEvent<number>) => self.postMessage(makeSounds(rate));
