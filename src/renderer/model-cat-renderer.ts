// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Draws the 3D cat with WebGL2: skinned on the GPU, its long white coat as
// fine strands rooted all over the skin, grouped into locks and combed the way
// the hair lies, their tips following the coat's motion; eyes and nose as discs
// facing the viewer.

import type { ModelCatAsset, ModelMesh } from "../domain/model-cat-asset";
import type { ModelCatJob } from "../domain/paint-model-cat";
import { GROUND_Y } from "../domain/companion-motion";
import { growStrands, STRAND_FLOATS, strandsFor, type Strands } from "../domain/model-cat-strands";
import { MODEL_CAT_SCALE } from "../domain/paint-model-cat";

// How far the plush undercoat stands off the skin, per unit of fur length.
const PUFF = 0.42;

const VERTEX = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in uvec4 aJoints;
layout(location = 4) in vec4 aWeights;
layout(location = 5) in vec3 aMorph;
layout(location = 6) in float aLick;
layout(location = 7) in float aFur; // length, or tip bend, over uFurMax
layout(location = 8) in vec3 aFlow; // which way the hair lies
layout(location = 9) in vec4 aLean; // a strand's lean into its lock, and reach
layout(location = 10) in float aShade; // its lock's shade
uniform highp sampler2D uBones;
uniform float uPositionScale;
uniform float uMorphScale;
uniform float uSit;
uniform float uLick;
uniform float uFurMax;
uniform float uTip; // 1 for the ear tufts, which bend whole
uniform float uStrand; // 1 drawing strands: a ribbon of 5 points each
uniform float uSprite; // 1 drawing the eyes and nose as discs
uniform float uWidth; // half a strand's width, in model units
uniform float uShade; // the white coat's shading, more when drawn small
uniform vec3 uTrail[8]; // the coat's lag, newest first
uniform vec3 uTail; // the plume's extra trailing
uniform mat3 uView;
uniform vec3 uFrame; // view units per model unit, ground line, depth scale
uniform float uPuff; // how far the plush coat stands off the skin, by fur length
out vec2 vUv;
out vec3 vNormal;
out vec3 vTangent; // which way the hair lies, seen
out vec3 vRest;
out vec3 vRestNormal;
out vec3 vFlow;
out float vFur;
out float vAlong; // 0 at a strand's root, 1 at its tip
out float vShade;
out float vRipple; // the coat's lag, moving the highlights with it

// How far the tips swing for one hair length of lag.
const float SWING = 1.0;

// Eases a distance from a window edge back inside, so long hair bends there
// instead of being cut off.
float inside(float v) {
  return v > 1.2 ? v : 0.2 + exp(v - 1.2);
}

vec4 project(vec3 view) {
  float sx = 15.0 + view.x * uFrame.x;
  float sy = uFrame.y - view.y * uFrame.x;
  sx = 30.0 - inside(30.0 - inside(sx));
  sy = 28.0 - inside(28.0 - inside(sy));
  return vec4(sx / 30.0 * 2.0 - 1.0, 1.0 - sy / 28.0 * 2.0, -view.z * uFrame.z, 1.0);
}

void main() {
  float morph = uSit * (1.0 - aLick * (1.0 - uLick));
  vec3 base = aPosition * uPositionScale + aMorph * uMorphScale * morph;
  vec4 rest = vec4(base, 1.0);
  vec4 r0 = vec4(0.0);
  vec4 r1 = vec4(0.0);
  vec4 r2 = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    float w = aWeights[k];
    if (w <= 0.0) continue;
    int joint = int(aJoints[k]);
    r0 += w * texelFetch(uBones, ivec2(0, joint), 0);
    r1 += w * texelFetch(uBones, ivec2(1, joint), 0);
    r2 += w * texelFetch(uBones, ivec2(2, joint), 0);
  }
  vec3 posed = vec3(dot(r0, rest), dot(r1, rest), dot(r2, rest));
  mat3 turn = transpose(mat3(r0.xyz, r1.xyz, r2.xyz));
  vec3 normal = normalize(turn * aNormal);
  vNormal = uView * normal;
  vTangent = uView * (turn * aFlow);
  vRest = aPosition * uPositionScale;
  vRestNormal = aNormal;
  vFlow = aFlow;
  vUv = aUv;
  vFur = aFur;
  vShade = aShade;
  vAlong = 0.0;
  vRipple = 0.0;
  if (uSprite > 0.5) {
    // The disc's corners as a triangle strip; seen side on, it narrows.
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
    vec3 centre = uView * posed;
    // The eyes and nose a little larger when the cat is small.
    centre.xy += corner * aUv.x * (1.0 + 0.9 * max(0.0, uShade - 0.35)) * vec2(mix(0.6, 1.0, clamp(vNormal.z, 0.0, 1.0)), 1.0);
    centre.z += 0.016;
    vUv = corner;
    vFur = aUv.y;
    vShade = vNormal.z;
    gl_Position = vNormal.z < -0.2 ? vec4(2.0, 2.0, 2.0, 1.0) : project(centre);
    return;
  }
  // The coat follows the body late, the further back the later.
  float x = aPosition.x * uPositionScale;
  float back = clamp((0.3 - x) / 0.78, 0.0, 1.0) * 7.0;
  int i = int(back);
  float tail = smoothstep(-0.17, -0.27, x);
  float tip = smoothstep(-0.4, -0.49, x);
  vec3 sway = mix(uTrail[i], uTrail[min(i + 1, 7)], fract(back)) + uTail * tail;
  vRipple = clamp(sway.x + 0.5 * sway.y, -0.6, 0.6);
  if (uTip > 0.5) posed += sway * aFur * uFurMax;
  // A plush undercoat fills the coat out smoothly, most in the plume, easing
  // off at its tip.
  posed += normal * (aFur * uFurMax * uPuff * (1.0 + 0.45 * tail) * (1.0 - 0.4 * tip));
  if (uStrand > 0.5) {
    // Groomed: rooted on the coat, lying close along the flow and leaning
    // gently into its lock. Where the coat is long, the locks are long and
    // fall, most under the belly and chest, and the plume runs on past its
    // tip. Only the outer part sways, keeping its length.
    float u = float(min(gl_VertexID, 4) / 2) * 0.5;
    float hair = aFur * uFurMax;
    float shaggy = smoothstep(0.011, 0.028, hair);
    float under = smoothstep(0.15, -0.75, normal.y);
    float ruff = smoothstep(0.05, 0.14, x) * (1.0 - smoothstep(0.27, 0.3, x));
    float fringe = mix(1.3 + 0.45 * under + 0.3 * ruff, 1.0, tail);
    // Short and close over the toes; the plume ends in a long soft brush.
    float paw = mix(0.3, 1.0, smoothstep(0.03, 0.09, aPosition.y));
    float reach = aLean.w * mix(paw, fringe, shaggy) * mix(1.0, 1.15 + 0.3 * aShade, tip);
    vec3 flow = turn * aFlow;
    flow -= normal * dot(flow, normal);
    // Where the flow runs into the skin, as at the tail's end, stand out along it.
    float keep = smoothstep(0.1, 0.6, length(flow));
    flow *= keep / max(length(flow), 1e-4);
    // The swing slides along the coat rather than lifting tips off it, so the
    // fur stays smooth as it follows through.
    vec3 swing = sway * SWING;
    swing -= normal * max(0.0, dot(swing, normal)) * 0.85;
    swing /= max(1.0, length(swing) / mix(0.55, 0.8, tail));
    vec3 fall = vec3(0.0, -(0.2 + 0.8 * under) * shaggy * (1.0 - 0.7 * tail), 0.0);
    // Toward the plume's end the strands draw together.
    vec3 gather = -normal * 0.2 * tip * keep;
    float lift = mix(1.0, mix(0.05, 0.16, shaggy), keep);
    reach *= mix(1.0, 0.2, tip * (1.0 - keep));
    vec3 direction = normalize(normal * lift + flow + (turn * aLean.xyz * keep + swing + fall + gather) * u);
    posed += normal * 0.0012 + direction * (u * hair * reach);
    // Widened across the screen, tapering softly to the tip.
    vec3 view = uView * posed;
    vTangent = uView * direction;
    vec2 along = vTangent.xy;
    vec2 across = vec2(-along.y, along.x) / max(length(along), 1e-4);
    float side = gl_VertexID == 4 ? 0.0 : float(gl_VertexID & 1) * 2.0 - 1.0;
    view.xy += across * side * uWidth * (1.0 - 0.65 * u * u);
    vAlong = u;
    gl_Position = project(view);
    return;
  }
  gl_Position = project(uView * posed);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vNormal;
in vec3 vTangent;
in vec3 vRest;
in vec3 vRestNormal;
in vec3 vFlow;
in float vFur;
in float vAlong;
in float vShade;
in float vRipple;
uniform sampler2D uTexture;
uniform vec3 uColor;
uniform float uStreaks; // combed streaks per model unit across the hair
uniform float uShade; // the white coat's shading, more when drawn small
uniform int uKind; // 0 skin, 2 plain colour, 6 strand, 7 eyes and nose
out vec4 outColor;

// Upper left, toward the viewer.
const vec3 KEY = vec3(-0.371, 0.743, 0.557);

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

// A groomed white coat: bright, with soft cool-neutral shade, a little darker
// turning away so it stands off light backgrounds, and silky highlight bands
// that run along the hair where it faces the light, over a softer second one.
vec3 silk(vec3 base, vec3 n, vec3 t, float streak, float rim) {
  float wrap = dot(n, KEY) * 0.5 + 0.5;
  vec3 light = mix(vec3(0.775, 0.8, 0.858) - 0.14 * uShade, vec3(0.862, 0.87, 0.892), smoothstep(0.1, 0.9, wrap));
  float edge = 1.0 - clamp(n.z, 0.0, 1.0);
  light *= 1.0 - rim * edge * edge;
  vec3 h = normalize(KEY + vec3(vRipple * 0.6, vRipple * 0.4, 1.0));
  vec3 across = n - t * dot(n, t);
  across /= max(length(across), 1e-4);
  vec3 toward = h - t * dot(h, t);
  toward /= max(length(toward), 1e-4);
  float facing = max(0.0, dot(across, toward));
  float second = max(0.0, dot(across, normalize(toward - vec3(0.0, 1.1, 0.0))));
  // Broken into fine streaks where the hair is long, so it shines like silk
  // rather than plastic; short hair stays smooth.
  float grain = mix(1.0, 0.15 + 1.7 * streak, smoothstep(0.12, 0.36, vFur));
  float band = pow(facing, 26.0) * grain;
  float soft = pow(second, 18.0) * grain;
  // Short, flat hair on the legs, face and paws shines less.
  float gloss = mix(0.45, 1.0, smoothstep(0.12, 0.36, vFur));
  return base * light + vec3(0.975, 0.985, 1.0) * (0.26 * band + 0.08 * soft) * gloss * clamp(wrap * 1.6 - 0.3, 0.0, 1.0);
}

// An almond amber eye with pointed corners: a heavy dark upper lid casting a
// soft shade, a thin lower lid, a slit pupil and a catchlight. Small, the lids
// are darker and thicker so the eye still reads.
vec4 eye(vec2 p) {
  float small = max(0.0, uShade - 0.35);
  float opening = (0.66 + 0.2 * small) * max(0.0, 1.0 - p.x * p.x);
  float lid = (p.y > 0.0 ? 0.17 : 0.09) + 0.3 * small;
  vec3 colour = mix(vec3(0.95, 0.76, 0.26), vec3(0.6, 0.43, 0.12), smoothstep(0.25, 0.8, length(p)));
  colour *= 1.0 - 0.35 * smoothstep(0.05, 0.55, p.y);
  colour = mix(colour, vec3(0.08, 0.06, 0.04), 1.0 - smoothstep(0.85, 1.15, length(p / vec2(0.17 + 0.4 * small, 0.56))));
  colour = mix(colour, vec3(1.0), 1.0 - smoothstep(0.08, 0.2, length(p - vec2(-0.24, 0.16))));
  float edge = abs(p.y) - opening;
  colour = mix(colour, max(vec3(0.3, 0.21, 0.18) - 0.6 * small, vec3(0.05)), smoothstep(-0.05, 0.05, edge));
  return vec4(colour, 1.0 - smoothstep(lid - 0.05, lid + 0.05, edge));
}

// A small pink nose with a philtrum and the curve of the mouth below it; the
// mouth fades out side on.
vec4 nose(vec2 p, float facing) {
  float shape = max(abs(p.x) - (0.05 + 0.62 * (p.y - 0.02)), p.y - 0.52);
  float pink = 1.0 - smoothstep(-0.06, 0.1, shape);
  float philtrum = (1.0 - smoothstep(0.04, 0.12, abs(p.x))) * step(-0.34, p.y) * step(p.y, 0.05);
  float x = abs(p.x);
  float curve = -0.34 - 1.1 * x * max(0.0, 0.5 - x) * 1.6;
  float mouth = (1.0 - smoothstep(0.05, 0.13, abs(p.y - curve))) * step(x, 0.52);
  float line = max(philtrum, mouth) * smoothstep(0.35, 0.75, facing);
  vec3 colour = mix(vec3(0.72, 0.38, 0.42), vec3(0.93, 0.62, 0.64), smoothstep(0.0, 0.5, p.y));
  colour *= 1.0 - 0.6 * max(0.0, uShade - 0.35);
  colour = mix(vec3(0.42, 0.28, 0.27), colour, step(line * (1.0 - pink), 0.001));
  return vec4(colour, max(pink, line * 0.85));
}

void main() {
  if (uKind == 7) {
    vec4 face = vFur < 0.5 ? eye(vUv) : nose(vUv, vShade);
    if (face.a < 0.01) discard;
    outColor = vec4(face.rgb * face.a, face.a);
    return;
  }
  vec3 n = normalize(vNormal);
  if (uKind != 6 && !gl_FrontFacing) n = -n;
  vec3 t = vTangent - n * dot(vTangent, n) * 0.8;
  t = dot(t, t) > 1e-8 ? normalize(t) : vec3(0.0, -1.0, 0.0);
  vec4 texel = uKind == 2 ? vec4(uColor, 1.0) : texture(uTexture, vUv);
  vec3 color;
  // Turning away, the coat shades so it stands off light backgrounds; loose
  // strands less, or they would read as grey specks.
  float rim = 0.09 + 0.32 * uShade;
  if (uKind == 0) {
    // Combed hair: noise drawn out along the flow, fixed to the skin.
    vec3 m = normalize(vRestNormal);
    vec3 flow = vFlow - m * dot(vFlow, m);
    flow *= 2.6 / (uStreaks * max(length(flow), 1e-4));
    float streak = (noise((vRest - flow) * uStreaks) + noise(vRest * uStreaks) + noise((vRest + flow) * uStreaks)) / 3.0;
    streak = clamp((streak - 0.5) * 2.2 + 0.5, 0.0, 1.0);
    color = silk(texel.rgb * (0.95 + 0.07 * streak), n, t, streak, rim);
  } else if (uKind == 6) {
    // Deeper at the root, where the lock above lies over it, and lighter at the
    // tip; each long lock a touch its own, so the combed locks read.
    float locks = smoothstep(0.12, 0.36, vFur);
    color = silk(texel.rgb * mix(0.975 - 0.03 * locks, 1.01 + 0.015 * locks, vAlong) * (1.0 + 0.11 * locks * (vShade - 0.5)), n, t, fract(vShade * 13.7), rim * (1.0 - 0.45 * vAlong));
  } else {
    color = silk(texel.rgb, n, t, 0.5, rim);
  }
  outColor = vec4(min(color, 1.0), 1.0);
}`;

type Part = Readonly<{
  mesh: ModelMesh;
  array: WebGLVertexArrayObject;
  count: number;
}>;

type Loaded = Readonly<{
  parts: ReadonlyMap<string, Part>;
  strands: Readonly<{ array: WebGLVertexArrayObject; count: number }>;
  textures: ReadonlyMap<string, WebGLTexture>;
  bones: WebGLTexture;
  joints: number;
}>;

export class ModelCatRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private program: WebGLProgram | null = null;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private loaded: Loaded | null = null;
  private loading = false;
  private readonly waiting = new Set<() => void>();
  private asset: ModelCatAsset | null = null;

  constructor(document: Document) {
    this.canvas = document.createElement("canvas");
    this.gl = this.canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.loaded = null;
      this.program = null;
    });
  }

  // Draws the job at the given size, or null while the textures are decoding
  // (each caller's ready() then runs) or when WebGL2 is missing.
  render(
    asset: ModelCatAsset,
    job: ModelCatJob,
    width: number,
    height: number,
    ready: () => void,
  ): HTMLCanvasElement | null {
    const gl = this.gl;
    if (gl === null || gl.isContextLost()) {
      return null;
    }
    if (this.loaded === null || this.asset !== asset) {
      this.waiting.add(ready);
      if (!this.loading) {
        this.loading = true;
        void this.load(asset).then((done) => {
          this.loading = false;
          const callers = [...this.waiting];
          this.waiting.clear();
          if (done) callers.forEach((call) => call());
        });
      }
      return null;
    }
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const { parts, strands, textures, bones, joints } = this.loaded;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bones);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, joints, gl.RGBA, gl.FLOAT, job.bones);
    gl.uniform1i(this.at("uBones"), 1);
    gl.uniform1i(this.at("uTexture"), 0);
    gl.activeTexture(gl.TEXTURE0);
    // Uniform matrices are column-major.
    const v = job.view;
    gl.uniformMatrix3fv(this.at("uView"), false, [v[0]!, v[3]!, v[6]!, v[1]!, v[4]!, v[7]!, v[2]!, v[5]!, v[8]!]);
    gl.uniform3f(this.at("uFrame"), MODEL_CAT_SCALE, GROUND_Y, 0.9);
    gl.uniform1f(this.at("uSit"), job.sit);
    gl.uniform1f(this.at("uLick"), job.lick);
    gl.uniform1f(this.at("uFurMax"), asset.furMax);
    gl.uniform3fv(this.at("uTrail[0]"), job.fur.subarray(0, 24));
    gl.uniform3fv(this.at("uTail"), job.fur.subarray(24, 27));
    // Strands a couple of pixels wide at the root, a little wider when small to
    // stay solid; combed streaks a few pixels, at any size.
    const pixels = (MODEL_CAT_SCALE * width) / 30;
    gl.uniform1f(this.at("uWidth"), (0.85 + 0.3 * job.shade) / pixels);
    gl.uniform1f(this.at("uStreaks"), pixels / 2.6);
    gl.uniform1f(this.at("uShade"), job.shade);

    const set = (kind: number, strand: number, sprite: number, tip: number, puff = 0): void => {
      gl.uniform1i(this.at("uKind"), kind);
      gl.uniform1f(this.at("uStrand"), strand);
      gl.uniform1f(this.at("uSprite"), sprite);
      gl.uniform1f(this.at("uTip"), tip);
      gl.uniform1f(this.at("uPuff"), puff);
    };
    const bind = (part: Part): void => {
      gl.uniform1f(this.at("uPositionScale"), part.mesh.positionScale);
      gl.uniform1f(this.at("uMorphScale"), part.mesh.morphScale);
      gl.bindVertexArray(part.array);
    };
    const draw = (name: string, kind: number, texture: string | null): void => {
      const part = parts.get(name);
      if (part === undefined) return;
      if (texture !== null) gl.bindTexture(gl.TEXTURE_2D, textures.get(texture)!);
      if (part.mesh.color !== undefined) gl.uniform3fv(this.at("uColor"), [...part.mesh.color]);
      set(kind, 0, 0, name === "lynx" ? 1 : 0, name === "body" ? PUFF : 0);
      bind(part);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
    };

    gl.disable(gl.BLEND);
    draw("body", 0, "skin");
    draw("ears", 2, null);
    draw("lynx", 2, null);
    draw("tongue", 0, "tongue");
    draw("whiskers", 2, null);
    // The coat: opaque strands, so it never looks glassy.
    gl.bindTexture(gl.TEXTURE_2D, textures.get("skin")!);
    set(6, 1, 0, 0, PUFF);
    gl.uniform1f(this.at("uPositionScale"), 1);
    gl.uniform1f(this.at("uMorphScale"), 1);
    gl.bindVertexArray(strands.array);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 5, Math.min(strands.count, strandsFor(width * height)));
    // The eyes and nose over the coat, soft at their edges.
    const face = parts.get("face");
    if (face !== undefined) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      set(7, 0, 1, 0);
      bind(face);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, face.mesh.vertexCount);
    }
    gl.bindVertexArray(null);
    return this.canvas;
  }

  private at(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) {
      this.uniforms.set(name, this.gl!.getUniformLocation(this.program!, name));
    }
    return this.uniforms.get(name)!;
  }

  private async load(asset: ModelCatAsset): Promise<boolean> {
    const gl = this.gl!;
    const window = this.canvas.ownerDocument.defaultView!;
    let images: (readonly [string, ImageBitmap])[];
    try {
      images = await Promise.all(
        Object.entries(asset.textures).map(async ([name, bytes]) => {
          const blob = new window.Blob([bytes.slice()], { type: "image/webp" });
          const image = await window.createImageBitmap(blob, {
            premultiplyAlpha: "none",
            colorSpaceConversion: "none",
          });
          return [name, image] as const;
        }),
      );
    } catch {
      return false;
    }
    if (gl.isContextLost()) {
      return false;
    }
    this.program = compile(gl);
    this.uniforms.clear();
    const textures = new Map<string, WebGLTexture>();
    for (const [name, image] of images) {
      const texture = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      textures.set(name, texture);
      image.close();
    }
    const joints = asset.joints.length;
    const bones = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bones);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, joints, 0, gl.RGBA, gl.FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const parts = new Map(asset.meshes.map((mesh) => [mesh.name, upload(gl, mesh, mesh.name === "face")] as const));
    const body = asset.meshes.find((mesh) => mesh.name === "body")!;
    const strands = uploadStrands(gl, growStrands(body, asset.joints, asset.furMax));
    this.asset = asset;
    this.loaded = { parts, strands, textures, bones, joints };
    return true;
  }
}

function buffer(gl: WebGL2RenderingContext, data: ArrayBufferView): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
}

// Instanced meshes hold one vertex per instance.
function upload(gl: WebGL2RenderingContext, mesh: ModelMesh, instanced: boolean): Part {
  const array = gl.createVertexArray()!;
  gl.bindVertexArray(array);
  const attribute = (
    location: number,
    data: ArrayBufferView,
    size: number,
    type: number,
    normalized: boolean,
    integer = false,
  ): void => {
    buffer(gl, data);
    gl.enableVertexAttribArray(location);
    if (integer) gl.vertexAttribIPointer(location, size, type, 0, 0);
    else gl.vertexAttribPointer(location, size, type, normalized, 0, 0);
    gl.vertexAttribDivisor(location, instanced ? 1 : 0);
  };
  attribute(0, mesh.position, 3, gl.SHORT, true);
  attribute(1, mesh.normal, 3, gl.BYTE, true);
  attribute(2, mesh.uv, 2, gl.FLOAT, false);
  attribute(3, mesh.joints, 4, gl.UNSIGNED_BYTE, false, true);
  attribute(4, mesh.weights, 4, gl.UNSIGNED_BYTE, true);
  attribute(5, mesh.morph, 3, gl.SHORT, true);
  attribute(6, mesh.lick, 1, gl.UNSIGNED_BYTE, true);
  attribute(7, mesh.fur, 1, gl.UNSIGNED_BYTE, true);
  attribute(8, mesh.flow, 3, gl.BYTE, true);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { mesh, array, count: mesh.indices.length };
}

function uploadStrands(gl: WebGL2RenderingContext, strands: Strands): Loaded["strands"] {
  const array = gl.createVertexArray()!;
  gl.bindVertexArray(array);
  buffer(gl, strands.joints);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 0, 0);
  gl.vertexAttribDivisor(3, 1);
  buffer(gl, strands.data);
  // Location, size and offset in floats within each strand.
  for (const [location, size, offset] of [
    [0, 3, 0], [1, 3, 3], [2, 2, 6], [4, 4, 8], [5, 3, 12], [6, 1, 15], [7, 1, 16], [8, 3, 17], [9, 4, 20], [10, 1, 24],
  ] as const) {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRAND_FLOATS * 4, offset * 4);
    gl.vertexAttribDivisor(location, 1);
  }
  gl.bindVertexArray(null);
  return { array, count: strands.count };
}

function compile(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`model cat shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`model cat program: ${gl.getProgramInfoLog(program)}`);
  }
  return program;
}
