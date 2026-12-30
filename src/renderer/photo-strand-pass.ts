// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Long hair for ray-marched scenes: the marcher draws the body off screen with
// its depth, then strands rooted on the furred shapes are drawn over a copy of
// it, each taking the colour of the coat under its root, so markings and chosen
// colours carry into the hair.

import { GROUND_Y } from "../domain/companion-motion";
import { MARKS, SHAPE, type PhotoPrimitive, type Vec3 } from "../domain/photo-kit";
import { furred, growPhotoStrands, PHOTO_STRAND_FLOATS, photoStrandsFor } from "../domain/photo-strands";

const COPY_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COPY_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform highp sampler2D uDepth;
out vec4 outColor;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  outColor = texelFetch(uScene, at, 0);
  gl_FragDepth = outColor.a > 0.0 ? texelFetch(uDepth, at, 0).r : 1.0;
}`;

const STRAND_VERTEX = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aRoot; // shape, side or cap, along, around
layout(location = 1) in vec3 aLean; // toward its lock
layout(location = 2) in vec2 aLook; // lock shade, reach
uniform highp sampler2D uPrims;
uniform sampler2D uScene;
uniform highp sampler2D uDepth;
uniform mat3 uInverse;
uniform vec3 uPivot;
uniform vec2 uOrigin;
uniform float uScale;
uniform float uFit;
uniform vec2 uSize;
uniform vec3 uHeadF;
uniform vec3 uHeadU;
uniform vec3 uHeadO;
uniform vec3 uMuzzle;
uniform vec4 uEyeC[2];
uniform vec4 uEyeF[2];
uniform vec4 uEyeU[2];
uniform vec2 uEyeShape; // the painted eyes' half width and corner-line slant
uniform vec3 uCoat;
uniform float uLift; // a white coat's strands never shade below this much of it
uniform float uGlow; // how much a white coat's tips catch the light
uniform float uWidth; // half a strand's width, in view units
uniform vec3 uTailTip; // the end of the plume
out vec3 vColor;
out float vAlong; // 0 at a strand's root, 1 at its tip

vec3 toView(vec3 p) {
  return transpose(uInverse) * (p - uPivot) + uPivot;
}

// Pixels from the top left, as the marcher places them.
vec2 toPixel(vec3 view) {
  vec2 v = vec2(15.0, ${GROUND_Y}.0) + (view.xy - vec2(15.0, ${GROUND_Y}.0)) * uFit;
  return v * uScale + uOrigin;
}

// Eases a distance from a window edge (view units) back inside, so long hair
// bends there instead of being cut off.
float inside(float v) {
  return v > 1.2 ? v : 0.2 + exp(v - 1.2);
}

vec2 inside(vec2 v) {
  return vec2(inside(v.x), inside(v.y));
}

void hide() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vColor = vec3(0.0);
  vAlong = 0.0;
}

float toSegment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}

// Over an eye and its rim, the nose leather or the mouth's lines.
bool onFeature(vec3 p) {
  for (int e = 0; e < 2; e++) {
    if (uEyeC[e].w <= 0.0) continue;
    vec3 f = uEyeF[e].xyz;
    vec3 up = uEyeU[e].xyz;
    vec3 right = normalize(cross(up, f)) * (e == 0 ? -1.0 : 1.0);
    vec3 d = p - uEyeC[e].xyz;
    if (dot(d, f) < -1.2) continue;
    vec2 flatAt = vec2(dot(d, right), dot(d, up));
    vec2 slant = vec2(cos(uEyeShape.y), sin(uEyeShape.y));
    vec2 at = vec2(dot(flatAt, slant), flatAt.y * slant.x - flatAt.x * slant.y);
    if (length(at / (uEyeShape.x * vec2(1.14, 0.88))) < 1.0) return true;
  }
  vec3 h = p - uHeadO;
  if (dot(h, uHeadF) < 3.0) return false;
  vec2 m = vec2(abs(dot(h, cross(uHeadU, uHeadF))), dot(h, uHeadU));
  if (length((m - vec2(0.0, -0.6)) / vec2(0.4, 0.3)) < 1.0) return true;
  return min(min(toSegment(m, vec2(0.0, -0.82), vec2(0.0, -1.18)), toSegment(m, vec2(0.0, -1.18), vec2(0.26, -1.38))),
             toSegment(m, vec2(0.26, -1.38), vec2(0.55, -1.3))) < 0.15;
}

void main() {
  int i = int(aRoot.x + 0.5);
  vec4 a = texelFetch(uPrims, ivec2(0, i), 0);
  vec4 b = texelFetch(uPrims, ivec2(1, i), 0);
  vec4 m = texelFetch(uPrims, ivec2(2, i), 0);
  vec4 fur = texelFetch(uPrims, ivec2(4, i), 0); // lag, length
  vec4 flow = texelFetch(uPrims, ivec2(5, i), 0); // direction, mode
  vec3 along = b.xyz - a.xyz;
  float span = length(along);
  vec3 axis = span > 1e-3 ? along / span : vec3(1.0, 0.0, 0.0);
  vec3 e1 = normalize(cross(abs(axis.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), axis));
  if (span <= 1e-3 && flow.w > 1.5) {
    // Balls of the head turn their hair with it.
    axis = uHeadF;
    e1 = uHeadU;
  }
  vec3 e2 = cross(axis, e1);
  vec3 radial = cos(aRoot.w) * e1 + sin(aRoot.w) * e2;
  // The ears' inner hairs carry their length, negated; they grow from the front.
  bool furnish = aLook.y < 0.0;
  if (furnish && dot(radial, uHeadF) < 0.0) radial -= 2.0 * dot(radial, uHeadF) * uHeadF;
  float t = aRoot.z;
  vec3 n;
  vec3 p;
  if (aRoot.y < 0.5) {
    n = normalize(radial + axis * (span > 1e-3 ? (a.w - b.w) / span : 0.0));
    p = mix(a.xyz, b.xyz, t) + n * mix(a.w, b.w, t);
  } else {
    bool far = aRoot.y > 1.5;
    n = normalize(radial * sqrt(1.0 - t * t) + axis * (far ? t : -t));
    p = far ? b.xyz + n * b.w : a.xyz + n * a.w;
  }
  int shape = int(m.z / 10.0);
  float squash = m.z - 10.0 * float(shape);
  if (shape > 0) {
    vec3 thin = shape == ${SHAPE.flatSide} ? vec3(0.0, 0.0, 1.0)
      : shape == ${SHAPE.flatHead} ? uHeadF : vec3(0.0, 1.0, 0.0);
    thin -= along * dot(thin, along) / max(dot(along, along), 1e-4);
    thin = normalize(thin + vec3(1e-5));
    p -= thin * dot(p - 0.5 * (a.xyz + b.xyz), thin) * (1.0 - squash);
    n = normalize(n + thin * dot(n, thin) * (1.0 / squash - 1.0));
  }
  // None over the eyes, the nose or the mouth.
  bool face = distance(p, uHeadO) < 6.0;
  if (face && onFeature(p)) { hide(); return; }
  vec3 comb = flow.w < 0.5 ? axis : flow.w < 1.5 ? normalize(flow.xyz) : normalize(p - uMuzzle);
  comb -= n * dot(comb, n);
  comb /= max(length(comb), 1e-4);
  vec3 lean = aLean.x * axis + aLean.y * e1 + aLean.z * e2;
  // Brushed out: rooted on the skin, standing off it and sweeping along the
  // flow toward its lock; long hair falls, most underneath, and the outer part
  // lags.
  float u = float(min(gl_VertexID, 4) / 2) * 0.5;
  int marks = int(m.w + 0.5);
  float shaggy = smoothstep(0.35, 0.95, fur.w);
  float under = smoothstep(-0.2, 0.7, n.y);
  // Long locks hang under the chest and belly; legs keep a little feathering.
  float fringe = under * smoothstep(0.3, 0.55, fur.w) * (marks == 2 && fur.w < 0.9 ? 0.25 : marks == 3 ? 0.3 : 1.0);
  vec3 droop = vec3(0.0, (0.1 + 0.45 * under) * shaggy * (marks == 3 ? 0.3 : 1.0) + 0.65 * fringe, 0.0);
  // The lag slides along the coat rather than lifting tips off it.
  vec3 swing = fur.xyz - n * max(0.0, dot(fur.xyz, n)) * 0.85;
  swing /= max(1.0, length(swing) / (marks == 3 ? 0.8 : 0.55));
  float lift0 = mix(0.15, marks == 3 ? 0.55 : 0.42, shaggy);
  vec3 bend = lean * (marks == 3 ? 0.5 : 1.0) + swing + droop;
  vec3 direction = normalize(n * lift0 * (1.0 - 0.5 * u) + comb + bend * u);
  vec3 toTip = normalize(n * lift0 * 0.5 + comb + bend);
  float reach = (mix(1.6, 1.7, shaggy) + 1.2 * fringe) * aLook.y * (marks == 3 ? 0.72 : 0.9);
  // Toward the plume's end the side hair shortens, and a soft cap rounds it off.
  if (marks == 3 && aRoot.y < 0.5) reach *= 1.0 - 0.25 * smoothstep(0.3, 1.0, t) * step(distance(b.xyz, uTailTip), 0.01);
  if (marks == 3 && aRoot.y > 1.5) {
    direction = normalize(axis + n * 0.75 + swing * u);
    toTip = normalize(axis + n * 0.75 + swing);
    reach *= 0.9;
  }
  // Short round the muzzle, lengthening over the face into the ruff.
  float len = fur.w * reach * mix(0.3, 1.0, smoothstep(1.0, 4.6, distance(p, uMuzzle)));
  if (furnish) {
    direction = normalize(axis + n * 0.45 + lean * 0.8 + swing * u);
    toTip = normalize(axis + n * 0.45 + lean * 0.8 + swing);
    len = -aLook.y;
  }
  // Shorter where it would lie across an eye, the nose or the mouth.
  if (face) {
    bool clear = false;
    for (int k = 0; k < 5; k++) {
      clear = !onFeature(p + toTip * len) && !onFeature(p + toTip * (0.5 * len));
      if (clear) break;
      len *= 0.6;
    }
    if (!clear) { hide(); return; }
  }
  // Blending the shapes raises the drawn surface above some of them: move the
  // root along the view ray onto what was drawn, so it grows from the skin.
  vec3 root = toView(p);
  vec2 rootPixel = toPixel(root);
  ivec2 at = ivec2(clamp(vec2(rootPixel.x, uSize.y - rootPixel.y), vec2(0.0), uSize - 1.0));
  bool snapped = false;
  if ((transpose(uInverse) * n).z > -0.1) {
    float depth = texelFetch(uDepth, at, 0).r;
    float raised = 40.0 - depth * 80.0 - root.z;
    if (depth < 1.0 && raised > -0.05 && raised < 1.0) {
      root.z += raised + 0.02;
      snapped = true;
    }
  }
  vec3 view = root + (toView(p + direction) - toView(p)) * (u * len);
  vec2 ahead = (toView(p + direction) - toView(p)).xy;
  vec2 across = vec2(-ahead.y, ahead.x) / max(length(ahead), 1e-4);
  float side = gl_VertexID == 4 ? 0.0 : float(gl_VertexID & 1) * 2.0 - 1.0;
  // Short hair, on the face and in the ears, is finer.
  float fine = furnish ? 0.5 : mix(0.7, 1.0, smoothstep(0.3, 0.9, len));
  view.xy += across * side * uWidth * fine * (1.0 - 0.65 * u * u);
  vec2 px = toPixel(view);
  vec2 extent = uSize / uScale;
  px = (extent - inside(extent - inside(px / uScale))) * uScale;
  gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, (40.0 - view.z) / 40.0 - 1.0, 1.0);
  vAlong = u;
  if (furnish) {
    vColor = min(mix(uCoat, vec3(1.0, 0.95, 0.95), 0.3) * (0.84 + 0.2 * aLook.x) * (0.9 + 0.12 * u), vec3(1.0));
    return;
  }
  // The coat's colour at the root, or just inside it, or the plain coat. A
  // white coat takes it from a little inside, so hair at the outline does not
  // pick up its shaded rim.
  if (!snapped || uLift > 0.0) {
    vec2 under = toPixel(toView(p - n * (uLift > 0.0 ? 0.6 : 0.3)));
    at = ivec2(clamp(vec2(under.x, uSize.y - under.y), vec2(0.0), uSize - 1.0));
  }
  vec4 coat = texelFetch(uScene, at, 0);
  vec3 base = coat.a > 0.5 ? coat.rgb / coat.a : uCoat;
  // Never the colour of an eye or the nose lying in front of the root; the plain
  // coat instead, shaded a little like the head around it.
  vec2 sampled = vec2(at.x, uSize.y - float(at.y));
  float unit = uScale * uFit;
  vec3 plain = uLift > 0.0 ? uCoat * vec3(0.93, 0.932, 0.94) : uCoat;
  for (int k = 0; k < 2; k++) {
    if (uEyeC[k].w > 0.0 && distance(sampled, toPixel(toView(uEyeC[k].xyz))) < uEyeC[k].w * unit * 1.1) base = uCoat;
  }
  if (distance(sampled, toPixel(toView(uMuzzle))) < 0.55 * unit) base = plain;
  base = max(base, uCoat * uLift);
  // A white coat's tips catch the light.
  if (uLift > 0.0) base = mix(base, uCoat * 0.97, uGlow * u);
  // Deeper at the root, lighter toward the tip; locks and the grooves between
  // them keep their own tone.
  float k = clamp(fur.w * 1.1, 0.55, 1.0);
  float longHair = smoothstep(0.35, 0.7, fur.w);
  vec3 color = base * mix(1.0, mix(0.92, 1.08, u), longHair) * (1.0 + (aLook.x - 0.52) * (0.08 + 0.18 * longHair) * k);
  // The face's short hair shades along its length, so its direction shows.
  if (marks == 4) color *= mix(mix(0.82, 1.05, u) * (1.0 + (aLook.x - 0.52) * 0.22), 1.0, longHair);
  // Only a faint, broad sheen, shifted lock by lock, on the long hair.
  vec3 N = transpose(uInverse) * n;
  vec3 T = normalize(transpose(uInverse) * direction + N * (aLook.x - 0.62) * 0.9);
  vec3 L = normalize(vec3(-0.5, -0.72, 0.5));
  vec3 lag = transpose(uInverse) * fur.xyz;
  vec3 H = normalize(L + vec3(lag.xy * 0.6, 1.0));
  vec3 lie = N - T * dot(N, T);
  lie /= max(length(lie), 1e-4);
  vec3 toward = H - T * dot(H, T);
  toward /= max(length(toward), 1e-4);
  float shine = 0.05 * pow(max(0.0, dot(lie, toward)), 8.0) * longHair * clamp((dot(N, L) * 0.5 + 0.5) * 1.6 - 0.3, 0.0, 1.0);
  vColor = min(color + mix(base, vec3(1.0), 0.6) * shine, vec3(1.0));
  vAlong = u;
}`;

const STRAND_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlong;
uniform float uSoft; // 1 drawing the strands' fading outer halves
out vec4 outColor;
void main() {
  float alpha = uSoft > 0.5 ? 1.0 - 0.95 * smoothstep(0.5, 1.0, vAlong) : 1.0;
  outColor = vec4(vColor * alpha, alpha);
}`;

export type StrandView = Readonly<{
  inverse: Float32Array;
  pivot: Vec3;
  origin: readonly [number, number];
  scale: number;
  fit: number;
  head: Readonly<{ origin: Vec3; forward: Vec3; up: Vec3 }>;
  muzzle: Vec3;
  // Centre and radius of each eye; forward and openness; up and pupil.
  eyes: readonly number[];
  eyeFronts: readonly number[];
  eyeUps: readonly number[];
  // The painted eyes' half width and corner-line slant.
  eyeShape: readonly [number, number];
  coat: readonly [number, number, number];
  lift: number;
  // How much more it is shaded when small.
  shade: number;
}>;

type Program = Readonly<{ program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }>;

export class StrandPass {
  private readonly copy: Program;
  private readonly strands: Program;
  private readonly framebuffer: WebGLFramebuffer;
  private readonly color: WebGLTexture;
  private readonly depth: WebGLTexture;
  private size: readonly [number, number] = [0, 0];
  private grown: { key: string; array: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number } | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.copy = build(gl, COPY_VERTEX, COPY_FRAGMENT);
    this.strands = build(gl, STRAND_VERTEX, STRAND_FRAGMENT);
    this.framebuffer = gl.createFramebuffer()!;
    this.color = gl.createTexture()!;
    this.depth = gl.createTexture()!;
  }

  // Binds the off-screen target the body is marched into.
  target(width: number, height: number): void {
    const gl = this.gl;
    if (this.size[0] !== width || this.size[1] !== height) {
      this.size = [width, height];
      gl.activeTexture(gl.TEXTURE1);
      for (const [texture, internal, format, type, attachment] of [
        [this.color, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.COLOR_ATTACHMENT0],
        [this.depth, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.DEPTH_ATTACHMENT],
      ] as const) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, texture, 0);
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    // Depth is written only with the test on.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  // Copies the marched picture to the canvas and grows the hair over it; prims
  // is the marcher's primitive texture.
  draw(prims: readonly PhotoPrimitive[], texture: WebGLTexture, view: StrandView): void {
    const gl = this.gl;
    const [width, height] = this.size;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.color);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.useProgram(this.copy.program);
    gl.uniform1i(this.copy.at("uScene"), 1);
    gl.uniform1i(this.copy.at("uDepth"), 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const grown = this.grow(prims);
    const at = this.strands.at;
    gl.useProgram(this.strands.program);
    gl.depthFunc(gl.LEQUAL);
    gl.uniform1i(at("uPrims"), 0);
    gl.uniform1i(at("uScene"), 1);
    gl.uniform1i(at("uDepth"), 2);
    gl.uniformMatrix3fv(at("uInverse"), false, view.inverse);
    gl.uniform3f(at("uPivot"), ...view.pivot);
    gl.uniform2f(at("uOrigin"), ...view.origin);
    gl.uniform1f(at("uScale"), view.scale);
    gl.uniform1f(at("uFit"), view.fit);
    gl.uniform2f(at("uSize"), width, height);
    gl.uniform3f(at("uHeadF"), ...view.head.forward);
    gl.uniform3f(at("uHeadU"), ...view.head.up);
    gl.uniform3f(at("uHeadO"), ...view.head.origin);
    gl.uniform3f(at("uMuzzle"), ...view.muzzle);
    gl.uniform4fv(at("uEyeC[0]"), [...view.eyes]);
    gl.uniform4fv(at("uEyeF[0]"), [...view.eyeFronts]);
    gl.uniform4fv(at("uEyeU[0]"), [...view.eyeUps]);
    gl.uniform2f(at("uEyeShape"), ...view.eyeShape);
    gl.uniform3f(at("uCoat"), ...view.coat);
    gl.uniform1f(at("uLift"), view.lift);
    // Less when drawn small, so the outline still reads.
    gl.uniform1f(at("uGlow"), 0.5 * Math.max(0, 1 - 2 * Math.max(0, view.shade - 0.35)));
    const end = prims.filter((prim) => prim.marks === MARKS.tabbyTail).at(-1)?.b ?? [0, -100, 0];
    gl.uniform3f(at("uTailTip"), end[0]!, end[1]!, end[2]!);
    // A couple of pixels wide at the root, wider when small to stay solid.
    gl.uniform1f(at("uWidth"), (0.9 + 0.35 * view.shade) / (view.scale * view.fit));
    gl.bindVertexArray(grown.array);
    const hairs = Math.min(grown.count, photoStrandsFor(width * height));
    // The root halves opaque, then the outer halves fading out softly over them.
    gl.uniform1f(at("uSoft"), 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, hairs);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(at("uSoft"), 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 2, 3, hairs);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
  }

  // Strands are regrown only when the set of furred shapes changes.
  private grow(prims: readonly PhotoPrimitive[]) {
    const gl = this.gl;
    const key = prims.map((prim) => (furred(prim) ? prim.fur : 0)).join(",");
    if (this.grown?.key === key) return this.grown;
    const data = growPhotoStrands(prims);
    const array = this.grown?.array ?? gl.createVertexArray()!;
    const buffer = this.grown?.buffer ?? gl.createBuffer()!;
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = PHOTO_STRAND_FLOATS * 4;
    for (const [location, size, offset] of [[0, 4, 0], [1, 3, 4], [2, 2, 7]] as const) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    }
    gl.bindVertexArray(null);
    this.grown = { key, array, buffer, count: data.length / PHOTO_STRAND_FLOATS };
    return this.grown;
  }
}

function build(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`photo strand shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`photo strand program: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    at: (name) => {
      if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(program, name));
      return uniforms.get(name)!;
    },
  };
}
