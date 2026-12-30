// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Builds the compact model-cat asset from the Sketchfab GLB of "Cat named
// Maggie" (ChamberSu1996, CC BY 4.0).
//
// Usage: node build-model-cat.mjs <maggie.glb> <textures-dir> <out.bin>
//
// <textures-dir> holds the WebP files made by convert-textures.py.
// MODEL_SHA256, when set, checks the source file first.

import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { readGlb, worldMatrix, compose, multiply, apply } from "./glb.mjs";
import { invert } from "./mat.mjs";
import { mat3, polar, quatFromMat3, mat3FromQuat, inverse3, vec3, fitRigid } from "./linear.mjs";

const [source, textureDir, output] = process.argv.slice(2);
const EXPECTED_SHA256 = process.env.MODEL_SHA256 ?? "";
const bytes = readFileSync(source);
const sha256 = createHash("sha256").update(bytes).digest("hex");
if (EXPECTED_SHA256 && sha256 !== EXPECTED_SHA256) throw new Error(`unexpected source file ${sha256}`);

const { gltf, accessor, parent } = readGlb(source);
const skin = gltf.skins[0];
const inverseBind = accessor(skin.inverseBindMatrices);
const meshIndex = (name) => {
  const i = gltf.meshes.findIndex((m) => m.name === name);
  if (i < 0) throw new Error(`missing mesh ${name}`);
  return i;
};
const nodeOfMesh = (mesh) => gltf.nodes.findIndex((n) => n.mesh === mesh);
const prim = (mesh) => gltf.meshes[mesh].primitives[0];

// --- Model space ------------------------------------------------------------
// At bind the skinning matrices are the armature's uniform scale; the raw mesh
// is y-up facing +z. Model space is +x forward, y up, paws on y = 0.
const meshWorld = worldMatrix(gltf, parent, nodeOfMesh(meshIndex("CatFurLayer0_CatFurLayer0_0")), new Map());
const scale = Math.hypot(meshWorld[0], meshWorld[1], meshWorld[2]);
const TURN = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1];
const K = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1];
const bodyMesh = meshIndex("CatFurLayer0_CatFurLayer0_0");
let minY = Infinity;
const rawBody = accessor(prim(bodyMesh).attributes.POSITION);
for (let i = 0; i < rawBody.count; i += 1) minY = Math.min(minY, apply(multiply(TURN, K), rawBody.at(i))[1]);
const LIFT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -minY, 0, 1];
const N = multiply(LIFT, TURN);
const BIND = multiply(N, K);
const BIND_INVERSE = invert(BIND);

// --- Meshes -----------------------------------------------------------------
const MESHES = [
  { name: "body", source: "CatFurLayer0_CatFurLayer0_0", sitting: "Cat Fur Layer.000_MaggieKittyMode.001_0", texture: "skin" },
  { name: "ears", source: "EarFur_BrowAndBreadAndEarFur_0", color: [0.95, 0.89, 0.88] },
  { name: "whiskers", source: "BrowAndBread_BrowAndBreadAndEarFur_0", color: [0.76, 0.74, 0.72] },
  { name: "tongue", source: "Mouth_Touge_0", sitting: "Mouth.002_Touge_0", texture: "tongue" },
  // The artist's eyeballs and irises, sitting in the head's eye openings.
  { name: "eyeballs", source: "EyeBall_EyeBall_0", sitting: "EyeBall.002_EyeBall_0" },
  { name: "iris", source: "EyeBall_CatIris_0", sitting: "EyeBall.002_CatIris_0" },
];

// Joints used by any included mesh, and their names.
const jointName = skin.joints.map((j) => gltf.nodes[j].name.replace(/^DEF-/, "").replace(/_\d+$/, ""));
const used = new Set();
for (const m of MESHES) {
  const p = prim(meshIndex(m.source));
  const joints = accessor(p.attributes.JOINTS_0);
  const weights = accessor(p.attributes.WEIGHTS_0);
  for (let i = 0; i < joints.count; i += 1) joints.at(i).forEach((j, c) => weights.at(i)[c] > 0.004 && used.add(j));
}

function parentName(name) {
  const side = name.match(/\.(L|R)(\.001)?$/)?.[1];
  let match;
  if ((match = name.match(/^spine(?:\.00(\d))?$/))) return match[1] === undefined ? null : match[1] === "1" ? "spine" : `spine.00${match[1] - 1}`;
  if ((match = name.match(/^tail\.00(\d)$/))) return match[1] === "1" ? "spine" : `tail.00${match[1] - 1}`;
  if (name === "belly.C") return "spine.002";
  if (name === "Breast.C") return "spine.003";
  if (name === "pelvis.C" || /^pelvis\.(L|R)$/.test(name)) return "spine";
  if (name.startsWith("shoulder.")) return "spine.003";
  if (/^upper_arm\.[LR]$/.test(name)) return `shoulder.${side}`;
  if (/^upper_arm\.[LR]\.001$/.test(name)) return `upper_arm.${side}`;
  if (/^forearm\.[LR]$/.test(name)) return `upper_arm.${side}.001`;
  if (/^forearm\.[LR]\.001$/.test(name)) return `forearm.${side}`;
  if (/^hand\.[LR]$/.test(name)) return `forearm.${side}.001`;
  if (/^hand\.[LR]\.001$/.test(name)) return `hand.${side}`;
  if (/^f_toe\.[LR]$/.test(name)) return `hand.${side}.001`;
  if (/^thigh\.[LR]$/.test(name)) return "spine";
  if (/^thigh\.[LR]\.001$/.test(name)) return `thigh.${side}`;
  if (/^shin\.[LR]$/.test(name)) return `thigh.${side}.001`;
  if (/^shin\.[LR]\.001$/.test(name)) return `shin.${side}`;
  if (/^foot\.[LR]$/.test(name)) return `shin.${side}.001`;
  if (/^foot\.[LR]\.001$/.test(name)) return `foot.${side}`;
  if (/^r_toe\.[LR]$/.test(name)) return `foot.${side}.001`;
  if ((match = name.match(/^([fr])_palm\.(\d+)\.([LR])(\.001)?$/))) {
    if (match[4]) return `${match[1]}_palm.${match[2]}.${match[3]}`;
    return match[1] === "f" ? `hand.${match[3]}.001` : `foot.${match[3]}.001`;
  }
  if ((match = name.match(/^([fr])_(index|middle|ring|pinky)\.00([12])\.([LR])$/))) {
    return match[3] === "1" ? `${match[1]}_toe.${match[4]}` : `${match[1]}_${match[2]}.001.${match[4]}`;
  }
  return "spine.006";
}

// Compact joint list, parents before children, with every chain link present.
const byName = new Map(jointName.map((name, j) => [name, j]));
const order = [];
const seen = new Set();
const visit = (j) => {
  if (seen.has(j)) return;
  const up = parentName(jointName[j]);
  if (up !== null) {
    if (!byName.has(up)) throw new Error(`no joint ${up} for ${jointName[j]}`);
    visit(byName.get(up));
  }
  seen.add(j);
  order.push(j);
};
[...used].forEach(visit);
if (order.length > 255) throw new Error("too many joints");
let names = order.map((j) => jointName[j]);
const compact = new Map(order.map((j, i) => [j, i]));
const parentsOf = (list) => list.map((name) => {
  const up = parentName(name);
  return up === null ? -1 : list.indexOf(up);
});
let heads = order.map((j) => apply(multiply(BIND, invert(Array.from(inverseBind.at(j)))), [0, 0, 0]));

// --- Vertex data ------------------------------------------------------------
const normalMatrix = mat3(TURN);
function vertices(mesh) {
  const p = prim(meshIndex(mesh));
  const position = accessor(p.attributes.POSITION);
  const normal = accessor(p.attributes.NORMAL);
  const uv = p.attributes.TEXCOORD_0 === undefined ? null : accessor(p.attributes.TEXCOORD_0);
  const joints = accessor(p.attributes.JOINTS_0);
  const weights = accessor(p.attributes.WEIGHTS_0);
  return Array.from({ length: position.count }, (_, i) => {
    const pairs = joints.at(i).map((j, c) => [j, weights.at(i)[c]]).filter(([, w]) => w > 0.004);
    const total = pairs.reduce((s, [, w]) => s + w, 0);
    return {
      p: apply(BIND, position.at(i)),
      n: vec3(normalMatrix, normal.at(i)),
      uv: uv === null ? [0, 0] : uv.at(i),
      joints: pairs.map(([j, w]) => [compact.get(j), w / total]),
    };
  });
}
const indicesOf = (mesh) => Array.from(accessor(prim(meshIndex(mesh)).indices).array);
const meshes = MESHES.map((m) => ({ ...m, vertices: vertices(m.source), indices: indicesOf(m.source) }));
// Brow hairs grow above the lids, not on them: a blink leaves them on the head.
for (const v of meshes.find((m) => m.name === "whiskers").vertices) {
  v.joints = v.joints.map(([j, w]) => [names[j].startsWith("lid.") ? names.indexOf("spine.006") : j, w]);
}

// --- A finer tail -----------------------------------------------------------
// Four bones carry whole stretches of the tail rigidly, so it bent like a
// chain of sticks. Nine joints with linear weights along it bend in a curve;
// their motion is interpolated from the artist's four.
const TAIL_JOINTS = 9;
const oldTail = [1, 2, 3, 4].map((k) => names.indexOf(`tail.00${k}`));
const tailHeads = oldTail.map((j) => heads[j]);
const tailPath = [...tailHeads, tailHeads[3].map((c, k) => 2 * c - tailHeads[2][k])];
const lengths = tailPath.slice(1).map((p, i) => Math.hypot(...p.map((c, k) => c - tailPath[i][k])));
const tailLength = lengths.reduce((s, l) => s + l, 0);
const pointAlong = (s) => {
  let d = s * tailLength;
  let i = 0;
  while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
  return tailPath[i].map((c, k) => c + (tailPath[i + 1][k] - c) * (d / lengths[i]));
};
const kept = names.map((_, j) => j).filter((j) => !oldTail.includes(j));
const remap = new Map(kept.map((j, i) => [j, i]));
for (const mesh of meshes) {
  for (const v of mesh.vertices) {
    const pairs = v.joints.filter(([j]) => !oldTail.includes(j)).map(([j, w]) => [remap.get(j), w]);
    const onTail = v.joints.reduce((s, [j, w]) => s + (oldTail.includes(j) ? w : 0), 0);
    if (onTail > 0) {
      // The tail lies straight back along -x at bind.
      const s = Math.min(1, Math.max(0, (tailPath[0][0] - v.p[0]) / (tailPath[0][0] - tailPath[4][0])));
      const c = Math.min(TAIL_JOINTS - 1, Math.max(0, s * TAIL_JOINTS - 0.5));
      const i = Math.floor(c);
      const f = c - i;
      pairs.push([kept.length + i, onTail * (1 - f)]);
      if (f > 0) pairs.push([kept.length + i + 1, onTail * f]);
    }
    pairs.sort((a, b) => b[1] - a[1]);
    const top = pairs.slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0);
    v.joints = top.map(([j, w]) => [j, w / sum]);
  }
}
// Each new joint's skinning matrix, from the old segments around its middle.
const tailBlend = Array.from({ length: TAIL_JOINTS }, (_, i) => {
  const s = ((i + 0.5) / TAIL_JOINTS) * tailLength;
  let start = 0;
  let segment = 0;
  while (segment < 3 && s > start + lengths[segment]) start += lengths[segment++];
  const at = segment + (s - start) / lengths[segment] - 0.5;
  const low = Math.min(3, Math.max(0, Math.floor(at)));
  return [oldTail[low], oldTail[Math.min(3, low + 1)], Math.min(1, Math.max(0, at - low))];
});
const refine = (matrices) => [
  ...kept.map((j) => matrices[j]),
  ...tailBlend.map(([a, b, f]) => matrices[a].map((v, k) => v * (1 - f) + matrices[b][k] * f)),
];
names = [...kept.map((j) => names[j]), ...Array.from({ length: TAIL_JOINTS }, (_, i) => `tail.00${i + 1}`)];
heads = [...kept.map((j) => heads[j]), ...Array.from({ length: TAIL_JOINTS }, (_, i) => pointAlong(i / TAIL_JOINTS))];
const parents = parentsOf(names);

// --- Poses ------------------------------------------------------------------
const matrixToPose = (d, head) => {
  const { r, s } = polar(mat3(d));
  return {
    q: quatFromMat3(r),
    p: apply(d, head),
    // Symmetric stretch: xx yy zz xy xz yz.
    s: [s[0], s[4], s[8], (s[1] + s[3]) / 2, (s[2] + s[6]) / 2, (s[5] + s[7]) / 2],
  };
};
const poseMatrix = ({ q, p, s }, head) => {
  const r = mat3FromQuat(q);
  const stretch = [s[0], s[3], s[4], s[3], s[1], s[5], s[4], s[5], s[2]];
  const m = [0, 1, 2].flatMap((c) => [0, 1, 2].map((row) => r[row] * stretch[c * 3] + r[3 + row] * stretch[c * 3 + 1] + r[6 + row] * stretch[c * 3 + 2]));
  const moved = vec3(m, head);
  return [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, p[0] - moved[0], p[1] - moved[1], p[2] - moved[2], 1];
};

// The artist's walk cycle, sampled evenly. Channels replace node TRS.
const WALK_FRAMES = 30;
const animation = gltf.animations[0];
const channels = animation.channels.map((channel) => ({
  node: channel.target.node,
  path: channel.target.path,
  times: accessor(animation.samplers[channel.sampler].input).array,
  values: accessor(animation.samplers[channel.sampler].output),
}));
const duration = Math.max(...channels.map((c) => c.times.at(-1)));
function sample({ times, values, path }, t) {
  let i = 0;
  while (i < times.length - 2 && times[i + 1] < t) i += 1;
  const span = times[i + 1] - times[i] || 1;
  const a = Math.min(1, Math.max(0, (t - times[i]) / span));
  const from = values.at(i), to = values.at(Math.min(i + 1, values.count - 1));
  if (path === "rotation") {
    const sign = from.reduce((s, v, k) => s + v * to[k], 0) < 0 ? -1 : 1;
    const q = from.map((v, k) => v + (sign * to[k] - v) * a);
    const n = Math.hypot(...q);
    return q.map((v) => v / n);
  }
  return from.map((v, k) => v + (to[k] - v) * a);
}
function posedMatrices(t) {
  const nodes = gltf.nodes.map((n) => ({ ...n }));
  for (const channel of channels) {
    const node = nodes[channel.node];
    delete node.matrix;
    node[channel.path] = sample(channel, t);
  }
  const posed = { ...gltf, nodes };
  const cache = new Map();
  return order.map((j) => multiply(multiply(N, multiply(worldMatrix(posed, parent, skin.joints[j], cache), Array.from(inverseBind.at(j)))), BIND_INVERSE));
}
const walk = Array.from({ length: WALK_FRAMES }, (_, f) => refine(posedMatrices((f / WALK_FRAMES) * duration)).map((d, i) => matrixToPose(d, heads[i])));
// Make neighbouring quaternions agree in sign so they blend the short way.
for (let f = 1; f < WALK_FRAMES; f += 1) {
  walk[f].forEach((pose, i) => {
    if (pose.q.reduce((s, v, k) => s + v * walk[f - 1][i].q[k], 0) < 0) pose.q = pose.q.map((v) => -v);
  });
}

// The clip eases each paw into and out of its stance. Under a body moving at a
// steady speed that reads as sliding, so every stance is retargeted to the
// walk's mean speed by swinging the whole leg from its hip or shoulder.
const LEG_CHAINS = [["f_toe.L", "upper_arm.L"], ["f_toe.R", "upper_arm.R"], ["r_toe.L", "thigh.L"], ["r_toe.R", "thigh.R"]];
const below = (root) => names.map((_, j) => j).filter((j) => {
  for (let k = j; k >= 0; k = parents[k]) if (k === root) return true;
  return false;
});
const smoothStep = (t) => t * t * (3 - 2 * t);
const turnedZ = (angle, [x, y, z]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z];
const stances = LEG_CHAINS.map(([paw, root]) => {
  const j = names.indexOf(paw);
  const low = Math.min(...walk.map((f) => f[j].p[1]));
  const contact = Array.from({ length: WALK_FRAMES }, (_, f) =>
    walk[f][j].p[1] < low + 0.012 && walk[(f + 1) % WALK_FRAMES][j].p[0] < walk[(f + WALK_FRAMES - 1) % WALK_FRAMES][j].p[0]);
  let best = { start: 0, length: 0 };
  for (let start = 0; start < WALK_FRAMES; start += 1) {
    let length = 0;
    while (length < WALK_FRAMES && contact[(start + length) % WALK_FRAMES]) length += 1;
    if (length > best.length) best = { start, length };
  }
  return { paw: j, root: names.indexOf(root), ...best };
});
const at = (leg, i) => walk[(leg.start + i) % WALK_FRAMES][leg.paw].p[0];
const perFrame = stances.reduce((s, leg) => s + at(leg, 0) - at(leg, leg.length - 1), 0) / stances.reduce((s, leg) => s + leg.length - 1, 0);
for (const leg of stances) {
  const centre = Array.from({ length: leg.length }, (_, i) => at(leg, i)).reduce((s, x) => s + x, 0) / leg.length;
  const shiftAt = (i) => centre + perFrame * ((leg.length - 1) / 2 - i) - at(leg, i);
  const first = shiftAt(0), last = shiftAt(leg.length - 1);
  const shifts = Array.from({ length: WALK_FRAMES }, (_, i) => {
    if (i < leg.length) return shiftAt(i);
    const w = smoothStep((i - leg.length + 1) / (WALK_FRAMES - leg.length + 1));
    return last * (1 - w) + first * w;
  });
  const chain = below(leg.root);
  shifts.forEach((dx, i) => {
    const frame = walk[(leg.start + i) % WALK_FRAMES];
    const pivot = frame[leg.root].p;
    const angle = dx / Math.max(0.05, pivot[1] - frame[leg.paw].p[1]);
    const turn = [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
    for (const j of chain) {
      const pose = frame[j];
      const moved = turnedZ(angle, pose.p.map((c, k) => c - pivot[k]));
      pose.p = moved.map((c, k) => c + pivot[k]);
      const [ax, ay, az, aw] = turn, [bx, by, bz, bw] = pose.q;
      pose.q = [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
    }
  });
}
const walkInfo = {
  stride: perFrame * WALK_FRAMES,
  duty: stances.reduce((s, leg) => s + leg.length, 0) / (stances.length * WALK_FRAMES),
  seconds: duration,
};

// --- The sitting copy ------------------------------------------------------
// The artist's sitting cat shares vertex order with the rigged one, so its
// pose can be transferred to the bones.
const sitSource = meshes.filter((m) => m.sitting);
const rawTargets = new Map(sitSource.map((m) => {
  const node = nodeOfMesh(meshIndex(m.sitting));
  const world = multiply(TURN, worldMatrix(gltf, parent, node, new Map()));
  const position = accessor(prim(meshIndex(m.sitting)).attributes.POSITION);
  if (position.count !== m.vertices.length) throw new Error(`sitting ${m.name} has a different shape`);
  return [m.name, Array.from({ length: position.count }, (_, i) => apply(world, position.at(i)))];
}));
// Turn the sitting cat so its torso's left and right line up with z, then put
// its midline on z = 0, its lowest point on the ground and its planted front
// paw where the standing paw is.
const body = meshes[0];
const sitBody = rawTargets.get("body");
const sideMean = (sign) => {
  const sum = [0, 0, 0];
  let n = 0;
  body.vertices.forEach((v, i) => {
    if (v.p[0] > -0.2 && v.p[0] < 0.08 && sign * v.p[2] > 0.02) {
      sitBody[i].forEach((c, k) => (sum[k] += c));
      n += 1;
    }
  });
  return sum.map((v) => v / n);
};
const left = sideMean(-1), right = sideMean(1);
const yaw = Math.atan2(right[0] - left[0], right[2] - left[2]);
const unyaw = compose([0, 0, 0], [0, Math.sin(-yaw / 2), 0, Math.cos(-yaw / 2)]);
const turned = new Map([...rawTargets].map(([k, list]) => [k, list.map((p) => apply(unyaw, p))]));
const pawVertices = (side) => body.vertices.map((v, i) => [v, i]).filter(([v]) => v.joints.some(([j, w]) => w > 0.5 && new RegExp(`^(hand|f_toe|f_palm|f_index|f_middle|f_ring|f_pinky)[^.]*\\.?.*${side}`).test(names[j])));
const centroid = (list) => [0, 1, 2].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
const paws = Object.fromEntries(["L", "R"].map((side) => {
  const ids = pawVertices(side).map(([, i]) => i);
  return [side, { bind: centroid(ids.map((i) => body.vertices[i].p)), sit: centroid(ids.map((i) => turned.get("body")[i])) }];
}));
const planted = paws.L.sit[1] < paws.R.sit[1] ? "L" : "R";
const raised = planted === "L" ? "R" : "L";
const midline = (left[0] * Math.sin(yaw) + left[2] * Math.cos(yaw) + right[0] * Math.sin(yaw) + right[2] * Math.cos(yaw)) / 2;
const floor = Math.min(...turned.get("body").map((p) => p[1]));
const shift = [paws[planted].bind[0] - paws[planted].sit[0], -floor, -midline];
const targets = new Map([...turned].map(([k, list]) => [k, list.map((p) => p.map((c, i) => c + shift[i]))]));

// Fit one rigid transform per joint (skinning decomposition).
const identityMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const samples = names.map(() => []);
sitSource.forEach((m) => {
  const target = targets.get(m.name);
  m.vertices.forEach((v, i) => v.joints.forEach(([j, w]) => w > 0.02 && samples[j].push({ v, t: target[i], w })));
});
const strong = samples.map((list) => list.reduce((s, x) => s + x.w * x.w, 0) > 0.6 && list.length >= 6);
const sitMatrices = names.map(() => identityMatrix);
const rigidMatrix = ({ r, t }) => [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, t[0], t[1], t[2], 1];
const inherit = () => names.forEach((_, j) => !strong[j] && parents[j] >= 0 && (sitMatrices[j] = sitMatrices[parents[j]]));
names.forEach((_, j) => {
  if (strong[j]) sitMatrices[j] = rigidMatrix(fitRigid(samples[j].map((x) => x.v.p), samples[j].map((x) => x.t), samples[j].map((x) => x.w * x.w)));
});
inherit();
for (let pass = 0; pass < 10; pass += 1) {
  names.forEach((_, j) => {
    if (!strong[j]) return;
    const xs = [], ys = [], ws = [];
    for (const { v, t, w } of samples[j]) {
      if (w < 0.05) continue;
      const rest = t.slice();
      for (const [k, weight] of v.joints) {
        if (k === j) continue;
        const moved = apply(sitMatrices[k], v.p);
        for (let c = 0; c < 3; c += 1) rest[c] -= weight * moved[c];
      }
      xs.push(v.p);
      ys.push(rest.map((c) => c / w));
      ws.push(w * w);
    }
    if (ws.length >= 4) sitMatrices[j] = rigidMatrix(fitRigid(xs, ys, ws));
  });
  inherit();
}

// --- A calm sit beside the artist's paw-licking pose ------------------------
const inSubtree = (j, root) => {
  for (let k = j; k >= 0; k = parents[k]) if (k === root) return true;
  return false;
};
const headRoot = names.indexOf("spine.006");
const raisedRoot = names.indexOf(`shoulder.${raised}`);
const mirrorZ = (m) => m.map((v, i) => ([2, 6, 8, 9, 14].includes(i) ? -v : v));
const calm = sitMatrices.slice();
names.forEach((name, j) => {
  if (!inSubtree(j, raisedRoot)) return;
  const twin = names.indexOf(name.replace(new RegExp(`\\.${raised}(\\.001)?$`), `.${planted}$1`));
  if (twin < 0) throw new Error(`no mirror for ${name}`);
  calm[j] = mirrorZ(sitMatrices[twin]);
});
// Level the head, nose slightly down, and ease the neck from the chest to it.
const chest = names.indexOf("spine.003");
const neck = ["spine.004", "spine.005"].map((n) => names.indexOf(n));
const chestQ = matrixToPose(sitMatrices[chest], heads[chest]).q;
const headQ = [0, 0, Math.sin(-0.06), Math.cos(-0.06)];
const slerp = (a, b, t) => {
  let dot = a.reduce((s, v, k) => s + v * b[k], 0);
  const sign = dot < 0 ? -1 : 1;
  dot *= sign;
  const angle = Math.acos(Math.min(1, dot));
  if (angle < 1e-4) return a.slice();
  const wa = Math.sin((1 - t) * angle) / Math.sin(angle), wb = (sign * Math.sin(t * angle)) / Math.sin(angle);
  return a.map((v, k) => v * wa + b[k] * wb);
};
const about = (q, pivotBind, pivotPosed) => poseMatrix({ q, p: pivotPosed, s: [1, 1, 1, 0, 0, 0] }, pivotBind);
let previous = sitMatrices[chest];
neck.forEach((j, step) => {
  calm[j] = about(slerp(chestQ, headQ, (step + 1) / 3), heads[j], apply(previous, heads[j]));
  previous = calm[j];
});
const headMatrix = about(headQ, heads[headRoot], apply(previous, heads[headRoot]));
names.forEach((_, j) => inSubtree(j, headRoot) && (calm[j] = headMatrix));

const calmPose = calm.map((d, i) => matrixToPose(d, heads[i]));
const lickPose = sitMatrices.map((d, i) => matrixToPose(d, heads[i]));

// What the bones cannot express goes into a per-vertex correction in bind
// space; the head and raised leg only need it while licking.
const lickJoints = names.map((_, j) => inSubtree(j, raisedRoot) || inSubtree(j, neck[0]));
let worstResidual = 0, meanResidual = 0, count = 0;
for (const m of meshes) {
  const target = targets.get(m.name);
  m.morph = m.vertices.map((v, i) => {
    if (target === undefined) return [0, 0, 0];
    const blend = new Array(16).fill(0);
    for (const [j, w] of v.joints) sitMatrices[j].forEach((x, k) => (blend[k] += w * x));
    const error = apply(blend, v.p).map((c, k) => target[i][k] - c);
    worstResidual = Math.max(worstResidual, Math.hypot(...error));
    meanResidual += Math.hypot(...error);
    count += 1;
    const inverse = inverse3(mat3(blend));
    return vec3(inverse, error);
  });
  m.lick = m.vertices.map((v) => v.joints.reduce((s, [j, w]) => s + (lickJoints[j] ? w : 0), 0));
}

// --- Proportions ------------------------------------------------------------
// The source cat is slim, small-headed and long-tailed, which reads as gaunt at
// companion size. After every pose is fitted, the trunk and legs are made
// fuller, the head larger and the tail shorter and thicker, in bind space, with
// the posed joint positions and sit corrections moved to match.
const SHAPE = {
  head: 1.26,
  // Trunk depth below and above its axis, and width.
  belly: 0.32,
  back: 0.07,
  flank: 0.18,
  axis: 0.255,
  legs: 0.16,
  tail: 0.62,
  // The plume's core; its fur does the rest.
  tailGirth: 1.35,
};
const TRUNK = /^(spine(\.00[123])?|belly\.C|Breast\.C|pelvis(\.(L|R|C))?)$/;
const HIPS = /^(shoulder\.[LR]|thigh\.[LR])$/;
const LEG = /^(upper_arm|forearm|hand|thigh|shin|foot|f_toe|r_toe)\.[LR](\.001)?$/;
const headJoints = names.map((_, j) => inSubtree(j, headRoot));
const tailJoints = names.map((name) => name.startsWith("tail."));
const headPivot = heads[headRoot];
const tailBase = heads[names.indexOf("tail.001")];
const boneEnd = names.map((_, j) => {
  const child = names.findIndex((_name, k) => parents[k] === j);
  return child < 0 ? heads[j] : heads[child];
});
const offAxis = (p, j) => {
  const a = heads[j];
  const d = boneEnd[j].map((c, k) => c - a[k]);
  const t = Math.min(1, Math.max(0, p.reduce((s, c, k) => s + (c - a[k]) * d[k], 0) / Math.max(1e-9, d.reduce((s, c) => s + c * c, 0))));
  return p.map((c, k) => c - (a[k] + d[k] * t));
};
const weightOf = (v, test) => v.joints.reduce((s, [j, w]) => s + (test(j) ? w : 0), 0);
function reshape(v) {
  const head = weightOf(v, (j) => headJoints[j]);
  const tail = weightOf(v, (j) => tailJoints[j]);
  const trunk = weightOf(v, (j) => TRUNK.test(names[j])) + 0.5 * weightOf(v, (j) => HIPS.test(names[j]));
  let p = v.p.slice();
  for (const [j, w] of v.joints) {
    if (LEG.test(names[j])) p = p.map((c, k) => c + w * SHAPE.legs * offAxis(v.p, j)[k]);
    if (tailJoints[j]) p = p.map((c, k) => c + w * (SHAPE.tailGirth - 1) * offAxis(v.p, j)[k]);
  }
  const depth = 1 + trunk * (v.p[1] < SHAPE.axis ? SHAPE.belly : SHAPE.back);
  const width = 1 + trunk * SHAPE.flank;
  p[1] = SHAPE.axis + (p[1] - SHAPE.axis) * depth;
  p[2] *= width;
  const grow = 1 + head * (SHAPE.head - 1);
  p = p.map((c, k) => c + head * (SHAPE.head - 1) * (v.p[k] - headPivot[k]));
  const length = 1 - tail * (1 - SHAPE.tail);
  p[0] = tailBase[0] + (p[0] - tailBase[0]) * length;
  // The local stretch, for the normals and the sit correction.
  return { p, stretch: [grow * length, grow * depth, grow * width], tail };
}
for (const m of meshes) {
  m.vertices.forEach((v, i) => {
    const { p, stretch, tail } = reshape(v);
    v.p = p;
    v.n = v.n.map((c, k) => c / stretch[k]);
    // The runtime lays the tail out itself.
    m.morph[i] = m.morph[i].map((c, k) => c * stretch[k] * (1 - tail));
  });
}
const headOut = (p, root) => p.map((c, k) => root[k] + (c - root[k]) * SHAPE.head);
for (const poses of [...walk, calmPose, lickPose]) {
  const root = poses[headRoot].p.slice();
  poses.forEach((pose, j) => {
    if (headJoints[j] && j !== headRoot) pose.p = headOut(pose.p, root);
  });
}
heads = heads.map((h, j) => {
  if (headJoints[j]) return headOut(h, headPivot);
  if (tailJoints[j]) return [tailBase[0] + (h[0] - tailBase[0]) * SHAPE.tail, h[1], h[2]];
  return h;
});

// --- Long fur ---------------------------------------------------------------
// A Maine Coon coat: how long the fur grows at each vertex, in model units, from
// where on the body it sits.
const FUR_MAX = 0.064;
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((c) => c / length);
};
const tailEnd = Math.min(...meshes[0].vertices.map((v) => v.p[0]));
const tailRoot = heads[names.indexOf("tail.001")][0];
// Palm and toe joints, which count as the lower leg.
const PAW = /^[fr]_(palm|ring|middle|pinky|index|toe)\./;
function coat(v) {
  const on = (pattern) => weightOf(v, (j) => pattern.test(names[j]));
  const head = weightOf(v, (j) => headJoints[j]);
  const tail = weightOf(v, (j) => tailJoints[j]);
  const neck = on(/^spine\.00[45]$/);
  const thigh = on(/^thigh\./);
  const lower = on(/^(shin|foot|forearm|hand)\./) + on(PAW);
  const upper = on(/^(shoulder|upper_arm)/);
  const trunk = Math.max(0, 1 - head - tail - neck - thigh - lower - upper);
  const [x, y, z] = v.p;
  const [nx, ny] = unit(v.n);
  const under = smoothstep(0.1, 0.8, -ny);
  // The ruff covers the front and underside ahead of the shoulders.
  const ruff = smoothstep(0.06, 0.16, x) * smoothstep(-0.2, 0.55, nx * 0.6 - ny * 0.8);
  // Fur trails behind the thighs as britches, not over the top of the rump.
  const behind = smoothstep(-0.11, -0.17, x) * (1 - smoothstep(0.2, 0.7, ny));
  // Chops below and beside the eyes; the face itself stays short.
  const chop = smoothstep(0.02, 0.04, Math.abs(z)) * smoothstep(0.3, 0.265, y) * smoothstep(0.318, 0.29, x);
  const face = smoothstep(0.285, 0.305, x);
  const along = Math.min(1, Math.max(0, (tailRoot - x) / (tailRoot - tailEnd)));
  const length =
    trunk * lerp(lerp(0.016, 0.028, under), 0.054, ruff) +
    neck * lerp(0.034, 0.055, Math.max(under, ruff)) +
    tail * (0.042 + 0.022 * Math.sin(Math.PI * Math.min(1, along * 0.85 + 0.12))) +
    thigh * lerp(0.016, 0.044, behind) +
    upper * 0.016 +
    lower * 0.009 +
    head * lerp(lerp(0.009, 0.006, face), 0.036, chop);
  return Math.min(FUR_MAX, length);
}
// Which way the hair lies at each vertex: back from the nose over the head,
// down the ruff, back along the trunk, down the legs and forward over the paws,
// and out along the tail.
const noseTip = meshes[0].vertices.filter((v) => Math.abs(v.p[2]) < 0.006).reduce((a, b) => (b.p[0] > a.p[0] ? b : a)).p;
function hairFlow(v) {
  const on = (pattern) => weightOf(v, (j) => pattern.test(names[j]));
  const head = weightOf(v, (j) => headJoints[j]);
  const tail = weightOf(v, (j) => tailJoints[j]);
  const neck = on(/^spine\.00[45]$/);
  const legs = on(/^(thigh|shin|foot|upper_arm|forearm|hand)\./) + on(PAW);
  const trunk = Math.max(0, 1 - head - tail - neck - legs);
  const [x, y, z] = v.p;
  const fromNose = unit(v.p.map((c, k) => c - noseTip[k]));
  const britches = smoothstep(-0.11, -0.17, x);
  const paw = 1 - smoothstep(0.012, 0.04, y);
  const leg = unit([-0.2 - 0.6 * britches, -1, 0]);
  const toes = unit([1, -0.3, 0]);
  return unit(
    [0, 1, 2].map(
      (k) =>
        head * fromNose[k] +
        neck * [-0.45, -1, 0.2 * Math.sign(z)][k] +
        trunk * [-1, -0.4, 0][k] +
        legs * lerp(leg[k], toes[k], paw) +
        tail * [-1, 0, 0][k],
    ),
  );
}
{
  const body = meshes.find((m) => m.name === "body");
  body.fur = body.vertices.map(coat);
  // Vertices split at texture seams share a position, so they share a coat,
  // and a few smoothing passes leave no hard edges between regions.
  const ids = new Map();
  const weld = body.vertices.map((v) => {
    const key = v.p.map((c) => Math.round(c * 1e5)).join(",");
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  });
  const near = Array.from({ length: ids.size }, () => new Set());
  for (let t = 0; t < body.indices.length; t += 3) {
    const corners = [0, 1, 2].map((k) => weld[body.indices[t + k]]);
    for (const a of corners) for (const b of corners) if (a !== b) near[a].add(b);
  }
  const smooth = (of, passes) => {
    let values = Array.from({ length: ids.size }, () => null);
    body.vertices.forEach((_v, i) => (values[weld[i]] = of[i]));
    for (let pass = 0; pass < passes; pass += 1) {
      values = values.map((value, i) => {
        if (near[i].size === 0) return value;
        const around = [...near[i]].map((j) => values[j]);
        return value.map((c, k) => (c + around.reduce((s, other) => s + other[k], 0) / around.length) / 2);
      });
    }
    return body.vertices.map((_v, i) => values[weld[i]]);
  };
  // Paws stay neat: short hair there, and none on the pads.
  body.fur = smooth(body.fur.map((length) => [length]), 3).map(([length], i) => {
    const { p, n } = body.vertices[i];
    const pad = p[1] < 0.02 && unit(n)[1] < -0.4;
    return pad ? 0 : length * lerp(0.45, 1, smoothstep(0.012, 0.06, p[1]));
  });
  body.flow = smooth(body.vertices.map(hairFlow), 4).map(unit);
}

// The lynx tips: three tapered strands standing off each ear, bending at the
// tip with the coat.
function lynx() {
  const body = meshes.find((m) => m.name === "body");
  const mesh = { name: "lynx", color: [0.9, 0.89, 0.9], vertices: [], indices: [], morph: [], lick: [], fur: [] };
  for (const side of ["L", "R"]) {
    const ear = names.map((name) => new RegExp(`^ear\\.${side}(\\.|$)`).test(name));
    let tip = 0;
    let best = -Infinity;
    body.vertices.forEach((v, i) => {
      if (weightOf(v, (j) => ear[j]) > 0.5 && v.p[1] > best) [tip, best] = [i, v.p[1]];
    });
    const top = body.vertices[tip];
    const out = Math.sign(top.p[2]);
    const up = unit(top.p.map((c, k) => c - heads[names.indexOf(`ear.${side}`)][k]));
    for (const [lean, length] of [[[0, 0, 0], 0.028], [[0.3, 0, 0.14], 0.019], [[-0.34, 0, 0.18], 0.02]]) {
      const dir = unit(up.map((c, k) => c + lean[k] * (k === 2 ? out : 1)));
      const across = unit([dir[1], -dir[0], 0]);
      const around = unit([
        dir[1] * across[2] - dir[2] * across[1],
        dir[2] * across[0] - dir[0] * across[2],
        dir[0] * across[1] - dir[1] * across[0],
      ]);
      const base = top.p.map((c, k) => c - up[k] * 0.008);
      const start = mesh.vertices.length;
      const push = (p, n, bend) => {
        mesh.vertices.push({ p, n, uv: [0, 0], joints: top.joints });
        mesh.morph.push(body.morph[tip]);
        mesh.lick.push(body.lick[tip]);
        mesh.fur.push(bend);
      };
      const sides = 5;
      for (let i = 0; i < sides; i += 1) {
        const angle = (i / sides) * 2 * Math.PI;
        const radial = across.map((c, k) => c * Math.cos(angle) + around[k] * Math.sin(angle));
        push(base.map((c, k) => c + radial[k] * 0.0055), radial, 0);
      }
      push(base.map((c, k) => c + dir[k] * length), dir, length);
      for (let i = 0; i < sides; i += 1) mesh.indices.push(start + i, start + ((i + 1) % sides), start + sides);
    }
  }
  return mesh;
}
meshes.push(lynx());

// Where the renderer paints the face: the nose tip, and each eyeball as a
// sphere [x, y, z, radius], the cat's right (+z) one first. The irises carry
// where each point lies on its eye, in iris radii across and up.
const IRIS_SPREAD = 1.14;
const noseAt = meshes[0].vertices.filter((v) => Math.abs(v.p[2]) < 0.006).reduce((a, b) => (b.p[0] > a.p[0] ? b : a)).p;
const eyeSpheres = [1, -1].map((side) => {
  const of = (name) => meshes.find((m) => m.name === name).vertices.filter((v) => Math.sign(v.p[2]) === side);
  const iris = of("iris");
  const centre = [0, 1, 2].map((k) => (Math.min(...iris.map((v) => v.p[k])) + Math.max(...iris.map((v) => v.p[k]))) / 2);
  const radius = Math.max(...iris.map((v) => Math.hypot(v.p[1] - centre[1], v.p[2] - centre[2])));
  for (const v of iris) v.uv = [(v.p[2] - centre[2]) / radius, (v.p[1] - centre[1]) / radius];
  return fitSphere(of("eyeballs").map((v) => v.p));
});
// The artist's irises are dishes seen through a clear cornea; lay each on its
// eyeball instead, just under the lids, a little wider so it fills the opening
// as a cat's does, with the dark of the ball only in the corners.
[1, -1].forEach((side, i) => {
  const [cx, cy, cz, r] = eyeSpheres[i];
  const of = (name) => meshes.find((m) => m.name === name).vertices.filter((v) => Math.sign(v.p[2]) === side);
  const iris = of("iris");
  const middle = [1, 2].map((k) => (Math.min(...iris.map((v) => v.p[k])) + Math.max(...iris.map((v) => v.p[k]))) / 2);
  for (const v of iris) {
    const [y, z] = [1, 2].map((k, j) => middle[j] + (v.p[k] - middle[j]) * IRIS_SPREAD);
    v.p = [cx + Math.sqrt(Math.max(0, (r - 0.0008) ** 2 - (y - cy) ** 2 - (z - cz) ** 2)), y, z];
    v.n = unit([v.p[0] - cx, y - cy, z - cz]);
  }
  for (const v of of("eyeballs")) {
    const d = [v.p[0] - cx, v.p[1] - cy, v.p[2] - cz];
    const reach = Math.hypot(...d);
    if (reach > r - 0.0018) v.p = [cx, cy, cz].map((c, k) => c + (d[k] * (r - 0.0018)) / reach);
  }
});
// Least squares: |p|^2 = 2c.p + (r^2 - |c|^2).
function fitSphere(points) {
  const a = Array.from({ length: 4 }, () => [0, 0, 0, 0, 0]);
  for (const p of points) {
    const row = [2 * p[0], 2 * p[1], 2 * p[2], 1];
    const square = p[0] ** 2 + p[1] ** 2 + p[2] ** 2;
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) a[i][j] += row[i] * row[j];
      a[i][4] += row[i] * square;
    }
  }
  for (let i = 0; i < 4; i += 1) {
    for (let k = i + 1; k < 4; k += 1) {
      const f = a[k][i] / a[i][i];
      for (let j = i; j < 5; j += 1) a[k][j] -= f * a[i][j];
    }
  }
  const x = [0, 0, 0, 0];
  for (let i = 3; i >= 0; i -= 1) x[i] = (a[i][4] - x.reduce((s, v, j) => (j > i ? s + a[i][j] * v : s), 0)) / a[i][i];
  return [...x.slice(0, 3), Math.sqrt(x[3] + x[0] ** 2 + x[1] ** 2 + x[2] ** 2)];
}
for (const m of meshes) {
  m.fur ??= m.vertices.map(() => 0);
  m.flow ??= m.vertices.map(() => [0, 0, 0]);
}

// --- Pack -------------------------------------------------------------------
const chunks = [];
let offset = 0;
function chunk(type, data) {
  const Array_ = { f32: Float32Array, i16: Int16Array, u16: Uint16Array, u8: Uint8Array, i8: Int8Array }[type];
  const typed = data instanceof Uint8Array && type === "u8" ? data : new Array_(data);
  const buffer = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const padding = (4 - (offset % 4)) % 4;
  if (padding) {
    chunks.push(Buffer.alloc(padding));
    offset += padding;
  }
  const entry = { type, offset, length: typed.length };
  chunks.push(buffer);
  offset += buffer.length;
  return entry;
}
const quantize = (list, limit, max) => list.map((v) => Math.max(-max, Math.min(max, Math.round((v / limit) * max))));
const extent = (list) => Math.max(1e-6, ...list.map((v) => Math.abs(v)));
const header = {
  source: { sha256 },
  joints: names,
  parents,
  heads: chunk("f32", heads.flat()),
  walk: { ...walkInfo, frames: WALK_FRAMES, data: chunk("f32", walk.flatMap((frame) => frame.flatMap((p) => [...p.q, ...p.p, ...p.s]))) },
  sit: chunk("f32", calmPose.flatMap((p) => [...p.q, ...p.p, ...p.s])),
  lick: chunk("f32", lickPose.flatMap((p) => [...p.q, ...p.p, ...p.s])),
  raisedSide: raised,
  furMax: FUR_MAX,
  nose: noseAt,
  eyes: eyeSpheres,
  meshes: meshes.map((m) => {
    const positions = m.vertices.flatMap((v) => v.p);
    const morph = m.morph.flat();
    const positionScale = extent(positions), morphScale = extent(morph);
    const uv = m.vertices.flatMap((v) => v.uv);
    const jointIds = m.vertices.flatMap((v) => [0, 1, 2, 3].map((c) => v.joints[c]?.[0] ?? 0));
    const jointWeights = m.vertices.flatMap((v) => {
      const w = [0, 1, 2, 3].map((c) => Math.round((v.joints[c]?.[1] ?? 0) * 255));
      w[0] += 255 - w.reduce((s, x) => s + x, 0);
      return w;
    });
    return {
      name: m.name,
      ...(m.texture ? { texture: m.texture } : {}),
      ...(m.color ? { color: m.color } : {}),
      vertexCount: m.vertices.length,
      positionScale,
      morphScale,
      position: chunk("i16", quantize(positions, positionScale, 32767)),
      normal: chunk("i8", quantize(m.vertices.flatMap((v) => v.n.map((c) => c / Math.hypot(...v.n))), 1, 127)),
      uv: chunk("f32", uv),
      joints: chunk("u8", jointIds),
      weights: chunk("u8", jointWeights),
      morph: chunk("i16", quantize(morph, morphScale, 32767)),
      lick: chunk("u8", m.lick.map((v) => Math.round(Math.min(1, v) * 255))),
      // How long the fur grows, or how far a loose tip bends, over furMax.
      fur: chunk("u8", m.fur.map((length) => Math.round((length / FUR_MAX) * 255))),
      // Which way the hair lies.
      flow: chunk("i8", quantize(m.flow.flat(), 1, 127)),
      indices: chunk("u16", m.indices),
    };
  }),
  textures: Object.fromEntries(
    ["skin", "tongue"].map((name) => [
      name,
      chunk("u8", new Uint8Array(readFileSync(`${textureDir}/${name}.webp`))),
    ]),
  ),
};
const json = Buffer.from(JSON.stringify(header), "utf8");
const lead = Buffer.alloc(4);
lead.writeUInt32LE(json.length);
const pad = Buffer.alloc((4 - ((4 + json.length) % 4)) % 4, 0x20);
writeFileSync(output, Buffer.concat([lead, json, pad, ...chunks]));
console.log(JSON.stringify({
  sha256,
  scale: scale.toFixed(5),
  lift: (-minY).toFixed(4),
  joints: names.length,
  vertices: meshes.map((m) => `${m.name}:${m.vertices.length}`).join(" "),
  walk: walkInfo,
  sit: { planted, raised, yawDegrees: ((yaw * 180) / Math.PI).toFixed(1), meanResidual: (meanResidual / count).toFixed(4), worstResidual: worstResidual.toFixed(4) },
  bytes: 4 + json.length + pad.length + offset,
}));
