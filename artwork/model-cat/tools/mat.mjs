// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Column-major 4x4 helpers used by the preprocessing scripts.
import { multiply, apply, identity } from "./glb.mjs";

export function invert(m) {
  const a = [];
  for (let r = 0; r < 4; r += 1) a.push([m[r], m[4 + r], m[8 + r], m[12 + r], r === 0, r === 1, r === 2, r === 3].map(Number));
  for (let c = 0; c < 4; c += 1) {
    let pivot = c;
    for (let r = c + 1; r < 4; r += 1) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    [a[c], a[pivot]] = [a[pivot], a[c]];
    const d = a[c][c];
    for (let k = 0; k < 8; k += 1) a[c][k] /= d;
    for (let r = 0; r < 4; r += 1) {
      if (r === c) continue;
      const f = a[r][c];
      for (let k = 0; k < 8; k += 1) a[r][k] -= f * a[c][k];
    }
  }
  const out = identity();
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 4; c += 1) out[c * 4 + r] = a[r][4 + c];
  return out;
}
export const chain = (...ms) => ms.reduce((acc, m) => multiply(acc, m));
export { multiply, apply, identity };
