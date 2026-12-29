// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Small linear algebra for the preprocessing: polar decomposition and weighted
// rigid fitting (Horn's quaternion method).

export const mat3 = (m4) => [m4[0], m4[1], m4[2], m4[4], m4[5], m4[6], m4[8], m4[9], m4[10]];

export function inverse3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}
export const transpose3 = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
// Column-major 3x3 product a*b.
export function mul3(a, b) {
  const out = new Array(9).fill(0);
  for (let c = 0; c < 3; c += 1) for (let r = 0; r < 3; r += 1) for (let k = 0; k < 3; k += 1) out[c * 3 + r] += a[k * 3 + r] * b[c * 3 + k];
  return out;
}
export const vec3 = (m, v) => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

// M = R S with R a rotation and S symmetric.
export function polar(m) {
  let r = m.slice();
  for (let i = 0; i < 40; i += 1) {
    const t = transpose3(inverse3(r));
    r = r.map((v, k) => (v + t[k]) / 2);
  }
  const s = mul3(transpose3(r), m);
  return { r, s };
}

export function quatFromMat3(m) {
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = m;
  const t = m00 + m11 + m22;
  let q;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  const n = Math.hypot(...q);
  return q.map((v) => v / n);
}
export function mat3FromQuat([x, y, z, w]) {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
  ];
}

// Largest eigenvector of a symmetric 4x4 (cyclic Jacobi).
function topEigen(n) {
  const a = n.map((row) => row.slice());
  const v = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => Number(i === j)));
  for (let sweep = 0; sweep < 24; sweep += 1) {
    for (let p = 0; p < 3; p += 1) {
      for (let q = p + 1; q < 4; q += 1) {
        if (Math.abs(a[p][q]) < 1e-18) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 4; k += 1) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 4; k += 1) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i += 1) if (a[i][i] > a[best][best]) best = i;
  return [v[0][best], v[1][best], v[2][best], v[3][best]];
}

// Weighted rigid fit: rotation and translation taking points x onto y.
export function fitRigid(xs, ys, ws) {
  let total = 0;
  const cx = [0, 0, 0], cy = [0, 0, 0];
  for (let i = 0; i < ws.length; i += 1) {
    total += ws[i];
    for (let c = 0; c < 3; c += 1) {
      cx[c] += ws[i] * xs[i][c];
      cy[c] += ws[i] * ys[i][c];
    }
  }
  for (let c = 0; c < 3; c += 1) {
    cx[c] /= total;
    cy[c] /= total;
  }
  const h = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < ws.length; i += 1) {
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) h[r][c] += ws[i] * (xs[i][r] - cx[r]) * (ys[i][c] - cy[c]);
  }
  const [[sxx, sxy, sxz], [syx, syy, syz], [szx, szy, szz]] = h;
  const [w, x, y, z] = topEigen([
    [sxx + syy + szz, syz - szy, szx - sxz, sxy - syx],
    [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz],
    [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy],
    [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz],
  ]);
  const q = [x, y, z, w];
  const r = mat3FromQuat(q);
  const moved = vec3(r, cx);
  return { q, r, t: [cy[0] - moved[0], cy[1] - moved[1], cy[2] - moved[2]] };
}
