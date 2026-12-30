// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Draws the 3D cat with WebGL2: skinned on the GPU, its long white coat as
// fine strands rooted all over the skin, grouped into locks and combed the way
// the hair lies, their tips following the coat's motion; its almond eyes, nose
// and mouth are painted on the skin.

import type { ModelCatAsset, ModelMesh } from "../domain/model-cat-asset";
import { EYE_SHAPE, eyeFrames, IRIS_RADIUS, irisHeight, type EyeFrame } from "../domain/cat-eyes";
import type { ModelCatJob } from "../domain/paint-model-cat";
import { GROUND_Y } from "../domain/companion-motion";
import { growFaceStrands, growStrands, STRAND_FLOATS, strandsFor, type Strands } from "../domain/model-cat-strands";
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
uniform float uStrand; // 1 drawing strands: a ribbon of 5 points each
uniform float uWidth; // half a strand's width, in model units
uniform float uShade; // the white coat's shading, more when drawn small
uniform vec3 uTrail[8]; // the coat's lag, newest first
uniform vec3 uTail; // the plume's extra trailing
uniform mat3 uView;
uniform vec3 uFrame; // view units per model unit, ground line, depth scale
uniform float uPuff; // how far the plush coat stands off the skin, by fur length
uniform vec3 uEyeO[2]; // the middle of each eye's opening, in the rest pose
uniform float uEyeHalf; // half an eye's corner line
uniform vec3 uNose; // the nose tip, in the rest pose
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
  // The coat follows the body late, the further back the later.
  float x = aPosition.x * uPositionScale;
  float back = clamp((0.3 - x) / 0.78, 0.0, 1.0) * 7.0;
  int i = int(back);
  float tail = smoothstep(-0.17, -0.27, x);
  float tip = smoothstep(-0.4, -0.49, x);
  vec3 sway = mix(uTrail[i], uTrail[min(i + 1, 7)], fract(back)) + uTail * tail;
  vRipple = clamp(sway.x + 0.5 * sway.y, -0.6, 0.6);
  // A plush undercoat fills the coat out smoothly, most in the plume, easing
  // off at its tip and lying flat round the eyes so the lids stay on them.
  float socket = 1.0;
  for (int side = 0; side < 2; side++) {
    socket *= smoothstep(1.3, 2.3, distance(vRest, uEyeO[side]) / uEyeHalf);
  }
  float ground = min(posed.y, 0.006);
  posed += normal * (aFur * uFurMax * uPuff * socket * (1.0 + 0.45 * tail) * (1.0 - 0.4 * tip));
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
    // Near the face the long hair lies back rather than ringing it, and the
    // short face hair stands off a little, so it shows and softens the outline.
    float near = 1.0 - smoothstep(0.1, 0.17, distance(vRest, uNose));
    float lift = mix(1.0, mix(0.08, mix(0.7, 0.9 - 0.55 * uSit, tail), shaggy), keep) * (1.0 - 0.5 * near);
    // Hair on the sides of the face, seen edge-on from the front, stands off
    // more so it still reads as fur.
    float cheek = smoothstep(0.026, 0.048, abs(vRest.z)) * smoothstep(0.29, 0.255, vRest.y);
    float sideways = smoothstep(0.35, 0.8, abs(aNormal.z));
    lift = mix(lift, 0.3 + max(0.35 * cheek, 0.25 * sideways), near * (1.0 - smoothstep(0.018, 0.03, aLean.w)));
    hair *= mix(1.0, 0.2, tip * (1.0 - keep));
    // Sitting presses the thighs' long hair down, so the tail shows round them.
    float thigh = smoothstep(-0.21, -0.18, x) * (1.0 - smoothstep(-0.08, -0.04, x)) * (1.0 - smoothstep(0.2, 0.26, aPosition.y * uPositionScale));
    hair *= 1.0 - 0.5 * uSit * thigh;
    vec3 direction = normalize(normal * lift * (1.0 - 0.5 * u) + flow + (turn * aLean.xyz * keep + swing + fall + gather) * u);
    // Short hair roots close on the skin, or gaps show along the outline.
    posed += normal * mix(0.0002, 0.0012, smoothstep(0.012, 0.03, aLean.w)) + direction * (u * hair);
    posed.y = onFloor(posed.y, ground);
    // Widened across the screen, tapering softly to the tip.
    vec3 view = uView * posed;
    vTangent = uView * direction;
    vec2 along = vTangent.xy;
    vec2 across = vec2(-along.y, along.x) / max(length(along), 1e-4);
    float side = gl_VertexID == 4 ? 0.0 : float(gl_VertexID & 1) * 2.0 - 1.0;
    // Short hair, on the face and paws, is finer.
    float fine = mix(0.6, 1.0, smoothstep(0.008, 0.03, aLean.w));
    view.xy += across * side * uWidth * fine * (1.0 - 0.65 * u * u);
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
uniform int uKind; // 0 skin, 1 tongue, 2 plain colour, 6 strand
uniform float uSoft; // 1 drawing the strands' fading outer halves
uniform vec3 uNose; // the nose tip, in the rest pose
uniform vec3 uEyeO[2]; // each eye's frame in the rest pose: the middle of its
uniform vec3 uEyeR[2]; // opening, along its corner line to the outer corner,
uniform vec3 uEyeT[2]; // up
uniform vec3 uEyeN[2]; // and forward
uniform vec4 uLid; // half the corner line, height over width, iris height, open
uniform vec3 uGaze; // toward the viewer, in the head's rest frame
uniform vec3 uDye; // the coat's colour over white, 1 keeping it white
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

// A solid coat in the language's colour: paler under the chin, chest and belly,
// a touch deeper along the back. Pink skin mostly keeps its colour.
vec3 dyed(vec3 colour) {
  float spread = max(colour.r, max(colour.g, colour.b)) - min(colour.r, min(colour.g, colour.b));
  float white = 1.0 - smoothstep(0.06, 0.3, spread);
  float up = normalize(vRestNormal).y;
  vec3 dye = mix(uDye, vec3(1.0), 0.2 * smoothstep(0.1, 0.85, -up)) * (1.0 - 0.2 * smoothstep(0.35, 0.95, up) * (1.0 - uDye));
  return colour * mix(vec3(1.0), dye, white);
}

// Coverage of a pixel px wide by a line of half-width h, d from its middle, so
// lines thinner than a pixel fade instead of shimmering.
float stroke(float d, float h, float px) {
  return clamp((h - d) / px + 0.5, 0.0, 1.0) - clamp((-h - d) / px + 0.5, 0.0, 1.0);
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}

// The upper and lower lid margins at x (-1 inner corner, +1 outer), in
// half-widths above the corner line, as the eye opens.
vec2 lids(float x) {
  float arc = max(0.0, 1.0 - x * x);
  float height = 2.0 * uLid.y;
  float top = 0.54 * height * pow(arc, 0.75) * (1.0 - 0.15 * x);
  float bottom = -0.46 * height * pow(arc, 0.85) * (1.0 + 0.15 * x);
  float shut = -0.22 * arc;
  float relaxed = clamp(uLid.w, 0.0, 1.0);
  float wide = max(0.0, uLid.w - 1.0) * arc;
  float lift = 0.9 * relaxed * (1.0 - relaxed) * arc;
  return vec2(mix(shut, top, relaxed) + lift + 0.6 * wide, mix(shut, bottom, min(1.0, 1.35 * relaxed)) + lift - 0.3 * wide);
}

// Where p lies against an eye's opening: e across and up in half-widths; the
// result is the distance outside the lid margins, negative inside.
float opening(vec3 p, int side, out vec2 e) {
  vec3 d = p - uEyeO[side];
  e = vec2(dot(d, uEyeR[side]), dot(d, uEyeT[side])) / uLid.x;
  if (dot(d, uEyeN[side]) < -0.012) return 10.0;
  float x = clamp(e.x, -1.0, 1.0);
  vec2 l = lids(x);
  vec2 slope = clamp((lids(min(x + 0.02, 1.0)) - lids(max(x - 0.02, -1.0))) / 0.04, -1.5, 1.5);
  vec2 gap = vec2(e.y - l.x, l.y - e.y) / sqrt(1.0 + slope * slope);
  float outside = max(gap.x, gap.y);
  float beyond = abs(e.x) - 1.0;
  return beyond > 0.0 ? max(outside, length(vec2(beyond, e.y - 0.5 * (l.x + l.y)))) : outside;
}

// The skin round an eye, s outside its opening: the lid's soft shade and
// crease, a faint margin, a fine dark rim (heavier above), and at the inner
// corner the tear duct and the line running down toward the nose.
vec3 margins(vec3 colour, vec2 e, float s, float px) {
  vec2 l = lids(clamp(e.x, -1.0, 1.0));
  bool upper = e.y > 0.5 * (l.x + l.y);
  colour *= 1.0 - 0.09 * (1.0 - smoothstep(0.05, 0.75, s));
  colour = mix(colour, dyed(vec3(0.86, 0.81, 0.83)), 0.45 * (1.0 - smoothstep(0.07, 0.22, s)));
  if (upper) {
    float crease = 1.0 - smoothstep(0.02, 0.13, abs(s - 0.34));
    colour *= 1.0 - 0.13 * crease * (1.0 - smoothstep(0.6, 1.05, abs(e.x)));
  }
  float rim = upper ? 0.07 : 0.04;
  colour = mix(colour, vec3(0.27, 0.25, 0.28), (upper ? 0.92 : 0.75) * clamp((rim - s) / px + 0.5, 0.0, 1.0));
  vec2 duct = (e - vec2(-1.01, -0.06)) / vec2(0.15, 0.09);
  colour = mix(colour, vec3(0.68, 0.53, 0.56), clamp((1.0 - length(duct)) * 0.11 / px + 0.5, 0.0, 1.0));
  vec2 from = vec2(-1.1, -0.12);
  vec2 to = vec2(-1.3, -0.4);
  float along = clamp(dot(e - from, to - from) / dot(to - from, to - from), 0.0, 1.0);
  float tear = segment(e, from, to);
  return mix(colour, vec3(0.44, 0.4, 0.42), 0.45 * (1.0 - 0.75 * along) * clamp((0.03 - tear) / px + 0.5, 0.0, 1.0));
}

// Inside the opening: a muted blue iris a little behind the cornea, with fine
// radial fibres and a darker limbus, a vertical oval pupil, the upper lid's
// shadow and one small soft catchlight. Small, the detail fades and the blue
// deepens.
vec3 eyeInside(vec2 e, int side, float px) {
  vec3 gaze = vec3(dot(uGaze, uEyeR[side]), dot(uGaze, uEyeT[side]), dot(uGaze, uEyeN[side]));
  vec2 c = (e - vec2(0.0, uLid.z) - gaze.xy / max(gaze.z, 0.45) * 0.18) / ${IRIS_RADIUS.toFixed(3)};
  // Upright in the head, however the eye slants.
  vec2 rise = vec2(uEyeR[side].y, uEyeT[side].y);
  vec2 upright = vec2(c.x * rise.y - c.y * rise.x, dot(c, rise));
  float pixel = px / ${IRIS_RADIUS.toFixed(3)};
  float fine = 1.0 - smoothstep(0.08, 0.35, pixel);
  float r = length(c);
  float a = atan(c.y, c.x);
  float fibre = noise(vec3(cos(a), sin(a), r * 0.3) * 14.0) - 0.5;
  vec3 colour = mix(vec3(0.66, 0.75, 0.8), vec3(0.44, 0.58, 0.72), smoothstep(0.2, 0.68, r));
  colour = mix(colour, vec3(0.29, 0.42, 0.57), smoothstep(0.66, 0.96, r));
  colour *= 1.0 + 0.22 * fibre * fine * smoothstep(0.15, 0.4, r);
  colour = mix(colour, vec3(0.14, 0.18, 0.26), smoothstep(0.86, 1.0, r) * (0.5 + 0.5 * fine));
  colour = mix(colour, vec3(0.16, 0.17, 0.23), clamp((r - 1.0) / pixel + 0.5, 0.0, 1.0));
  // A vertical oval, rounder and wider when startled.
  float wide = clamp((uLid.w - 1.0) * 6.0, 0.0, 1.0);
  vec2 oval = vec2(0.25 + 0.22 * wide, 0.7);
  float pupil = clamp(0.5 - (length(upright / oval) - 1.0) * oval.x / (1.6 * pixel), 0.0, 1.0);
  colour = mix(colour, vec3(0.05, 0.06, 0.085), pupil * (0.75 + 0.25 * fine));
  colour = mix(colour, vec3(0.16, 0.36, 0.64), 0.7 * smoothstep(0.25, 0.7, pixel));
  vec2 l = lids(clamp(e.x, -1.0, 1.0));
  colour *= (1.0 - 0.46 * smoothstep(0.45, 0.0, l.x - e.y)) * (1.0 - 0.12 * smoothstep(0.2, 0.0, e.y - l.y));
  // The catchlight, from the upper left whichever the eye.
  float glint = clamp(0.5 - (length(upright - vec2(side == 0 ? 0.28 : -0.28, 0.34)) - 0.1) / (2.5 * pixel), 0.0, 1.0);
  return mix(colour, vec3(0.9, 0.94, 0.98), 0.75 * glint * fine);
}

// The muzzle round the nose: soft shade down the sides of the nose bridge and
// round each whisker pad, and the rows of whisker roots. q is from the nose tip.
vec3 muzzleDetail(vec3 colour, vec3 q, float px) {
  if (q.x < -0.035 || abs(q.z) > 0.03 || q.y < -0.025 || q.y > 0.036) return colour;
  vec2 m = vec2(abs(q.z), q.y);
  float side = (m.x - 0.0118) / 0.0038;
  float bridge = exp(-side * side) * smoothstep(0.002, 0.011, m.y) * (1.0 - smoothstep(0.022, 0.034, m.y));
  vec2 pad = (m - vec2(0.012, -0.011)) / vec2(0.012, 0.0095);
  float off = (length(pad) - 1.0) / 0.2;
  float crease = exp(-off * off) * smoothstep(-0.2, 0.6, max(pad.x, -pad.y));
  colour *= 1.0 - 0.07 * bridge - 0.1 * crease;
  const vec2 roots[6] = vec2[6](vec2(0.0088, -0.0086), vec2(0.0128, -0.0083), vec2(0.0168, -0.0089),
                                vec2(0.0106, -0.0117), vec2(0.0148, -0.012), vec2(0.0092, -0.0147));
  float near = 1.0;
  for (int i = 0; i < 6; i++) near = min(near, distance(m, roots[i]));
  float dots = clamp(0.5 - (near - 0.0006) / px, 0.0, 1.0) * (1.0 - smoothstep(0.0006, 0.0014, px));
  return mix(colour, vec3(0.6, 0.53, 0.55), 0.55 * dots);
}

// The face painted on the skin in the rest pose, so it moves with it: the eyes
// on their sockets, a small rose nose with its nostrils, and the mouth below.
// Only the body's program has it: run for every hair as well, it costs more
// than the hair itself.
#ifndef FACE
vec3 face(vec3 colour, out float eyed, out vec3 glow) {
  eyed = 0.0;
  glow = vec3(0.0);
  return colour;
}
#else
// glow is the eye's own colour inside the opening, eyed how much it shows.
vec3 face(vec3 colour, out float eyed, out vec3 glow) {
  eyed = 0.0;
  glow = vec3(0.0);
  if (vRest.x < uNose.x - 0.07) return colour;
  float px = max(length(fwidth(vRest)) * 0.7, 1e-5);
  for (int side = 0; side < 2; side++) {
    // Skin well away from the eye skips the lid maths.
    if (distance(vRest, uEyeO[side]) > 3.5 * uLid.x) continue;
    vec2 e;
    float s = opening(vRest, side, e);
    if (s > 1.6) continue;
    float pixel = px / uLid.x;
    // White round the eyes, over the skin texture's own eye markings.
    colour = mix(colour, dyed(vec3(0.97, 0.962, 0.962)), 1.0 - smoothstep(0.7, 1.5, s));
    // Turned away, as the far eye is in a side view, it is left unpainted, or a
    // sliver of it would stick out past the nose.
    float facing = smoothstep(0.0, 0.12, dot(uGaze, uEyeN[side]));
    if (s > -pixel) colour = mix(colour, margins(colour, e, max(s, 0.0), pixel), facing);
    eyed = facing * clamp(0.5 - s / pixel, 0.0, 1.0);
    if (eyed > 0.0) glow = eyeInside(e, side, pixel);
  }
  vec3 q = vRest - uNose;
  colour = muzzleDetail(colour, q, px);
  if (q.x < -0.025 || abs(q.y) > 0.028 || abs(q.z) > 0.025) return colour;
  vec2 p = vec2(abs(q.z), q.y) / 0.95;
  px /= 0.95;
  // A rounded, inverted triangle of leather, a little darker at its edge.
  float down = clamp((0.0032 - p.y) / 0.0085, 0.0, 1.0);
  float width = 0.0064 * (1.0 - pow(down, 1.7)) + 0.0004;
  float top = 0.0032 - 0.0012 * (p.x / 0.0064) * (p.x / 0.0064);
  float edge = max(p.x - width, max(p.y - top, -0.0052 - p.y));
  float leather = clamp(0.5 - edge / px, 0.0, 1.0);
  vec3 rose = mix(vec3(0.74, 0.48, 0.52), vec3(0.91, 0.69, 0.7), smoothstep(-0.004, 0.003, p.y));
  rose = mix(rose, vec3(0.62, 0.39, 0.43), clamp(0.5 + (edge + 0.0008) / px, 0.0, 1.0));
  vec2 n = p - vec2(0.0041, 0.0002);
  n = vec2(n.x * 0.82 - n.y * 0.57, n.x * 0.57 + n.y * 0.82);
  float nostril = clamp(0.5 - (length(n / vec2(0.0017, 0.0009)) - 1.0) * 0.0009 / px, 0.0, 1.0);
  colour = mix(colour, mix(rose, vec3(0.34, 0.17, 0.2), nostril), leather);
  // The line under it, and the two curves of the mouth.
  float mouth = min(segment(p, vec2(0.0, -0.005), vec2(0.0, -0.0094)),
                    min(segment(p, vec2(0.0, -0.0094), vec2(0.0046, -0.0122)),
                        segment(p, vec2(0.0046, -0.0122), vec2(0.009, -0.0112))));
  return mix(colour, vec3(0.5, 0.35, 0.39), 0.75 * stroke(mouth, max(0.0005, 0.14 * px), px) * (1.0 - leather));
}
#endif

void main() {
  vec3 n = normalize(vNormal);
  if (uKind != 6 && !gl_FrontFacing) n = -n;
  vec3 t = vTangent - n * dot(vTangent, n) * 0.8;
  t = dot(t, t) > 1e-8 ? normalize(t) : vec3(0.0, -1.0, 0.0);
  vec4 texel = uKind == 2 ? vec4(uColor, 1.0) : texture(uTexture, vUv);
  // A clean white muzzle round the nose and mouth; hairs stay white even where
  // they grow from pink skin.
  float muzzle = 1.0 - smoothstep(0.022, 0.042, distance(vRest, uNose));
  float pale = uKind == 1 ? 0.0 : max(muzzle * 0.95, uKind == 6 ? 0.85 : 0.0);
  texel.rgb = mix(texel.rgb, vec3(0.97, 0.962, 0.962), pale);
  texel.rgb = dyed(texel.rgb);
  // A pink tongue; its texture's dark surround would show at the edges.
  if (uKind == 1) texel.rgb = mix(vec3(0.88, 0.6, 0.64), texel.rgb, 0.2);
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
    float eyed;
    vec3 eye;
    vec3 skin = face(texel.rgb, eyed, eye);
    // Inside the ears, pink deepening toward the base and paling to the rim.
    float inner = smoothstep(0.297, 0.307, vRest.y) * smoothstep(0.25, 0.55, normalize(vRestNormal).x);
    float pink = smoothstep(0.05, 0.16, skin.r - skin.g) * inner;
    skin = mix(skin, mix(skin, vec3(0.93, 0.9, 0.9), 0.4) * mix(0.9, 1.04, smoothstep(0.305, 0.338, vRest.y)), pink);
    // Without the texture's cream patches at the ear tips.
    skin.b = max(skin.b, skin.g * smoothstep(0.305, 0.318, vRest.y));
    // The face has its own short hair; its skin stays calm underneath.
    float calm = 1.0 - smoothstep(0.06, 0.11, distance(vRest, uNose));
    float grain = mix(0.95, 0.98, calm) + mix(0.07, 0.03, calm) * streak;
    color = coat(skin * grain, n, t, 0.0, rim * (1.0 - 0.5 * calm)) * (1.0 - 0.06 * smoothstep(0.1, 0.3, vFur));
    // The eyes keep their own colour, lit softly.
    color = mix(color, eye * (0.9 + 0.14 * (dot(n, KEY) * 0.5 + 0.5)), eyed);
  } else if (uKind == 6) {
    // Darker at the root, where the hair above lies over it, lighter at the
    // tip; locks and the grooves between them keep their own tone. Short hair
    // shades a little too, so its direction shows.
    float rise = smoothstep(0.0, 0.85, vAlong);
    float depth = mix(mix(0.9, 1.03, rise), mix(0.84, 1.03, rise), longHair);
    vec3 tone = texel.rgb * depth * (1.0 + mix(0.12, 0.26, longHair) * (vShade - 0.62));
    // Silvery tips on the long hair of a coloured coat.
    tone *= 1.0 + 0.4 * (1.0 - uDye.r) * longHair * smoothstep(0.45, 1.0, vAlong);
    vec3 shifted = normalize(t + n * (vShade - 0.62) * 0.9);
    // Large, the face's short hair seen edge-on would ring the head.
    float soft = mix(1.0, mix(0.35, 1.0, smoothstep(0.4, 0.7, uShade)), 1.0 - smoothstep(0.08, 0.13, distance(vRest, uNose)));
    color = coat(tone, n, shifted, longHair, rim * soft * (1.0 - 0.45 * vAlong));
    if (uSoft > 0.5) alpha = 1.0 - 0.85 * smoothstep(0.5, 1.0, vAlong);
  } else {
    color = coat(texel.rgb, n, t, uKind == 2 ? 0.5 : 0.0, rim);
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
  faceStrands: Readonly<{ array: WebGLVertexArrayObject; count: number }>;
  textures: ReadonlyMap<string, WebGLTexture>;
  bones: WebGLTexture;
  joints: number;
  eyes: readonly [EyeFrame, EyeFrame];
}>;

// The body paints the face on its skin; everything else uses the plain program.
type Programs = Readonly<{ body: WebGLProgram; other: WebGLProgram }>;

export class ModelCatRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private programs: Programs | null = null;
  private program: WebGLProgram | null = null;
  private readonly uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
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
      this.programs = null;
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
    const { parts, strands, faceStrands, textures, bones, joints, eyes } = this.loaded;
    const programs = this.programs!;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bones);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, joints, gl.RGBA, gl.FLOAT, job.bones);
    gl.activeTexture(gl.TEXTURE0);
    // Uniform matrices are column-major.
    const v = job.view;
    const view = [v[0]!, v[3]!, v[6]!, v[1]!, v[4]!, v[7]!, v[2]!, v[5]!, v[8]!];
    // Toward the viewer (the view's third row), in the head's rest frame.
    const head = asset.joints.indexOf("spine.006") * 12;
    const gaze = [0, 1, 2].map((column) =>
      [0, 1, 2].reduce((sum, row) => sum + job.bones[head + row * 4 + column]! * v[6 + row]!, 0),
    ) as [number, number, number];
    // Strands a couple of pixels wide at the root, a little wider when small to
    // stay solid; combed streaks a few pixels, at any size.
    const pixels = (MODEL_CAT_SCALE * width) / 30;
    for (const program of [programs.other, programs.body]) {
      this.use(program);
      gl.uniform1i(this.at("uBones"), 1);
      gl.uniform1i(this.at("uTexture"), 0);
      gl.uniformMatrix3fv(this.at("uView"), false, view);
      gl.uniform3f(this.at("uFrame"), MODEL_CAT_SCALE, GROUND_Y, 0.9);
      gl.uniform1f(this.at("uSit"), job.sit);
      gl.uniform1f(this.at("uLick"), job.lick);
      gl.uniform1f(this.at("uFurMax"), asset.furMax);
      gl.uniform3f(this.at("uNose"), ...asset.nose);
      gl.uniform3fv(this.at("uEyeO[0]"), eyes.flatMap((eye) => eye.centre));
      gl.uniform3fv(this.at("uEyeR[0]"), eyes.flatMap((eye) => eye.right));
      gl.uniform3fv(this.at("uEyeT[0]"), eyes.flatMap((eye) => eye.up));
      gl.uniform3fv(this.at("uEyeN[0]"), eyes.flatMap((eye) => eye.front));
      gl.uniform1f(this.at("uEyeHalf"), eyes[0].half);
      gl.uniform4f(this.at("uLid"), eyes[0].half, EYE_SHAPE.ratio, irisHeight(EYE_SHAPE), job.eyes);
      gl.uniform3f(this.at("uGaze"), ...gaze);
      gl.uniform3fv(this.at("uTrail[0]"), job.fur.subarray(0, 24));
      gl.uniform3fv(this.at("uTail"), job.fur.subarray(24, 27));
      gl.uniform1f(this.at("uWidth"), (0.9 + 0.3 * job.shade) / pixels);
      gl.uniform1f(this.at("uStreaks"), pixels / 2.6);
      gl.uniform1f(this.at("uShade"), job.shade);
    }

    const set = (kind: number, strand: number, puff = 0, dye: readonly number[] = job.dye): void => {
      gl.uniform1i(this.at("uKind"), kind);
      gl.uniform1f(this.at("uStrand"), strand);
      gl.uniform1f(this.at("uPuff"), puff);
      gl.uniform3f(this.at("uDye"), dye[0]!, dye[1]!, dye[2]!);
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
      // Whiskers and the tongue keep their own colours.
      const undyed = name === "whiskers" || name === "tongue";
      set(kind, 0, name === "body" ? PUFF : 0, undyed ? [1, 1, 1] : job.dye);
      bind(part);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
    };

    gl.disable(gl.BLEND);
    this.use(programs.body);
    draw("body", 0, "skin");
    this.use(programs.other);
    draw("ears", 2, null);
    draw("tongue", 1, "tongue");
    draw("whiskers", 2, null);
    // The coat: the root halves of the strands opaque, so it never looks
    // glassy, then their outer halves fading out softly over it. The face and
    // ear strands, all of them, follow the body's.
    gl.bindTexture(gl.TEXTURE_2D, textures.get("skin")!);
    set(6, 1, PUFF);
    gl.uniform1f(this.at("uPositionScale"), 1);
    gl.uniform1f(this.at("uMorphScale"), 1);
    const coats = [
      [strands, Math.min(strands.count, strandsFor(width * height))],
      [faceStrands, faceStrands.count],
    ] as const;
    const grow = (soft: boolean): void => {
      gl.uniform1f(this.at("uSoft"), soft ? 1 : 0);
      for (const [coat, hairs] of coats) {
        gl.bindVertexArray(coat.array);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, soft ? 2 : 0, soft ? 3 : 4, hairs);
      }
    };
    grow(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    grow(true);
    gl.uniform1f(this.at("uSoft"), 0);
    gl.bindVertexArray(null);
    return this.canvas;
  }

  private use(program: WebGLProgram): void {
    this.program = program;
    this.gl!.useProgram(program);
  }

  private at(name: string): WebGLUniformLocation | null {
    const program = this.program!;
    let cache = this.uniforms.get(program);
    if (cache === undefined) this.uniforms.set(program, (cache = new Map()));
    if (!cache.has(name)) {
      cache.set(name, this.gl!.getUniformLocation(program, name));
    }
    return cache.get(name)!;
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
    this.programs = { body: compile(gl, "#define FACE\n"), other: compile(gl, "") };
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
    const parts = new Map(asset.meshes.map((mesh) => [mesh.name, upload(gl, mesh)] as const));
    const body = asset.meshes.find((mesh) => mesh.name === "body")!;
    const eyes = eyeFrames(asset.eyes, EYE_SHAPE);
    const face = { nose: asset.nose, eyes, shape: EYE_SHAPE };
    const strands = uploadStrands(gl, growStrands(body, asset.joints, asset.furMax, face));
    const faceStrands = uploadStrands(gl, growFaceStrands(body, asset.joints, face));
    this.asset = asset;
    this.loaded = { parts, strands, faceStrands, textures, bones, joints, eyes };
    return true;
  }
}

function buffer(gl: WebGL2RenderingContext, data: ArrayBufferView): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
}

function upload(gl: WebGL2RenderingContext, mesh: ModelMesh): Part {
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

function compile(gl: WebGL2RenderingContext, defines: string): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT.replace("\n", `\n${defines}`)],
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
