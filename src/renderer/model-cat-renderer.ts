// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Draws the trial 3D cat with WebGL2: skinned on the GPU, fur as alpha-textured
// shells pushed out along the normals, glossy eyes.

import type { ModelCatAsset, ModelMesh } from "../domain/model-cat-asset";
import type { ModelCatJob } from "../domain/paint-model-cat";
import { GROUND_Y } from "../domain/companion-motion";
import { MODEL_CAT_SCALE } from "../domain/paint-model-cat";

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
uniform highp sampler2D uBones;
uniform float uPositionScale;
uniform float uMorphScale;
uniform float uSit;
uniform float uLick;
uniform float uShell;
uniform mat3 uView;
uniform vec3 uFrame; // view units per model unit, ground line, depth scale
out vec2 vUv;
out vec3 vNormal;

void main() {
  float morph = uSit * (1.0 - aLick * (1.0 - uLick));
  vec4 rest = vec4(
    aPosition * uPositionScale + aMorph * uMorphScale * morph + normalize(aNormal) * uShell,
    1.0);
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
  vec3 normal = vec3(dot(r0.xyz, aNormal), dot(r1.xyz, aNormal), dot(r2.xyz, aNormal));
  vNormal = uView * normalize(normal);
  vUv = aUv;
  vec3 view = uView * posed;
  float x = 15.0 + view.x * uFrame.x;
  float y = uFrame.y - view.y * uFrame.x;
  gl_Position = vec4(x / 30.0 * 2.0 - 1.0, 1.0 - y / 28.0 * 2.0, -view.z * uFrame.z, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vNormal;
uniform sampler2D uTexture;
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTip;
uniform int uKind; // 0 skin, 1 fur, 2 plain colour, 3 iris, 4 cornea
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec4 texel = uKind == 2 ? vec4(uColor, 1.0) : texture(uTexture, vUv);
  const vec3 keyDirection = normalize(vec3(0.35, 0.75, 0.55));
  float up = n.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.52, 0.45, 0.40), vec3(1.02, 1.0, 0.97), up);
  float key = max(dot(n, keyDirection), 0.0);
  // Soft fur catches light around its edges.
  float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
  vec3 light = ambient * 0.86 + vec3(1.0, 0.95, 0.88) * key * 0.55 + rim * vec3(0.32, 0.26, 0.2);
  vec3 color = texel.rgb * light * 1.12;
  float alpha = uAlpha;
  if (uKind == 1) {
    alpha *= texel.a;
    color *= 1.0 + uTip;
  } else if (uKind == 3) {
    color = texel.rgb * (0.86 + 0.34 * key) * 1.15;
  } else if (uKind == 4) {
    vec3 half_ = normalize(keyDirection + vec3(0.0, 0.0, 1.0));
    float glint = pow(max(dot(n, half_), 0.0), 90.0);
    alpha = max(texel.a * uAlpha, glint);
    color = mix(color, vec3(1.0), glint);
  }
  if (alpha < 0.01) discard;
  outColor = vec4(min(color, 1.0) * alpha, alpha);
}`;

type Part = Readonly<{
  mesh: ModelMesh;
  array: WebGLVertexArrayObject;
  count: number;
}>;

type Loaded = Readonly<{
  parts: ReadonlyMap<string, Part>;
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
    const { parts, textures, bones, joints } = this.loaded;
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

    const draw = (name: string, kind: number, texture: string | null, alpha = 1, shell = 0, tip = 0): void => {
      const part = parts.get(name);
      if (part === undefined) return;
      if (texture !== null) gl.bindTexture(gl.TEXTURE_2D, textures.get(texture)!);
      if (part.mesh.color !== undefined) gl.uniform3fv(this.at("uColor"), [...part.mesh.color]);
      gl.uniform1i(this.at("uKind"), kind);
      gl.uniform1f(this.at("uAlpha"), alpha);
      gl.uniform1f(this.at("uShell"), shell);
      gl.uniform1f(this.at("uTip"), tip);
      gl.uniform1f(this.at("uPositionScale"), part.mesh.positionScale);
      gl.uniform1f(this.at("uMorphScale"), part.mesh.morphScale);
      gl.bindVertexArray(part.array);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
    };

    gl.disable(gl.BLEND);
    draw("body", 0, "skin");
    draw("ears", 2, null);
    draw("tongue", 0, "tongue");
    draw("iris", 3, "iris");
    draw("whiskers", 2, null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    asset.shells.forEach((layer, k) => {
      draw("body", 1, layer.texture, layer.alpha, asset.shellStep * k, k * 0.025);
    });
    draw("tufts", 1, "tufts");
    draw("cornea", 4, "cornea", 0.85);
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
    const parts = new Map(asset.meshes.map((mesh) => [mesh.name, upload(gl, mesh)] as const));
    this.asset = asset;
    this.loaded = { parts, textures, bones, joints };
    return true;
  }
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
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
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
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { mesh, array, count: mesh.indices.length };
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
