// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// What the long-haired Cats' strand growers share: a fixed-seed random source,
// so the coat is always the same, and a shuffle, so a small render can draw
// just the first strands and still cover the whole body evenly.

// mulberry32
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reorders records of stride elements in place, the same way in every array.
export function shuffleRecords(
  random: () => number,
  count: number,
  arrays: readonly (readonly [data: Float32Array | Uint8Array, stride: number])[],
): void {
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    for (const [data, stride] of arrays) {
      const held = data.slice(i * stride, (i + 1) * stride);
      data.copyWithin(i * stride, j * stride, (j + 1) * stride);
      data.set(held, j * stride);
    }
  }
}
