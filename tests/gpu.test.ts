import { expect, test } from 'bun:test';
import { drawsOnProcessor } from '../src/client/ui/gpu.ts';

test('programs that draw without a graphics card are recognised', () => {
  for (const name of [
    'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
    'Apple Software Renderer',
  ]) {
    expect(drawsOnProcessor(name)).toBe(true);
  }
});

test('graphics cards are not mistaken for them', () => {
  for (const name of [
    'ANGLE (AMD, AMD Radeon (TM) Graphics (0x000015E7) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0), or similar',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
    'Mozilla',
  ]) {
    expect(drawsOnProcessor(name)).toBe(false);
  }
});
