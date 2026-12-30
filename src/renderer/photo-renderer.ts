// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Ray marches a PhotoScene in WebGL2: smooth-blended anatomy, fur, feathers,
// scales, skin, brushed metal and translucent gel with markings held on each
// body part, glassy eyes, soft sun and sky light and fuzzy outlines. No
// textures, libraries or external assets.

import { FIT } from "../domain/companion-paint";
import { EYE_SHAPE, IRIS_RADIUS, irisHeight, type EyeShape } from "../domain/cat-eyes";
import { GROUND_Y } from "../domain/companion-motion";
import { MAX_PRIMS, SHAPE, type PhotoPrimitive, type Vec3 } from "../domain/photo-kit";
import { PHOTO_PITCH, PHOTO_PIVOT, type PhotoScene } from "../domain/photo-scene";
import { furred } from "../domain/photo-strands";
import { StrandPass } from "./photo-strand-pass";

const TEXELS = 6;

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uPrims;
uniform int uCount;
uniform mat3 uInverse;
uniform vec3 uPivot;
uniform vec2 uOrigin;
uniform float uScale;
uniform float uHeight;
uniform float uFit;
uniform vec4 uBound;
uniform vec3 uHeadO;
uniform vec3 uHeadF;
uniform vec3 uHeadU;
uniform vec3 uHip;
uniform vec3 uTailBase;
uniform vec4 uEyeC[2];
uniform vec4 uEyeF[2];
uniform vec4 uEyeU[2];
uniform vec3 uColors[7];
uniform float uFuzz;
uniform float uEdge;
uniform float uShade;
uniform float uSoftEyes;
uniform vec4 uShape; // the soft eyes' half width, height over width, iris height, slant
uniform float uGel;

out vec4 outColor;

const int MAX_PRIMS = ${MAX_PRIMS};
const int FUR = 0;
const int FEATHER = 1;
const int SCALE = 2;
const int SKIN = 3;
const int KERATIN = 4;
const int METAL = 5;
const int GEL = 6;
const int GLOW = 7;
const int EYE = 8;
const int MATTE = 9;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

float dot2(vec3 v) { return dot(v, v); }

// Inigo Quilez's exact triangle distance (MIT).
float triangle(vec3 p, vec3 a, vec3 b, vec3 c) {
  vec3 ba = b - a;
  vec3 pa = p - a;
  vec3 cb = c - b;
  vec3 pb = p - b;
  vec3 ac = a - c;
  vec3 pc = p - c;
  vec3 nor = cross(ba, ac);
  float inside = sign(dot(cross(ba, nor), pa)) + sign(dot(cross(cb, nor), pb)) + sign(dot(cross(ac, nor), pc));
  float edge = min(min(
    dot2(ba * clamp(dot(ba, pa) / dot2(ba), 0.0, 1.0) - pa),
    dot2(cb * clamp(dot(cb, pb) / dot2(cb), 0.0, 1.0) - pb)),
    dot2(ac * clamp(dot(ac, pc) / dot2(ac), 0.0, 1.0) - pc));
  return sqrt(inside < 2.0 ? edge : dot(nor, pa) * dot(nor, pa) / dot2(nor));
}

// Inigo Quilez's exact round cone (MIT).
float roundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = dot(ba, ba);
  if (l2 < 1e-5) return length(p - a) - max(r1, r2);
  float rr = r1 - r2;
  float a2 = l2 - rr * rr;
  float il2 = 1.0 / l2;
  vec3 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  float x2 = dot2(pa * l2 - ba * y);
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

float primDistance(int i, vec3 p, vec4 m) {
  vec4 a = texelFetch(uPrims, ivec2(0, i), 0);
  vec4 b = texelFetch(uPrims, ivec2(1, i), 0);
  int shape = int(m.z / 10.0);
  float squash = m.z - 10.0 * float(shape);
  if (shape == ${SHAPE.box}) {
    // A rounded box rolled in the side view.
    vec3 q = p - a.xyz;
    float c = cos(b.w);
    float s = sin(b.w);
    q.xy = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
    vec3 d = abs(q) - b.xyz + a.w;
    return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0) - a.w;
  }
  if (shape == ${SHAPE.dome}) {
    // An ellipsoid cut off at its scalloped rim.
    vec3 q = p - a.xyz;
    vec3 r = vec3(a.w, b.w, a.w * 0.85);
    float k0 = length(q / r);
    float k1 = length(q / (r * r));
    float d = k0 * (k0 - 1.0) / max(k1, 1e-4);
    float scallop = 0.45 * abs(sin(atan(q.z, q.x) * 6.0));
    return max(d, p.y - b.y - scallop);
  }
  if (shape == ${SHAPE.sheet}) {
    // A thin rounded triangle from a to b to the third point.
    vec3 c = texelFetch(uPrims, ivec2(4, i), 0).xyz;
    return triangle(p, a.xyz, b.xyz, c) - a.w;
  }
  if (shape > 0) {
    // Thin toward the side, the head's forward or the vertical, but always
    // across the shape's own axis so its length is left alone.
    vec3 thin = shape == ${SHAPE.flatSide} ? vec3(0.0, 0.0, 1.0)
      : shape == ${SHAPE.flatHead} ? uHeadF : vec3(0.0, 1.0, 0.0);
    vec3 along = b.xyz - a.xyz;
    thin -= along * dot(thin, along) / max(dot(along, along), 1e-4);
    thin = normalize(thin + vec3(1e-5));
    vec3 rel = p - 0.5 * (a.xyz + b.xyz);
    float across = dot(rel, thin);
    p -= thin * across * (1.0 - 1.0 / squash);
    // Scale the estimate only as far as it points through the thin side.
    float share = across * across / max(dot(rel, rel), 1e-4);
    return roundCone(p, a.xyz, b.xyz, a.w, b.w) * mix(1.0, squash, smoothstep(0.0, 0.35, share));
  }
  return roundCone(p, a.xyz, b.xyz, a.w, b.w);
}

float smin(float a, float b, float k) {
  if (k <= 0.0) return min(a, b);
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

vec4 material(int i) { return texelFetch(uPrims, ivec2(2, i), 0); }
int surfaceOf(vec4 m) { return int(m.x + 0.5) / 16; }

// The primitives near the current ray; map() looks at no others.
int near[MAX_PRIMS];
int nearCount;
// How far along the ray the drawn surface lies, for the hair drawn over it.
float depthT;

float furOf(int i) { return texelFetch(uPrims, ivec2(4, i), 0).w; }

// Long locks leave the skin and sweep back and down.
vec3 combed(vec3 p, vec3 n) {
  vec3 sweep = normalize(n * 0.6 + vec3(-0.7, 0.55, 0.0));
  return p - sweep * dot(p, sweep) * 0.8;
}

void gather(vec3 ro, vec3 rd, float margin, bool skipGel) {
  nearCount = 0;
  for (int i = 0; i < MAX_PRIMS; i++) {
    if (i >= uCount) break;
    vec4 bound = texelFetch(uPrims, ivec2(3, i), 0);
    vec4 m = material(i);
    if (skipGel && surfaceOf(m) == GEL) continue;
    float reach = bound.w + m.y + margin;
    vec3 oc = bound.xyz - ro;
    vec3 off = oc - rd * max(dot(oc, rd), 0.0);
    if (dot(off, off) < reach * reach) near[nearCount++] = i;
  }
}

float map(vec3 p) {
  float result = 1e5;
  for (int k = 0; k < MAX_PRIMS; k++) {
    if (k >= nearCount) break;
    int i = near[k];
    vec4 bound = texelFetch(uPrims, ivec2(3, i), 0);
    vec4 m = material(i);
    if (length(p - bound.xyz) - bound.w > result + m.y) continue;
    result = smin(result, primDistance(i, p, m), m.y);
  }
  return result;
}

vec3 normalAt(vec3 p, float e) {
  const vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) +
    k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

// Distance between the two nearest cell points, for scales.
float cells(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float first = 8.0;
  float second = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash(vec3(n + g, 1.0)), hash(vec3(n + g, 7.0)));
      float d = length(g + o - f);
      if (d < first) { second = first; first = d; }
      else if (d < second) second = d;
    }
  }
  return second - first;
}

// Markings and grain for one primitive, held on its own body part.
vec3 paint(int i, vec3 p, vec3 n, vec3 up, vec3 v, float freq, out vec3 flow) {
  vec4 a = texelFetch(uPrims, ivec2(0, i), 0);
  vec4 b = texelFetch(uPrims, ivec2(1, i), 0);
  vec4 m = material(i);
  int code = int(m.x + 0.5);
  int surface = code / 16;
  int slot = code - surface * 16;
  int marks = int(m.w + 0.5);
  int shape = int(m.z / 10.0);

  vec3 axis = b.xyz - a.xyz;
  axis = shape >= ${SHAPE.box} || dot(axis, axis) < 1e-4 ? vec3(1.0, 0.0, 0.0) : normalize(axis);
  if (marks == 1) axis = vec3(1.0, 0.0, 0.0);
  if (marks == 4 || marks == 13) axis = uHeadF;
  flow = axis;
  vec3 side = abs(axis.z) > 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 e1 = normalize(cross(axis, side));
  vec3 e2 = cross(axis, e1);
  vec3 rel = p - a.xyz;

  vec3 color = uColors[slot];
  float warp = noise(p * 0.55);
  vec3 right = cross(uHeadU, uHeadF);
  vec3 h = p - uHeadO;
  float hf = dot(h, uHeadF);
  float hu = dot(h, uHeadU);
  float hr = abs(dot(h, right));

  if (marks == 1 && slot == 0) {
    float band = smoothstep(0.25, 0.95, sin((p.x - uHip.x) * 2.3 + warp * 4.2 + (p.y - uHip.y) * 0.5));
    float high = smoothstep(uHip.y + 1.8, uHip.y - 1.2, p.y);
    float dorsal = smoothstep(0.55, 0.95, dot(n, up)) * smoothstep(1.3, 0.2, abs(p.z));
    color = mix(color, uColors[2], max(band * high * 0.82, dorsal * 0.75));
    float under = smoothstep(0.1, 0.65, -dot(n, up)) + smoothstep(uHip.y + 0.8, uHip.y + 3.0, p.y);
    color = mix(color, uColors[1], clamp(under, 0.0, 1.0));
  } else if (marks == 2 && slot == 0) {
    float band = smoothstep(0.5, 0.95, sin(p.y * 2.8 + warp * 3.0));
    color = mix(color, uColors[2], band * 0.55);
    color = mix(color, uColors[1], smoothstep(23.2, 24.6, p.y + warp * 0.6));
  } else if (marks == 3 && slot == 0) {
    float along = length(p - uTailBase);
    float band = smoothstep(0.1, 0.85, sin(along * 2.35 + warp * 1.6));
    color = mix(color, uColors[2], max(band * 0.8, smoothstep(8.2, 9.4, along)));
  } else if (marks == 4 && slot == 0) {
    float crown = smoothstep(1.1, 2.0, hu) * smoothstep(0.45, 0.95, sin(hr * 4.1 + warp * 1.5 - hu * 0.4));
    float cheek = smoothstep(2.0, 2.7, hr) * smoothstep(0.6, 0.95, sin(hu * 3.9 + hf * 1.1 + warp)) * smoothstep(1.0, 0.2, hu);
    color = mix(color, uColors[2], clamp(max(crown * 0.8, cheek * 0.75), 0.0, 1.0) * (1.0 - uEdge));
    float muzzle = smoothstep(-0.2, -1.1, hu) * smoothstep(1.2, 2.3, hf);
    float mask = smoothstep(-0.4, -1.3, hu + hr * 0.4) * smoothstep(0.4, 1.6, hf);
    color = mix(color, uColors[1], clamp(muzzle + mask, 0.0, 1.0));
  } else if (marks == 5) {
    float under = smoothstep(0.05, 0.55, -dot(n, up) + (warp - 0.5) * 0.2);
    color = mix(color, uColors[1], under);
  } else if (marks == 6) {
    color = mix(color, uColors[4], smoothstep(22.4, 23.4, p.y + warp * 0.8));
  } else if (marks == 8) {
    // Mottled plumage: streaks down the pale front, broken bars elsewhere.
    float streak = smoothstep(0.56, 0.82, noise(vec3(p.x * 2.6, p.y * 0.75, p.z * 2.6)));
    float bar = smoothstep(0.45, 0.9, sin(p.y * 4.3 + warp * 7.0 + p.z * 1.3));
    float fleck = smoothstep(0.6, 0.85, noise(p * 2.4));
    color = mix(color, uColors[2], slot == 1 ? streak * 0.55 : max(bar * 0.28, fleck * 0.55));
  } else if (marks == 9) {
    float front = smoothstep(-0.12, 0.3, dot(n, vec3(1.0, 0.0, 0.0)) + (warp - 0.5) * 0.15);
    vec3 pale = mix(uColors[1], uColors[3], smoothstep(16.2, 13.6, p.y) * 0.75);
    color = mix(color, pale, front);
  } else if (marks == 10) {
    float under = smoothstep(0.15, 0.55, 0.7 * dot(n, vec3(1.0, 0.0, 0.0)) - 0.6 * dot(n, up));
    color = mix(color, uColors[1], under);
    float line = smoothstep(0.36, 0.5, abs(fract(p.y * 0.95 - p.x * 0.25) - 0.5));
    color *= 1.0 - 0.3 * under * line;
  } else if (marks == 11) {
    float seam = smoothstep(0.1, 0.0, abs(rel.y - b.y * 0.35)) + smoothstep(0.1, 0.0, abs(rel.x + b.x * 0.45));
    color *= 1.0 - 0.35 * clamp(seam, 0.0, 1.0);
    float rivet = smoothstep(0.32, 0.22, length(vec2(abs(rel.x) - b.x + 0.9, abs(rel.y) - b.y + 0.9)));
    color *= 1.0 - 0.3 * rivet;
  } else if (marks == 12) {
    color = mix(color, uColors[2], smoothstep(0.62, 0.9, noise(p * 4.5) * 0.6 + noise(p * 2.0) * 0.4) * 0.45);
  } else if (marks == 13) {
    float white = smoothstep(-0.35, -1.05, hu + hr * 0.05) * smoothstep(0.2, 1.3, hf)
      + smoothstep(1.4, 2.2, hr) * smoothstep(-0.3, -1.0, hu);
    color = mix(color, uColors[1], clamp(white, 0.0, 1.0));
    float tear = smoothstep(0.3, 0.05, abs(hr - 1.05 + hu * 0.55)) * smoothstep(0.2, -0.3, hu) * smoothstep(2.2, 3.2, hf);
    color = mix(color, uColors[4], tear * 0.7);
  } else if (marks == 14) {
    vec2 d = vec2(hr - 2.05, hu - 0.05);
    float ring = length(d);
    color = mix(color, uColors[2], smoothstep(1.95, 2.5, ring) * 0.85);
    color *= 0.88 + 0.2 * noise(vec3(atan(d.y, d.x) * 13.0, ring * 1.3, 0.0));
    color = mix(color, uColors[2], smoothstep(1.55, 1.2, ring) * smoothstep(1.05, 1.3, ring) * 0.35);
  } else if (marks == 15) {
    float glance = smoothstep(0.3, 0.9, 1.0 - abs(dot(n, v)) + noise(p * 1.7) * 0.3);
    color = mix(color, vec3(0.05, 0.42, 0.78), glance * 0.8);
    color *= 0.8 + 0.5 * noise(p * freq * 1.3);
  } else if (marks == 16) {
    vec3 q = p - a.xyz;
    float ang = atan(q.z, q.x);
    float rr = length(q.xz);
    float top = smoothstep(-b.w * 0.15, -b.w * 0.5, q.y);
    float organ = 0.0;
    for (int k = 0; k < 4; k++) {
      float t = 0.7854 + 1.5708 * float(k);
      vec2 c = vec2(cos(t), sin(t)) * a.w * 0.34;
      organ = max(organ, smoothstep(0.55, 0.15, abs(length(q.xz - c) - 1.15)));
    }
    color = mix(color, uColors[5], organ * top);
    float canal = smoothstep(0.12, 0.02, abs(sin(ang * 8.0))) * smoothstep(a.w * 0.35, a.w * 0.6, rr);
    color = mix(color, uColors[1], canal * 0.3);
  }

  if (surface == FUR) {
    vec3 grain = vec3(dot(rel, axis) * 0.28, dot(rel, e1), dot(rel, e2)) * freq;
    // Long hair covers most coats, so its grain stays quiet, a white one most.
    float quiet = furOf(i) > 0.0 ? 0.35 - 0.1 * uEdge : 1.0 - 0.75 * uEdge;
    color *= 1.0 + (0.78 + 0.34 * noise(grain) + 0.1 * noise(p * freq * 0.9) - 1.0) * quiet;
    if (furOf(i) > 0.4) {
      // The undercoat lies in locks on its own part.
      color *= 1.0 + (0.32 * noise(combed(rel, n) * 2.4) - 0.16) * (1.0 - 0.7 * uEdge);
    }
  } else if (surface == FEATHER) {
    // Overlapping feathers, jittered so no grid shows.
    float along = dot(rel, axis) * freq * 0.34;
    float around = atan(dot(rel, e2), dot(rel, e1)) * freq * 0.7;
    vec2 uv = vec2(along, around + 0.5 * floor(along)) +
      0.7 * vec2(noise(p * 2.7), noise(p * 2.7 + 5.0));
    vec2 cell = fract(uv) - 0.5;
    float edge = smoothstep(0.22, 0.55, length(cell * vec2(0.85, 1.15)));
    color *= 0.9 + 0.13 * (1.0 - edge) +
      0.2 * (noise(vec3(along * 1.7, around * 3.1, 2.0)) - 0.5);
  } else if (surface == SCALE) {
    vec2 uv = vec2(dot(rel, axis), atan(dot(rel, e2), dot(rel, e1)) * 2.4) * max(1.1, freq * 0.42);
    float edge = cells(uv);
    color *= 0.7 + 0.42 * smoothstep(0.02, 0.22, edge) + 0.08 * noise(p * 3.0);
  } else if (surface == SKIN) {
    color *= 0.93 + 0.14 * noise(p * 2.1);
  } else if (surface == METAL) {
    color *= 0.9 + 0.18 * noise(vec3(p.x * 0.5, p.y * freq * 2.6, p.z * freq * 2.6));
  }
  return color;
}

// Glassy eye: almond or round lids with a dark rim, iris, pupil and sky glint.
vec3 eyeColor(int e, vec3 p, vec3 n, vec3 v, vec3 light, out bool lid) {
  vec3 c = uEyeC[e].xyz;
  vec3 f = uEyeF[e].xyz;
  vec3 up = uEyeU[e].xyz;
  vec3 right = normalize(cross(up, f));
  vec3 q = normalize(p - c);
  float u = dot(q, right);
  float t = dot(q, up);
  float w = dot(q, f);
  float open = uEyeF[e].w;
  float pupil = uEyeU[e].w;
  float r = length(vec2(u, t));
  float top;
  float bottom;
  if (pupil < 0.0) {
    top = open * 1.55 - 0.77;
    bottom = -sqrt(max(0.0, 0.62 - u * u));
    top = min(top, sqrt(max(0.0, 0.62 - u * u)));
  } else {
    float outer = u * (e == 0 ? -1.0 : 1.0);
    top = 0.66 * open - 0.06 - 0.6 * u * u + 0.14 * outer;
    bottom = -0.56 * open - 0.02 + 0.46 * u * u + 0.14 * outer;
  }
  lid = w < 0.4 || t > top || t < bottom;
  if (lid) {
    // The dark rim of the lids, and the closed line of a blink.
    if (w > 0.4 && max(t - top, bottom - t) < 0.09 && abs(u) < 0.74) {
      lid = false;
      return vec3(0.09, 0.06, 0.05);
    }
    return vec3(0.0);
  }
  vec3 iris;
  if (pupil < 0.0) {
    iris = mix(uColors[6] * 1.08, uColors[6] * 0.55, smoothstep(0.42, 0.78, r));
    iris *= 0.85 + 0.3 * noise(vec3(atan(t, u) * 11.0, r * 2.0, 0.0));
    iris = mix(iris, vec3(0.015), smoothstep(0.04, -0.04, r + pupil * 0.74));
  } else {
    iris = mix(vec3(0.74, 0.76, 0.30), uColors[6], smoothstep(0.08, 0.46, r));
    iris = mix(iris, uColors[6] * 0.5, smoothstep(0.55, 0.8, r));
    iris *= 0.82 + 0.36 * noise(vec3(atan(t, u) * 11.0, r * 2.0, 0.0));
    float width = pupil * sqrt(max(0.0, 1.0 - (t * t) / 0.4));
    iris = mix(iris, vec3(0.02, 0.015, 0.02), smoothstep(0.035, -0.035, abs(u) - width * 0.66));
  }
  // The upper lid shades the top of the eye.
  iris *= 1.0 - 0.45 * smoothstep(0.28, 0.0, top - t);
  iris *= 0.7 + 0.4 * clamp(dot(n, light), 0.0, 1.0);
  iris = mix(vec3(0.09, 0.06, 0.05), iris, smoothstep(0.0, 0.07, min(top - t, t - bottom)));
  float glint = smoothstep(0.975, 0.993, dot(n, normalize(light + v)));
  float small = smoothstep(0.992, 0.998, dot(n, normalize(normalize(light + vec3(0.9, 0.7, 0.0)) + v)));
  return mix(iris, vec3(1.0), clamp(glint + small * 0.6, 0.0, 1.0));
}

// The upper and lower lid margins at x (-1 inner corner, +1 outer) in
// half-widths above the corner line, as the eye opens; as lids() in cat-eyes.
vec2 lids(float x, float open) {
  float arc = max(0.0, 1.0 - x * x);
  float height = 2.0 * uShape.y;
  float top = 0.54 * height * pow(arc, 0.75) * (1.0 - 0.15 * x);
  float bottom = -0.46 * height * pow(arc, 0.85) * (1.0 + 0.15 * x);
  float shut = -0.22 * arc;
  float relaxed = clamp(open, 0.0, 1.0);
  float wide = max(0.0, open - 1.0) * arc;
  float lift = 0.9 * relaxed * (1.0 - relaxed) * arc;
  return vec2(mix(shut, top, relaxed) + lift + 0.6 * wide, mix(shut, bottom, min(1.0, 1.35 * relaxed)) + lift - 0.3 * wide);
}

float toSegment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}

// The long-haired cat's muzzle: shade beside the nose bridge and round each
// whisker pad, and the rows of whisker roots, multiplied into shade.
void muzzleShade(vec3 p, float pixel, inout float shade) {
  vec3 h = p - uHeadO;
  float hf = dot(h, uHeadF);
  float hu = dot(h, uHeadU);
  if (hf < 2.2 || hu > 1.0 || hu < -2.6) return;
  vec2 m = vec2(abs(dot(h, cross(uHeadU, uHeadF))), hu);
  float side = (m.x - 0.9) / 0.27;
  float bridge = exp(-side * side) * smoothstep(-0.55, -0.15, hu) * (1.0 - smoothstep(0.45, 0.95, hu));
  vec2 pad = (m - vec2(0.62, -1.25)) / 1.05;
  float off = (length(pad) - 1.0) / 0.16;
  float crease = exp(-off * off) * smoothstep(-0.2, 0.6, max(pad.x, -pad.y));
  shade *= 1.0 - 0.14 * bridge - 0.2 * crease;
  const vec2 roots[6] = vec2[6](vec2(0.55, -0.98), vec2(0.86, -0.95), vec2(1.17, -1.01),
                                vec2(0.7, -1.24), vec2(1.02, -1.27), vec2(0.6, -1.52));
  float near = 9.0;
  for (int i = 0; i < 6; i++) near = min(near, distance(m, roots[i]));
  shade *= 1.0 - 0.17 * clamp(0.5 - (near - 0.045) / pixel, 0.0, 1.0) * (1.0 - smoothstep(0.05, 0.14, pixel));
}

// The long-haired cat's eyes, painted into the face so they sit in the head,
// shaped from photographs as the 3D cat's: an almond opening with the outer
// corner higher and a fine dark rim, the upper lid over the top of a muted iris
// with radial fibres, an upright oval pupil, one soft catchlight, and at the
// inner corner the tear duct and its line toward the nose. v is toward the
// viewer and pixel a pixel's size. Returns the eye's colour where the eye or
// its rim is; elsewhere lid is set, with how much the coat around it shades.
vec3 softEye(vec3 p, vec3 n, vec3 v, vec3 light, float pixel, out bool lid, out float socket) {
  lid = true;
  socket = 1.0;
  muzzleShade(p, pixel, socket);
  float small = max(0.0, uShade - 0.35);
  float halfWidth = uShape.x * (1.0 + 0.2 * small);
  float px = pixel / halfWidth * 0.75;
  vec2 slant = vec2(cos(uShape.w), sin(uShape.w));
  for (int e = 0; e < 2; e++) {
    vec3 f = uEyeF[e].xyz;
    vec3 up = uEyeU[e].xyz;
    vec3 right = normalize(cross(up, f)) * (e == 0 ? -1.0 : 1.0);
    vec3 d = p - uEyeC[e].xyz;
    // None for an eye turned well away, which would show as a stray sliver.
    if (uEyeC[e].w <= 0.0 || dot(d, f) < -1.4 || length(d) > 2.6 || (transpose(uInverse) * f).z < 0.45) continue;
    float open = uEyeF[e].w;
    // Across and up in half-widths, along the slanting corner line.
    vec2 flatAt = vec2(dot(d, right), dot(d, up)) / halfWidth;
    vec2 at = vec2(dot(flatAt, slant), flatAt.y * slant.x - flatAt.x * slant.y);
    float x = clamp(at.x, -1.0, 1.0);
    vec2 l = lids(x, open);
    vec2 rate = clamp((lids(min(x + 0.02, 1.0), open) - lids(max(x - 0.02, -1.0), open)) / 0.04, -1.5, 1.5);
    vec2 gap = vec2(at.y - l.x, l.y - at.y) / sqrt(1.0 + rate * rate);
    float s = max(gap.x, gap.y);
    float beyond = abs(at.x) - 1.0;
    if (beyond > 0.0) s = max(s, length(vec2(beyond, at.y - 0.5 * (l.x + l.y))));
    bool upper = at.y > 0.5 * (l.x + l.y);
    float rim = upper ? 0.075 : 0.045;
    // The tear duct and the line running down toward the nose.
    if (length((at - vec2(-1.01, -0.06)) / vec2(0.14, 0.085)) < 1.0) {
      lid = false;
      return vec3(0.63, 0.49, 0.52);
    }
    if (s > rim) {
      float tear = toSegment(at, vec2(-1.09, -0.12), vec2(-1.22, -0.3));
      socket *= 1.0 - 0.16 * clamp((0.035 - tear) / px + 0.5, 0.0, 1.0);
      // The lid's soft shade and, above it, the crease.
      socket *= 1.0 - 0.08 * (1.0 - smoothstep(rim, 0.75, s));
      if (upper) {
        socket *= 1.0 - 0.1 * (1.0 - smoothstep(0.02, 0.13, abs(s - 0.34))) * (1.0 - smoothstep(0.6, 1.05, abs(at.x)));
      }
      continue;
    }
    lid = false;
    vec3 ink = max((upper ? vec3(0.3, 0.27, 0.3) : vec3(0.5, 0.45, 0.48)) - 0.2 * small, vec3(0.04));
    if (s > 0.0) return ink;
    // Inside: the iris a little behind the cornea, upright in the head.
    vec3 gaze = vec3(dot(v, right), dot(v, up), dot(v, f));
    vec2 c = (at - vec2(0.0, uShape.z) - gaze.xy / max(gaze.z, 0.45) * 0.18) / ${IRIS_RADIUS.toFixed(3)};
    vec2 upright = vec2(c.x * slant.x - c.y * slant.y, c.x * slant.y + c.y * slant.x);
    float fine = 1.0 - smoothstep(0.08, 0.35, px);
    float r = length(c);
    float a = atan(c.y, c.x);
    vec3 tint = mix(uColors[6], vec3(dot(uColors[6], vec3(0.3, 0.6, 0.1))), 0.42);
    tint = mix(tint, vec3(1.0), 0.08);
    vec3 iris = mix(mix(tint, vec3(1.0), 0.35), tint, smoothstep(0.2, 0.68, r));
    iris = mix(iris, tint * 0.66, smoothstep(0.66, 0.96, r));
    iris *= 1.0 + 0.22 * (noise(vec3(cos(a), sin(a), r * 0.3) * 14.0) - 0.5) * fine * smoothstep(0.15, 0.4, r);
    iris = mix(iris, tint * vec3(0.3, 0.32, 0.4), smoothstep(0.86, 1.0, r) * (0.5 + 0.5 * fine));
    iris = mix(iris, vec3(0.16, 0.17, 0.23), clamp((r - 1.0) / px + 0.5, 0.0, 1.0));
    vec2 oval = vec2(uEyeU[e].w * 0.85, 0.7);
    iris = mix(iris, vec3(0.05, 0.06, 0.085), clamp(0.5 - (length(upright / oval) - 1.0) * oval.x / (1.6 * px), 0.0, 1.0) * (0.75 + 0.25 * fine));
    iris = mix(iris, tint * vec3(0.55, 0.62, 0.85), 0.7 * smoothstep(0.25, 0.7, px));
    iris *= (1.0 - 0.46 * smoothstep(0.45, 0.0, l.x - at.y)) * (1.0 - 0.12 * smoothstep(0.2, 0.0, at.y - l.y));
    iris *= 0.9 + 0.14 * clamp(dot(n, light), 0.0, 1.0);
    // A catchlight from the upper left of the screen.
    vec2 seen = (transpose(uInverse) * d).xy / halfWidth;
    iris = mix(iris, vec3(0.9, 0.94, 0.98), 0.75 * fine * clamp(0.5 - (length(seen - vec2(-0.3, -0.3)) - 0.09) / (2.5 * px), 0.0, 1.0));
    return mix(iris, ink, clamp(s / px + 0.5, 0.0, 1.0));
  }
  return vec3(0.0);
}

float softShadow(vec3 p, vec3 light) {
  float result = 1.0;
  float t = 0.25;
  for (int i = 0; i < 8; i++) {
    float h = map(p + light * t);
    result = min(result, 5.0 * h / t);
    t += clamp(h, 0.5, 2.0);
    if (result < 0.05 || t > 10.0) break;
  }
  return clamp(result, 0.0, 1.0);
}

float occlusion(vec3 p, vec3 n) {
  float sum = 0.0;
  float weight = 1.0;
  for (int i = 1; i <= 3; i++) {
    float h = 0.45 * float(i);
    sum += (h - map(p + n * h)) * weight;
    weight *= 0.6;
  }
  return clamp(1.0 - 0.42 * sum, 0.25, 1.0);
}

vec3 develop(vec3 color) {
  color = color / (1.0 + color * 0.3) * 1.08;
  return pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
}

// The colour of the surface point nearest p, with its normal n, lit. Returns
// the surface kind and, for gel, how opaque it is.
vec3 shade(vec3 p, vec3 n, vec3 rd, float pixel, bool edge, out int surface, out float opacity) {
  vec3 up = normalize(uInverse * vec3(0.0, -1.0, 0.0));
  vec3 light = normalize(uInverse * vec3(-0.5, -0.72, 0.5));
  vec3 v = -rd;
  opacity = 1.0;

  float ds[MAX_PRIMS];
  float nearest = 1e5;
  int best = 0;
  for (int k = 0; k < MAX_PRIMS; k++) {
    if (k >= nearCount) break;
    int i = near[k];
    vec4 bound = texelFetch(uPrims, ivec2(3, i), 0);
    float away = length(p - bound.xyz) - bound.w;
    ds[k] = away > nearest + 1.0 ? 1e5 : primDistance(i, p, material(i));
    if (ds[k] < nearest) { nearest = ds[k]; best = i; }
  }
  float freq = clamp(0.55 / pixel, 1.4, 7.0);
  vec4 bestM = material(best);
  surface = surfaceOf(bestM);
  if (surface == GEL) {
    opacity = mix(uGel, 1.0, pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 1.6));
  }

  float socket = 1.0;
  if (uSoftEyes > 0.5 && surface == FUR) {
    bool lid = false;
    vec3 eye = softEye(p, n, v, light, pixel, lid, socket);
    if (!lid) return eye;
  } else if (surface == EYE) {
    int e = length(p - uEyeC[0].xyz) < length(p - uEyeC[1].xyz) ? 0 : 1;
    bool lid = false;
    vec3 eye = eyeColor(e, p, n, v, light, lid);
    if (!lid) return eye;
  }

  vec3 base = vec3(0.0);
  vec3 flow = vec3(0.0);
  float total = 0.0;
  // Crisp details keep their own colour; soft surfaces share at the joints.
  bool crisp = surface == KERATIN || surface == MATTE || surface == GLOW;
  if (crisp) {
    base = paint(best, p, n, up, v, freq, flow);
    total = 1.0;
  }
  for (int k = 0; k < MAX_PRIMS; k++) {
    if (crisp || k >= nearCount) break;
    float gap = ds[k] - nearest;
    if (gap > 0.55) continue;
    int i = near[k];
    int other = surfaceOf(material(i));
    if (other == KERATIN || other == MATTE || other == GLOW) continue;
    float weight = exp(-gap * 9.0);
    if (other == EYE) {
      // An eyelid wears the coat around it.
      if (i != best) continue;
      base += mix(uColors[0], uColors[2], 0.45) * weight;
      total += weight;
      flow = vec3(1.0, 0.0, 0.0);
      continue;
    }
    vec3 along;
    base += paint(i, p, n, up, v, freq, along) * weight;
    flow += along * weight;
    total += weight;
  }
  base /= max(total, 1e-4);
  flow = normalize(flow + vec3(1e-4, 0.0, 0.0));

  float wrap = 0.34;
  float rimK = 0.5;
  float specK = 0.0;
  float specPow = 40.0;
  float tufted = 0.0;
  if (surface == FUR || surface == EYE) tufted = 0.55 - 0.4 * uEdge;
  if (surface == FEATHER) { tufted = 0.25; rimK = 0.35; specK = 0.08; specPow = 14.0; }
  if (surface == SCALE) { wrap = 0.2; rimK = 0.25; specK = 0.35; specPow = 26.0; }
  if (surface == SKIN) { wrap = 0.55; rimK = 0.3; specK = 0.28; specPow = 45.0; }
  if (surface == KERATIN) { wrap = 0.15; rimK = 0.2; specK = 0.55; specPow = 70.0; }
  if (surface == MATTE) { rimK = 0.1; }

  // Tufts tilt the normal so light catches individual clumps.
  vec3 tuft = vec3(noise(p * freq * 0.8), noise(p * freq * 0.8 + 7.1), noise(p * freq * 0.8 + 13.7)) - 0.5;
  vec3 bumped = normalize(n + tuft * tufted);

  vec3 albedo = pow(base, vec3(2.2)) * socket;
  float ao = edge ? 0.85 : occlusion(p, n);
  float shadow = 0.8;
  if (!edge && surface != GEL && surface != GLOW) {
    // The sun ray has its own neighbours; the colours above are settled.
    gather(p + n * 0.06, light, 1.4, true);
    shadow = softShadow(p + n * 0.06, light);
  }
  float diffuse = clamp((dot(bumped, light) + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 sun = mix(vec3(1.0, 0.92, 0.8) * 1.45, vec3(1.0, 0.995, 0.985) * 0.4, uEdge);
  float sky = clamp(0.5 + 0.5 * dot(n, up), 0.0, 1.0);
  vec3 ambient = mix(vec3(0.34, 0.27, 0.22), vec3(0.55, 0.66, 0.86), sky) * 0.7;
  // A white coat takes soft, cool-neutral light, so it stays clean and bright.
  ambient = mix(ambient, vec3(0.72, 0.732, 0.765) + 0.09 * sky, uEdge);
  vec3 halfway = normalize(light + v);
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.4);

  if (surface == GLOW) {
    return develop(albedo * 2.2 + vec3(0.7) * pow(facing, 5.0));
  }
  if (surface == METAL) {
    vec3 mirrored = reflect(-v, n);
    float height = dot(mirrored, up);
    vec3 env = mix(vec3(0.14, 0.11, 0.09), vec3(0.8, 0.88, 1.05), smoothstep(-0.35, 0.45, height));
    env += vec3(0.5) * smoothstep(0.09, 0.0, abs(height - 0.12));
    vec3 metal = albedo * (env * mix(0.6, 1.0, ao) + sun * diffuse * 0.3 * shadow);
    metal += vec3(1.0, 0.95, 0.88) * pow(max(dot(n, halfway), 0.0), 60.0) * 1.3 * shadow;
    return develop(metal);
  }
  // A white coat's cast shade and crevices stay soft, so it never looks dirty.
  vec3 color = albedo * (sun * diffuse * mix(0.35 + 0.25 * uEdge, 1.0, shadow) + ambient * mix(ao, 1.0, 0.3 * uEdge));
  color += albedo * vec3(1.0, 0.95, 0.88) * rim * rimK * ao * (1.0 - uEdge);
  // Where long hair makes the outline, the skin under it keeps a softer edge,
  // except drawn small, where the edge helps the cat read.
  float outline = uEdge * smoothstep(0.6 + 0.3 * uShade, 0.05, facing);
  if (surface == FUR) outline *= 1.0 - 0.6 * smoothstep(0.35, 0.7, furOf(best)) * clamp(1.0 - 2.5 * (uShade - 0.35), 0.0, 1.0);
  color *= mix(vec3(1.0), vec3(0.73, 0.745, 0.78) - 0.26 * uShade, outline);
  // Small, a white coat shades more underneath, so its shape reads.
  color *= 1.0 - uEdge * uShade * (0.08 + 0.3 * smoothstep(0.45, -0.6, dot(n, up)));
  if (surface == FUR && uEdge > 0.0) {
    // A white coat shows its hair as fine grain along the way it lies, and only
    // a faint, broad sheen where it faces the light.
    float longHair = smoothstep(0.35, 0.7, furOf(best));
    vec3 q = p - flow * dot(p, flow) * 0.75;
    // The head's grain stays fine; its short strands show the hair there.
    float calm = int(material(best).w + 0.5) == 4 ? 0.4 : 1.0;
    color *= 1.0 + uEdge * (noise(q * 7.0) - 0.5) * (0.06 + 0.1 * longHair) * calm;
    vec3 across = n - flow * dot(n, flow);
    vec3 toward = halfway - flow * dot(halfway, flow);
    float band = pow(max(0.0, dot(normalize(across + 1e-4), normalize(toward + 1e-4))), 8.0);
    color += vec3(0.05) * uEdge * band * mix(0.4, 1.0, longHair) * clamp(dot(n, light) * 1.4, 0.0, 1.0);
  }
  if (surface == FUR || surface == FEATHER) {
    // A soft sheen along the strands.
    float th = dot(flow, halfway);
    float sheen = pow(max(0.0, 1.0 - th * th), 18.0);
    color += vec3(0.04, 0.037, 0.033) * sheen * shadow * clamp(dot(n, light) + 0.3, 0.0, 1.0);
  }
  if (surface == SKIN) {
    color += albedo * vec3(0.9, 0.42, 0.32) * 0.22 * (1.0 - diffuse) * ao;
  }
  if (surface == GEL) {
    color = albedo * (0.6 + 0.5 * diffuse) + albedo * rim * 1.6 + albedo * 0.3 * pow(facing, 4.0);
    color += vec3(1.0) * pow(max(dot(n, halfway), 0.0), 80.0) * 0.6;
  }
  color += vec3(1.0, 0.95, 0.9) * pow(max(dot(n, halfway), 0.0), specPow) * specK * shadow;
  return develop(color);
}

// Marches the gathered shapes; returns whether it hit, where, and the closest miss.
bool march(vec3 ro, vec3 rd, float pixel, float t0, float end, out float t, out float closest, out float closestT) {
  t = t0;
  closest = 1e5;
  closestT = t0;
  for (int i = 0; i < 72; i++) {
    float d = map(ro + rd * t);
    if (d < max(0.012, pixel * 0.15)) return true;
    if (d < closest) { closest = d; closestT = t; }
    // Grazing rays advance at least a fraction of a pixel.
    t += max(d * 0.85, pixel * 0.25);
    if (t > end) break;
  }
  return false;
}

// Premultiplied colour of whatever the gathered shapes show along the ray.
vec4 look(vec3 ro, vec3 rd, float pixel, float t0, float end, out int surface) {
  float t;
  float closest;
  float closestT;
  float fuzz = max(uFuzz, pixel);
  surface = FUR;
  float opacity;
  if (march(ro, rd, pixel, t0, end, t, closest, closestT)) {
    depthT = t;
    vec3 q = ro + rd * t;
    vec3 color = shade(q, normalAt(q, max(0.03, pixel * 0.6)), rd, pixel, false, surface, opacity);
    return vec4(color * opacity, opacity);
  }
  if (closest > fuzz) return vec4(0.0);
  depthT = closestT;
  // Hair tips and antialiasing around the outline: strands stand off the skin,
  // so their noise is stretched along the surface normal.
  vec3 p = ro + rd * closestT;
  vec3 n = normalAt(p, max(0.03, pixel * 0.6));
  float alpha = clamp(1.0 - closest / pixel, 0.0, 1.0) * 0.7;
  if (uFuzz > 0.0) {
    float cover = 1.0 - closest / fuzz;
    vec3 strand = p - n * dot(p, n) * 0.72;
    float hairs = noise(strand * clamp(1.0 / pixel, 3.0, 11.0));
    alpha = max(alpha, smoothstep(0.0, 0.4, cover - hairs * 0.72));
  }
  if (alpha <= 0.01) return vec4(0.0);
  float away = max(closest, 0.0);
  vec3 color = shade(p, n, rd, pixel, true, surface, opacity);
  if (surface == GEL && uFuzz > 0.0) {
    // Vapour fades out softly instead of bristling.
    alpha = pow(1.0 - clamp(away / fuzz, 0.0, 1.0), 2.0) * 0.55;
  }
  alpha *= opacity;
  return vec4(color * alpha, alpha);
}

void main() {
  vec2 view = vec2(gl_FragCoord.x - uOrigin.x, uHeight - gl_FragCoord.y - uOrigin.y) / uScale;
  view = vec2(15.0, ${GROUND_Y}.0) + (view - vec2(15.0, ${GROUND_Y}.0)) / uFit;
  vec3 ro = uInverse * (vec3(view, 40.0) - uPivot) + uPivot;
  vec3 rd = uInverse * vec3(0.0, 0.0, -1.0);
  float pixel = 1.0 / (uScale * uFit);
  depthT = 80.0;
  gl_FragDepth = 1.0;

  vec3 oc = ro - uBound.xyz;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + uBound.w * uBound.w;
  if (h < 0.0) { outColor = vec4(0.0); return; }
  h = sqrt(h);
  float t0 = max(0.0, -b - h);
  float end = -b + h;

  float margin = max(uFuzz, pixel) + 1.4;
  gather(ro, rd, margin, false);
  if (nearCount == 0) { outColor = vec4(0.0); return; }
  int surface;
  vec4 color = look(ro, rd, pixel, t0, end, surface);
  // The ray starts 40 units out, facing the viewer.
  gl_FragDepth = clamp(depthT / 80.0, 0.0, 1.0);
  if (surface == GEL && color.a < 0.99) {
    // Look through the gel at anything solid behind it.
    gather(ro, rd, margin, true);
    if (nearCount > 0) {
      int behind;
      vec4 back = look(ro, rd, pixel, t0, end, behind);
      color += back * (1.0 - color.a);
    }
  }
  outColor = color;
}`;

type Uniform = WebGLUniformLocation | null;

const UNIFORMS = [
  "uPrims", "uCount", "uInverse", "uPivot", "uOrigin", "uScale", "uHeight",
  "uFit", "uBound", "uHeadO", "uHeadF", "uHeadU", "uHip", "uTailBase",
  "uEyeC", "uEyeF", "uEyeU", "uColors", "uFuzz", "uGel", "uEdge", "uShade", "uSoftEyes", "uShape",
] as const;

// View space back to model space: undo the camera tip, then the turn.
function inverseRotation(yaw: number): Float32Array {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const cp = Math.cos(PHOTO_PITCH);
  const sp = Math.sin(PHOTO_PITCH);
  // Forward is tip(turn(p)); this is its transpose, column by column.
  return new Float32Array([
    c, 0, -s,
    s * sp, cp, c * sp,
    s * cp, -sp, c * cp,
  ]);
}

function rgb(color: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
}

// A sphere around each primitive, for culling.
function boundOf(prim: PhotoPrimitive): [number, number, number, number] {
  if (prim.shape === SHAPE.sheet) {
    const corners = [prim.a, prim.b, prim.c!];
    const centre = [0, 1, 2].map(
      (axis) => corners.reduce((sum, p) => sum + p[axis]!, 0) / 3,
    ) as [number, number, number];
    const reach = Math.max(
      ...corners.map((p) => Math.hypot(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2])),
    );
    return [...centre, reach + prim.ra];
  }
  if (prim.shape === SHAPE.box) {
    return [...(prim.a as [number, number, number]), Math.hypot(...prim.b) + 0.1];
  }
  if (prim.shape === SHAPE.dome) {
    return [...(prim.a as [number, number, number]), Math.max(prim.ra, prim.rb) + 0.5];
  }
  const centre: Vec3 = [
    (prim.a[0] + prim.b[0]) / 2,
    (prim.a[1] + prim.b[1]) / 2,
    (prim.a[2] + prim.b[2]) / 2,
  ];
  const radius =
    Math.hypot(prim.a[0] - centre[0], prim.a[1] - centre[1], prim.a[2] - centre[2]) +
    Math.max(prim.ra, prim.rb);
  return [centre[0], centre[1], centre[2], radius];
}

// Six texels per primitive, and a sphere around the whole model.
export function primitiveData(prims: readonly PhotoPrimitive[]): {
  data: Float32Array;
  bound: [number, number, number, number];
} {
  const data = new Float32Array(prims.length * TEXELS * 4);
  const bounds = prims.map(boundOf);
  prims.forEach((prim, i) => {
    // Hair flows from the nose (2), one way (1) or along its own shape (0).
    const flow = prim.flow === "nose" ? [0, 0, 0, 2] : prim.flow !== undefined ? [...prim.flow, 1] : [0, 0, 0, 0];
    data.set(
      [
        ...prim.a, prim.ra,
        ...prim.b, prim.rb,
        prim.surface * 16 + prim.slot, prim.blend, prim.shape * 10 + prim.flat, prim.marks,
        ...bounds[i]!,
        ...(prim.c ?? prim.sway ?? [0, 0, 0]), prim.fur ?? 0,
        ...flow,
      ],
      i * TEXELS * 4,
    );
  });
  const mean = (axis: number): number =>
    bounds.reduce((sum, b) => sum + b[axis]!, 0) / Math.max(1, bounds.length);
  const middle = [mean(0), mean(1), mean(2)] as const;
  const reach = bounds.reduce(
    (most, b) =>
      Math.max(most, Math.hypot(b[0] - middle[0], b[1] - middle[1], b[2] - middle[2]) + b[3]),
    0,
  );
  return { data, bound: [...middle, reach + 1] };
}

// The Realistic cat's face width at eye level, in view units, and how far each
// eye faces outward.
const FACE_WIDTH = 7.7;
const OUTWARD = Math.atan(0.3);

// The painted eyes' shape for uShape: the corner line's length corrected for
// the eyes facing a little outward, its slant for the camera looking down on
// the curve of the face, which would add to it, and the opening's height as the
// turned sockets of the 3D cat show it.
function softShape(shape: EyeShape): [number, number, number, number] {
  const tilt = ((shape.tilt - 7) * Math.PI) / 180;
  const half = (shape.width * FACE_WIDTH) / (2 * Math.hypot(Math.cos(tilt) * Math.cos(OUTWARD), Math.sin(tilt)));
  const ratio = shape.ratio / Math.cos(OUTWARD);
  return [half, ratio, irisHeight({ ...shape, ratio }), tilt];
}
const SOFT_EYES = softShape(EYE_SHAPE);

export class PhotoRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms = new Map<string, Uniform>();
  private failed = false;
  private hair: StrandPass | null = null;

  constructor(document: Document) {
    this.canvas = document.createElement("canvas");
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.gl = null;
      this.program = null;
      this.hair = null;
    });
  }

  // Draws the scene into a canvas of width x height pixels, or null when
  // WebGL2 is unavailable.
  render(scene: PhotoScene, width: number, height: number): HTMLCanvasElement | null {
    const gl = this.context();
    if (gl === null || this.program === null) {
      return null;
    }
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const scale = Math.max(0.1, Math.min(width / 30, height / 28));
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    const prims = scene.prims.slice(0, MAX_PRIMS);
    const { data, bound } = primitiveData(prims);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEXELS, prims.length, 0, gl.RGBA, gl.FLOAT, data);

    const at = (name: (typeof UNIFORMS)[number]): Uniform => this.uniforms.get(name) ?? null;
    const vec = (name: (typeof UNIFORMS)[number], v: Vec3): void =>
      gl.uniform3f(at(name), v[0], v[1], v[2]);
    gl.uniform1i(at("uPrims"), 0);
    gl.uniform1i(at("uCount"), prims.length);
    const inverse = inverseRotation(scene.yaw);
    const origin = [(width - 30 * scale) / 2, (height - 28 * scale) / 2] as const;
    gl.uniformMatrix3fv(at("uInverse"), false, inverse);
    vec("uPivot", PHOTO_PIVOT);
    gl.uniform2f(at("uOrigin"), ...origin);
    gl.uniform1f(at("uScale"), scale);
    gl.uniform1f(at("uHeight"), height);
    gl.uniform1f(at("uFit"), FIT);
    gl.uniform4f(at("uBound"), ...bound);
    vec("uHeadO", scene.head.origin);
    vec("uHeadF", scene.head.forward);
    vec("uHeadU", scene.head.up);
    vec("uHip", scene.hip);
    vec("uTailBase", scene.tailBase);
    const eyes = [0, 1].map(
      (i) =>
        scene.eyes[i] ?? {
          centre: [0, -100, 0] as Vec3,
          radius: 0,
          forward: [1, 0, 0] as Vec3,
          up: [0, -1, 0] as Vec3,
          open: 0,
          pupil: 0,
        },
    );
    gl.uniform4fv(at("uEyeC"), eyes.flatMap((eye) => [...eye.centre, eye.radius]));
    gl.uniform4fv(at("uEyeF"), eyes.flatMap((eye) => [...eye.forward, eye.open]));
    gl.uniform4fv(at("uEyeU"), eyes.flatMap((eye) => [...eye.up, eye.pupil]));
    gl.uniform3fv(at("uColors"), scene.colors.flatMap(rgb));
    gl.uniform1f(at("uFuzz"), scene.fuzz);
    gl.uniform1f(at("uGel"), scene.gel);
    gl.uniform1f(at("uEdge"), scene.edge ?? 0);
    gl.uniform1f(at("uShade"), scene.shade ?? 0);
    gl.uniform1f(at("uSoftEyes"), scene.softEyes ? 1 : 0);
    gl.uniform4f(at("uShape"), ...SOFT_EYES);
    const hairy = prims.some(furred);
    if (hairy) {
      this.hair ??= new StrandPass(gl);
      this.hair.target(width, height);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (hairy) {
      this.hair!.draw(prims, this.texture!, {
        inverse,
        pivot: PHOTO_PIVOT,
        origin,
        scale,
        fit: FIT,
        head: scene.head,
        muzzle: scene.muzzle ?? [0, -100, 0],
        eyes: eyes.flatMap((eye) => [...eye.centre, eye.radius]),
        eyeFronts: eyes.flatMap((eye) => [...eye.forward, eye.open]),
        eyeUps: eyes.flatMap((eye) => [...eye.up, eye.pupil]),
        eyeShape: [SOFT_EYES[0], SOFT_EYES[3]],
        coat: rgb(scene.colors[0]),
        lift: scene.edge ? 0.8 - 0.2 * (scene.shade ?? 0) : 0,
        shade: scene.shade ?? 0,
      });
    }
    return this.canvas;
  }

  private context(): WebGL2RenderingContext | null {
    if (this.gl !== null || this.failed) {
      return this.gl;
    }
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      // Smooths the strands drawn over the marched body.
      antialias: true,
      powerPreference: "low-power",
    });
    if (gl === null) {
      this.failed = true;
      return null;
    }
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn(`Followmeow photo shader: ${gl.getShaderInfoLog(shader)}`);
        this.failed = true;
        return null;
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn(`Followmeow photo program: ${gl.getProgramInfoLog(program)}`);
      this.failed = true;
      return null;
    }
    this.program = program;
    this.uniforms = new Map(
      UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
    );
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) {
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    }
    this.gl = gl;
    return gl;
  }
}
