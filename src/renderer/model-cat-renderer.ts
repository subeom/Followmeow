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
uniform vec3 uNose; // the nose tip, in the rest pose
out vec2 vToNose; // from an eye to the nose, on screen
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

// Fur that would sink below the floor lies on it instead, easing flat.
float onFloor(float y, float ground) {
  return y < ground ? ground - 0.012 * (1.0 - exp((y - ground) / 0.022)) : y;
}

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
  vToNose = vec2(0.0);
  if (uSprite > 0.5) {
    // The disc's corners as a triangle strip; seen side on, it narrows.
    vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
    vec3 centre = uView * posed;
    // Eyes large and nose small, and both larger when the cat is small; an
    // eye's disc leaves room for its lids and socket.
    float size = aUv.x * (aUv.y < 0.5 ? 1.38 * 1.4 : 1.6) * (1.0 + (aUv.y < 0.5 ? 1.2 : 0.9) * max(0.0, uShade - 0.35));
    vToNose = (uView * (turn * (uNose - aPosition * uPositionScale))).xy;
    centre.xy += corner * size * vec2(mix(0.6, 1.0, clamp(vNormal.z, 0.0, 1.0)), 1.0);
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
  float ground = min(posed.y, 0.006);
  posed += normal * (aFur * uFurMax * uPuff * (1.0 + 0.45 * tail) * (1.0 - 0.4 * tip));
  posed.y = onFloor(posed.y, ground);
  if (uStrand > 0.5) {
    // Brushed out: each hair stands off the coat and sweeps back along the
    // flow toward its lock, falling most under the belly and chest. Rooted on
    // the skin; only the outer part sways, keeping its length.
    float u = float(min(gl_VertexID, 4) / 2) * 0.5;
    float hair = aLean.w;
    float shaggy = smoothstep(0.012, 0.035, hair);
    float under = smoothstep(0.15, -0.75, normal.y);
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
    vec3 fall = vec3(0.0, -(0.12 + 0.6 * under) * shaggy * (1.0 - 0.7 * tail), 0.0);
    // Toward the plume's end the strands draw together.
    vec3 gather = -normal * 0.2 * tip * keep;
    float lift = mix(1.0, mix(0.08, mix(0.7, 0.9 - 0.55 * uSit, tail), shaggy), keep);
    hair *= mix(1.0, 0.2, tip * (1.0 - keep));
    // Sitting presses the thighs' long hair down, so the tail shows round them.
    float thigh = smoothstep(-0.21, -0.18, x) * (1.0 - smoothstep(-0.08, -0.04, x)) * (1.0 - smoothstep(0.2, 0.26, aPosition.y * uPositionScale));
    hair *= 1.0 - 0.5 * uSit * thigh;
    vec3 direction = normalize(normal * lift * (1.0 - 0.5 * u) + flow + (turn * aLean.xyz * keep + swing + fall + gather) * u);
    posed += normal * 0.0012 + direction * (u * hair);
    posed.y = onFloor(posed.y, ground);
    // Widened across the screen, tapering softly to the tip.
    vec3 view = uView * posed;
    vTangent = uView * direction;
    vec2 along = vTangent.xy;
    vec2 across = vec2(-along.y, along.x) / max(length(along), 1e-4);
    float side = gl_VertexID == 4 ? 0.0 : float(gl_VertexID & 1) * 2.0 - 1.0;
    view.xy += across * side * uWidth * (1.0 - 0.65 * u * u);
    vAlong = u;
    vFur = aLean.w / uFurMax;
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
uniform float uSoft; // 1 drawing the strands' fading outer halves
uniform vec3 uNose; // the nose tip, in the rest pose
uniform float uEyes; // how open the eyes are
in vec2 vToNose; // from an eye to the nose, on screen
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

// A freshly brushed white coat: soft matte light with a cool-neutral shade, a
// little darker turning away so it stands off light backgrounds, and only a
// faint, broad sheen where the hair faces the light.
vec3 coat(vec3 base, vec3 n, vec3 t, float sheen, float rim) {
  float wrap = dot(n, KEY) * 0.5 + 0.5;
  vec3 light = mix(vec3(0.8, 0.822, 0.872) - 0.14 * uShade, vec3(0.958, 0.957, 0.962), smoothstep(0.05, 0.95, wrap));
  float edge = 1.0 - clamp(n.z, 0.0, 1.0);
  light *= 1.0 - rim * edge * edge;
  vec3 h = normalize(KEY + vec3(vRipple * 0.6, vRipple * 0.4, 1.0));
  vec3 across = n - t * dot(n, t);
  across /= max(length(across), 1e-4);
  vec3 toward = h - t * dot(h, t);
  toward /= max(length(toward), 1e-4);
  float glow = pow(max(0.0, dot(across, toward)), 8.0);
  return base * light + vec3(0.05) * glow * sheen * clamp(wrap * 1.6 - 0.3, 0.0, 1.0);
}

// A blue almond eye set into the head: soft lids, a fine eye-line and a faint
// socket shade, a clear iris lit from below, a relaxed round pupil and two
// catchlights. toNose points from the eye to the nose on screen, so the outer
// corner sits away from it, a little higher; open is 1 relaxed, 0 closed, over
// 1 wide. Small, the lines are thicker so the eye still reads. Premultiplied.
vec4 over(vec3 colour, float alpha, vec4 below) {
  return vec4(colour * alpha, alpha) + below * (1.0 - alpha);
}

vec4 eye(vec2 p, vec2 toNose, float open, float facing) {
  float small = max(0.0, uShade - 0.35);
  float side = toNose.x > 0.0 ? -1.0 : 1.0;
  vec2 e = p * 1.4;
  // u runs from the inner corner (-1) to the outer (+1); v is up. The slant
  // eases off as the lids close, so a half-closed eye looks content, not cross.
  float slant = 0.17 * clamp(open, 0.0, 1.0);
  float u = dot(e, normalize(vec2(side, slant)));
  float v = dot(e, normalize(vec2(-slant * side, 1.0)));
  float arc = max(0.0, 1.0 - u * u);
  float topOpen = 0.68 * pow(arc, 0.6) + 0.05 * u * arc;
  float bottomOpen = -0.56 * pow(arc, 0.7);
  float shut = -0.05 - 0.17 * arc;
  // Lids keep their curve as they close, meeting in a gentle one.
  bool closed = open < 0.1;
  float top = closed ? shut : topOpen * open - 0.06 * (1.0 - min(open, 1.0));
  float bottom = closed ? shut : bottomOpen * clamp(0.35 + 0.65 * open, 0.0, 1.0) - 0.04 * (1.0 - min(open, 1.0));
  // How far outside the opening, in half-widths of the eye.
  float outside = max(max(v - top, bottom - v), abs(u) - 1.0);
  bool upper = closed || v > 0.5 * (top + bottom);

  // A faint socket shade all round, deeper toward the nose.
  float socket = (0.16 + 0.12 * smoothstep(0.2, -0.9, u)) * (1.0 - smoothstep(0.0, 0.42, outside));
  vec4 colour = vec4(vec3(0.56, 0.54, 0.61) * socket, socket);
  // The closing lids cover where the open eye was.
  float covered = 1.0 - smoothstep(-0.2, 0.18, max(max(v - topOpen, bottomOpen - v), abs(u) - 1.0));
  colour = over(vec3(0.88, 0.868, 0.885), 0.8 * covered * smoothstep(-0.02, 0.04, outside), colour);
  // The upper lid: a pale fold with a soft crease above it.
  if (v > top) {
    float above = v - top;
    float cover = (1.0 - smoothstep(0.22, 0.42, above)) * (1.0 - smoothstep(0.85, 1.15, abs(u)));
    vec3 lid = mix(vec3(0.83, 0.81, 0.84), vec3(0.95, 0.94, 0.95), smoothstep(0.0, 0.26, above));
    lid *= 1.0 - 0.09 * (1.0 - smoothstep(0.02, 0.07, abs(above - 0.3)));
    colour = over(lid, 0.85 * cover, colour);
  }
  // A fine eye-line, darker above, pink-grey below, with a short flick at the
  // outer corner.
  float width = (upper ? 0.11 : 0.065) + 0.15 * small;
  vec3 ink = max((upper ? vec3(0.27, 0.19, 0.22) : vec3(0.6, 0.44, 0.48)) - 0.5 * small, vec3(0.04));
  colour = over(ink, (1.0 - smoothstep(width - 0.04, width + 0.04, outside)) * (1.0 - smoothstep(1.0, 1.1, abs(u))), colour);
  vec2 corner = vec2(u - 1.0, v - (closed ? shut : -0.03 * (1.0 - min(open, 1.0))));
  float along = clamp(dot(corner, vec2(0.89, 0.45)) / 0.2, 0.0, 1.0);
  float tail = length(corner - vec2(0.89, 0.45) * 0.2 * along);
  colour = over(ink, (1.0 - smoothstep(0.02, 0.06 + 0.08 * small, tail)) * (1.0 - 0.5 * along), colour);

  // The eye itself: a clear blue iris, lighter below, deep at its rim, shaded
  // under the upper lid.
  vec3 iris = mix(vec3(0.6, 0.87, 0.99), vec3(0.16, 0.49, 0.89), smoothstep(-0.42, 0.28, v));
  iris = mix(iris, vec3(0.06, 0.17, 0.45), smoothstep(0.62, 1.02, length(vec2(u, v) / vec2(0.95, 0.8))));
  iris *= 1.0 - 0.42 * smoothstep(top - 0.4, top, v);
  // A relaxed round pupil, toward the front when seen side on, wider when
  // startled.
  float wide = clamp((open - 1.0) * 6.0, 0.0, 1.0);
  vec2 centre = vec2(-0.3 * (1.0 - facing), -0.02);
  float pupil = length((vec2(u, v) - centre) / vec2(0.29 + 0.14 * wide + 0.06 * small, 0.45 + 0.06 * wide));
  iris = mix(vec3(0.02, 0.03, 0.07), iris, smoothstep(0.88, 1.1, pupil));
  // Catchlights from the upper left, whichever the eye.
  iris = mix(iris, vec3(1.0), 1.0 - smoothstep(0.14, 0.26, length(e - vec2(-0.26, 0.2))));
  iris = mix(iris, vec3(0.85, 0.94, 1.0), 1.0 - smoothstep(0.04, 0.11, length(e - vec2(0.46, -0.22))));
  float shows = (1.0 - smoothstep(-0.03, 0.04, outside)) * (closed ? 0.0 : smoothstep(0.04, 0.14, top - bottom));
  return over(iris, shows, colour);
}

// A small rounded triangle of a nose, a short line under it and the two soft
// curves of the mouth; the mouth fades out side on. Premultiplied.
vec4 nose(vec2 p, float facing) {
  float small = max(0.0, uShade - 0.35);
  float x = abs(p.x);
  float shape = max(x - (0.05 + 0.75 * (p.y - 0.14)), p.y - 0.52);
  shape = max(shape, 0.14 - p.y);
  float pink = 1.0 - smoothstep(-0.04, 0.07, shape);
  float thick = 0.045 + 0.05 * small;
  float philtrum = (1.0 - smoothstep(thick * 0.8, thick * 1.6, x)) * step(-0.04, p.y) * step(p.y, 0.18);
  float curve = -0.04 - 0.2 * sin(3.14159 * clamp(x / 0.42, 0.0, 1.0));
  float mouth = (1.0 - smoothstep(thick, thick * 2.2, abs(p.y - curve))) * (1.0 - smoothstep(0.38, 0.46, x));
  float line = max(philtrum, mouth) * smoothstep(0.3, 0.7, facing);
  vec3 colour = mix(vec3(0.8, 0.45, 0.5), vec3(0.96, 0.68, 0.71), smoothstep(0.16, 0.5, p.y));
  colour = mix(colour, vec3(1.0, 0.9, 0.91), 1.0 - smoothstep(0.03, 0.1, length(p - vec2(-0.1, 0.43))));
  colour *= 1.0 - 0.45 * small;
  colour = mix(vec3(0.5, 0.35, 0.36), colour, step(line * (1.0 - pink), 0.001));
  float alpha = max(pink, line * 0.85);
  return vec4(colour * alpha, alpha);
}

void main() {
  if (uKind == 7) {
    vec4 face = vFur < 0.5 ? eye(vUv, vToNose, uEyes, vShade) : nose(vUv, vShade);
    if (face.a < 0.01) discard;
    outColor = face;
    return;
  }
  vec3 n = normalize(vNormal);
  if (uKind != 6 && !gl_FrontFacing) n = -n;
  vec3 t = vTangent - n * dot(vTangent, n) * 0.8;
  t = dot(t, t) > 1e-8 ? normalize(t) : vec3(0.0, -1.0, 0.0);
  vec4 texel = uKind == 2 ? vec4(uColor, 1.0) : texture(uTexture, vUv);
  // A clean white muzzle round the drawn nose and mouth; hairs stay white even
  // where they grow from pink skin.
  float muzzle = 1.0 - smoothstep(0.022, 0.042, distance(vRest, uNose));
  float pale = max(muzzle * 0.95, uKind == 6 ? 0.85 : 0.0);
  texel.rgb = mix(texel.rgb, vec3(0.97, 0.962, 0.962), pale);
  vec3 color;
  float alpha = 1.0;
  // Turning away, the coat shades so it stands off light backgrounds.
  float rim = 0.09 + 0.3 * uShade;
  float longHair = smoothstep(0.1, 0.45, vFur);
  if (uKind == 0) {
    // Combed hair: noise drawn out along the flow, fixed to the skin; deeper in
    // the coat where the hair over it is long.
    vec3 m = normalize(vRestNormal);
    vec3 flow = vFlow - m * dot(vFlow, m);
    flow *= 2.6 / (uStreaks * max(length(flow), 1e-4));
    float streak = (noise((vRest - flow) * uStreaks) + noise(vRest * uStreaks) + noise((vRest + flow) * uStreaks)) / 3.0;
    streak = clamp((streak - 0.5) * 2.2 + 0.5, 0.0, 1.0);
    color = coat(texel.rgb * (0.95 + 0.07 * streak), n, t, 0.0, rim) * (1.0 - 0.06 * smoothstep(0.1, 0.3, vFur));
  } else if (uKind == 6) {
    // Darker at the root, where the hair above lies over it, lighter at the
    // tip; locks and the grooves between them keep their own tone.
    float depth = mix(1.0, mix(0.84, 1.03, smoothstep(0.0, 0.85, vAlong)), longHair);
    vec3 tone = texel.rgb * depth * (1.0 + 0.26 * longHair * (vShade - 0.62));
    vec3 shifted = normalize(t + n * (vShade - 0.62) * 0.9);
    color = coat(tone, n, shifted, longHair, rim * (1.0 - 0.45 * vAlong));
    if (uSoft > 0.5) alpha = 1.0 - 0.85 * smoothstep(0.5, 1.0, vAlong);
  } else {
    color = coat(texel.rgb, n, t, 0.5, rim);
  }
  outColor = vec4(min(color, 1.0) * alpha, alpha);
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
  // The nose tip in the rest pose.
  nose: readonly [number, number, number];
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
    const { parts, strands, textures, bones, joints, nose } = this.loaded;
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
    gl.uniform3f(this.at("uNose"), ...nose);
    gl.uniform1f(this.at("uEyes"), job.eyes);
    gl.uniform3fv(this.at("uTrail[0]"), job.fur.subarray(0, 24));
    gl.uniform3fv(this.at("uTail"), job.fur.subarray(24, 27));
    // Strands a couple of pixels wide at the root, a little wider when small to
    // stay solid; combed streaks a few pixels, at any size.
    const pixels = (MODEL_CAT_SCALE * width) / 30;
    gl.uniform1f(this.at("uWidth"), (0.9 + 0.3 * job.shade) / pixels);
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
    // The coat: the root halves of the strands opaque, so it never looks
    // glassy, then their outer halves fading out softly over it.
    gl.bindTexture(gl.TEXTURE_2D, textures.get("skin")!);
    set(6, 1, 0, 0, PUFF);
    gl.uniform1f(this.at("uPositionScale"), 1);
    gl.uniform1f(this.at("uMorphScale"), 1);
    gl.bindVertexArray(strands.array);
    const hairs = Math.min(strands.count, strandsFor(width * height));
    gl.uniform1f(this.at("uSoft"), 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, hairs);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(this.at("uSoft"), 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 2, 3, hairs);
    gl.uniform1f(this.at("uSoft"), 0);
    // The eyes and nose over the coat, soft at their edges.
    const face = parts.get("face");
    if (face !== undefined) {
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
    // The face's one nose disc (kind 1 in its second uv).
    const face = asset.meshes.find((mesh) => mesh.name === "face")!;
    const tip = face.uv.findIndex((value, i) => i % 2 === 1 && value === 1) >> 1;
    const at = (k: number) => (face.position[tip * 3 + k]! * face.positionScale) / 32767;
    this.asset = asset;
    this.loaded = { parts, strands, textures, bones, joints, nose: [at(0), at(1), at(2)] };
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
