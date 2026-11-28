import { TRACK_HEIGHT, TRACK_WIDTH } from './lifeTimerSchedule'
import { DualWorldBuffers, SCENE_HEIGHT, SCENE_WIDTH } from './lifeTimerScenes'

// High-resolution Dual FBO size (3x of 352x100 = 1056x300) so pixel edges stay razor-sharp
// while bloom & glass refraction remain silky smooth.
const FBO_SCALE = 3
const FBO_WIDTH = SCENE_WIDTH * FBO_SCALE // 1056
const FBO_HEIGHT = SCENE_HEIGHT * FBO_SCALE // 300

const QUAD_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

// Renders crisp Albedo + controlled optical Bloom(Emission) + 4x4 Bayer micro-dither into each HD FBO
const WORLD_COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_albedo;
uniform sampler2D u_emission;
uniform vec2 u_sceneSize;
uniform vec2 u_texel;
uniform float u_bloomStrength;
uniform float u_saturation;
out vec4 fragColor;

float bayer4x4(vec2 px) {
  int x = int(mod(px.x, 4.0));
  int y = int(mod(px.y, 4.0));
  int idx = y * 4 + x;
  int m[16] = int[16](
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  );
  return (float(m[idx]) + 0.5) / 16.0;
}

vec3 sampleBloom(vec2 uv) {
  vec3 acc = vec3(0.0);
  float weights[3] = float[3](0.36, 0.20, 0.08);
  for (int dy = -2; dy <= 2; dy++) {
    for (int dx = -2; dx <= 2; dx++) {
      float w = weights[abs(dx)] * weights[abs(dy)];
      vec2 suv = vec2(
        fract(uv.x + float(dx) * u_texel.x * 1.15),
        clamp(uv.y + float(dy) * u_texel.y * 1.15, 0.001, 0.999)
      );
      acc += texture(u_emission, suv).rgb * w;
    }
  }
  return acc;
}

void main() {
  vec2 uv = vec2(fract(v_uv.x), v_uv.y);

  // Sample crisp nearest pixel for Albedo so every pixel corner stays sharp
  vec2 pxCoord = (floor(uv * u_sceneSize) + 0.5) / u_sceneSize;
  pxCoord.x = fract(pxCoord.x);
  vec3 albedo = texture(u_albedo, pxCoord).rgb;
  vec3 emissiveDirect = texture(u_emission, pxCoord).rgb;
  vec3 bloom = sampleBloom(uv);

  // Subtle warm-top / cool-bottom ambient balance
  float topWarm = smoothstep(0.35, 1.0, 1.0 - uv.y);
  float botCool = smoothstep(0.45, 1.0, uv.y);
  vec3 ambient = albedo + vec3(0.015, 0.01, 0.0) * topWarm + vec3(-0.008, 0.0, 0.018) * botCool;

  // Preserve dark crisp outlines by attenuating bloom bleed onto near-black ink pixels
  float albedoLuma = dot(albedo, vec3(0.299, 0.587, 0.114));
  float bloomMask = mix(0.28, 1.0, smoothstep(0.06, 0.25, albedoLuma));

  float d = (bayer4x4(uv * u_sceneSize) - 0.5) * (1.0 / 96.0);
  vec3 color = ambient + emissiveDirect * 0.35 + bloom * (u_bloomStrength * bloomMask) + d;

  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, u_saturation);

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`

// Final Jelly Lens & X-axis Periodic Portal Fragment Shader
const LENS_COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_outsideFbo;
uniform sampler2D u_insideFbo;
uniform vec2 u_worldSize;       // 176.0 x 50.0 (logical world size)
uniform vec2 u_sceneSize;       // 352.0 x 100.0 (HD pixel grid)
uniform float u_lensX;          // normalized [0..1)
uniform float u_lensY;          // normalized 0.5
uniform float u_lensRadiusPx;   // radius in logical world pixels (21.5)
uniform float u_scaleX;
uniform float u_scaleY;
uniform float u_tilt;
uniform float u_hideLens;
out vec4 fragColor;

vec4 sampleCrispWorld(sampler2D fboTex, vec2 worldUv) {
  // Compute derivatives before periodic wrap to avoid 1px seam artifact at x=0/1
  vec2 texel = worldUv * u_sceneSize;
  vec2 fw = clamp(fwidth(texel), vec2(0.01), vec2(0.75));
  vec2 seam = floor(texel + 0.5);
  vec2 dist = texel - seam;
  vec2 aaCoord = seam + clamp(dist / fw, -0.5, 0.5);
  vec2 finalUv = vec2(
    fract(aaCoord.x / u_sceneSize.x),
    clamp(aaCoord.y / u_sceneSize.y, 0.001, 0.999)
  );
  return texture(fboTex, finalUv);
}

void main() {
  vec2 worldUv = vec2(v_uv.x, 1.0 - v_uv.y);

  // Shortest periodic horizontal distance on [0, 1) -> [-0.5, 0.5]
  // Splits the sphere seamlessly at right-exit 1px / left-enter 1px
  float dxNorm = worldUv.x - u_lensX;
  dxNorm = dxNorm - floor(dxNorm + 0.5);
  float dyNorm = worldUv.y - u_lensY;

  vec2 pPx = vec2(dxNorm * u_worldSize.x, dyNorm * u_worldSize.y);

  vec2 sheared = vec2(pPx.x - pPx.y * u_tilt, pPx.y);
  vec2 deformed = vec2(sheared.x / max(u_scaleX, 0.55), sheared.y / max(u_scaleY, 0.55));
  float r = length(deformed) / u_lensRadiusPx;

  vec3 outsideColor = sampleCrispWorld(u_outsideFbo, worldUv).rgb;

  if (u_hideLens > 0.5) {
    fragColor = vec4(outsideColor, 1.0);
    return;
  }

  // Soft outer drop shadow around the glass sphere
  float shadowDist = length(
    (pPx - vec2(1.1, 1.8)) / vec2(u_lensRadiusPx * u_scaleX, u_lensRadiusPx * u_scaleY)
  );
  float shadowMask = smoothstep(1.22, 0.92, shadowDist) * step(1.0, r);
  outsideColor *= (1.0 - shadowMask * 0.42);

  if (r > 1.0) {
    float outerGlow = smoothstep(1.08, 1.0, r);
    outsideColor += vec3(0.07, 0.13, 0.21) * outerGlow;
    fragColor = vec4(outsideColor, 1.0);
    return;
  }

  vec2 dir = length(deformed) > 1e-4 ? normalize(deformed) : vec2(0.0);
  vec2 pPxOffset = pPx / u_worldSize;

  vec3 insideColor;
  if (r <= 0.68) {
    // Central 68%: Zero-distortion 1.16x flat-field magnification
    vec2 centerUv = vec2(u_lensX, u_lensY);
    vec2 sampleUv = centerUv + pPxOffset / 1.16;
    insideColor = sampleCrispWorld(u_insideFbo, sampleUv).rgb;
  } else {
    // Outer 32%: Thick glass refraction + RGB chromatic dispersion + Fresnel highlight
    float t = clamp((r - 0.68) / 0.32, 0.0, 1.0);
    float curve = t * t * (3.0 - 2.0 * t);

    vec2 baseUv = vec2(u_lensX, u_lensY) + pPxOffset / 1.16;
    float refractPull = curve * 0.038;
    float dispersion = curve * 0.013;

    vec2 dirUv = vec2(
      dir.x * (u_lensRadiusPx / u_worldSize.x),
      dir.y * (u_lensRadiusPx / u_worldSize.y)
    );
    vec2 uvR = baseUv - dirUv * (refractPull + dispersion);
    vec2 uvG = baseUv - dirUv * refractPull;
    vec2 uvB = baseUv - dirUv * (refractPull - dispersion);

    float cr = sampleCrispWorld(u_insideFbo, uvR).r;
    float cg = sampleCrispWorld(u_insideFbo, uvG).g;
    float cb = sampleCrispWorld(u_insideFbo, uvB).b;
    insideColor = vec3(cr, cg, cb);

    float fresnel = pow(t, 2.8);
    insideColor = mix(insideColor, insideColor * 1.06 + vec3(0.03, 0.06, 0.12), fresnel * 0.35);

    vec2 lightDir = normalize(vec2(-0.62, -0.78));
    float specAlign = max(dot(dir, lightDir), 0.0);
    float topLeftSpec =
      pow(specAlign, 6.0) * smoothstep(0.45, 0.84, t) * (1.0 - smoothstep(0.92, 1.0, t));
    float bottomRimBounce = pow(max(dot(dir, vec2(0.5, 0.86)), 0.0), 3.5) * pow(t, 3.6);

    insideColor += vec3(0.92, 0.96, 1.0) * topLeftSpec * 0.65;
    insideColor += vec3(0.45, 0.82, 1.0) * bottomRimBounce * 0.34;
    insideColor += vec3(0.72, 0.86, 1.0) * pow(t, 6.0) * 0.42;
  }

  float edgeWidth = 0.85 / u_lensRadiusPx;
  float alpha = 1.0 - smoothstep(1.0 - edgeWidth, 1.0, r);
  vec3 finalRgb = mix(outsideColor, insideColor, alpha);

  fragColor = vec4(finalRgb, 1.0);
}
`

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Unable to create WebGL shader')
  gl.shaderSource(shader, src)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error'
    gl.deleteShader(shader)
    throw new Error(info)
  }
  return shader
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc)
  const prog = gl.createProgram()
  if (!prog) throw new Error('Unable to create WebGL program')
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Program link error'
    gl.deleteProgram(prog)
    throw new Error(info)
  }
  return prog
}

function createWorldTexture(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  filter: number
): WebGLTexture {
  const tex = gl.createTexture()
  if (!tex) throw new Error('Unable to create texture')
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  return tex
}

function createFbo(
  gl: WebGL2RenderingContext,
  width: number,
  height: number
): { fbo: WebGLFramebuffer; tex: WebGLTexture } {
  const tex = createWorldTexture(gl, width, height, gl.LINEAR)
  const fbo = gl.createFramebuffer()
  if (!fbo) throw new Error('Unable to create framebuffer')
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { fbo, tex }
}

export interface LensRenderParams {
  lensX: number
  scaleX: number
  scaleY: number
  tilt: number
  timeSec: number
  fullColor?: boolean
  hideLens?: boolean
}

export class LifeTimerWebGLRenderer {
  private gl: WebGL2RenderingContext
  private vao: WebGLVertexArrayObject
  private vbo: WebGLBuffer
  private worldProg: WebGLProgram
  private lensProg: WebGLProgram

  private outAlbedoTex: WebGLTexture
  private outEmissionTex: WebGLTexture
  private inAlbedoTex: WebGLTexture
  private inEmissionTex: WebGLTexture

  private outsideFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture }
  private insideFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture }

  private worldUniforms: {
    albedo: WebGLUniformLocation | null
    emission: WebGLUniformLocation | null
    sceneSize: WebGLUniformLocation | null
    texel: WebGLUniformLocation | null
    bloomStrength: WebGLUniformLocation | null
    saturation: WebGLUniformLocation | null
  }

  private lensUniforms: {
    outsideFbo: WebGLUniformLocation | null
    insideFbo: WebGLUniformLocation | null
    worldSize: WebGLUniformLocation | null
    sceneSize: WebGLUniformLocation | null
    lensX: WebGLUniformLocation | null
    lensY: WebGLUniformLocation | null
    lensRadiusPx: WebGLUniformLocation | null
    scaleX: WebGLUniformLocation | null
    scaleY: WebGLUniformLocation | null
    tilt: WebGLUniformLocation | null
    hideLens: WebGLUniformLocation | null
  }

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    })
    if (!gl) {
      throw new Error('WebGL2 not supported')
    }
    this.gl = gl

    this.worldProg = createProgram(gl, QUAD_VS, WORLD_COMPOSITE_FS)
    this.lensProg = createProgram(gl, QUAD_VS, LENS_COMPOSITE_FS)

    const vao = gl.createVertexArray()
    const vbo = gl.createBuffer()
    if (!vao || !vbo) throw new Error('Unable to allocate VAO/VBO')
    this.vao = vao
    this.vbo = vbo

    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    )
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    this.outAlbedoTex = createWorldTexture(gl, SCENE_WIDTH, SCENE_HEIGHT, gl.NEAREST)
    this.outEmissionTex = createWorldTexture(gl, SCENE_WIDTH, SCENE_HEIGHT, gl.LINEAR)
    this.inAlbedoTex = createWorldTexture(gl, SCENE_WIDTH, SCENE_HEIGHT, gl.NEAREST)
    this.inEmissionTex = createWorldTexture(gl, SCENE_WIDTH, SCENE_HEIGHT, gl.LINEAR)

    this.outsideFbo = createFbo(gl, FBO_WIDTH, FBO_HEIGHT)
    this.insideFbo = createFbo(gl, FBO_WIDTH, FBO_HEIGHT)

    this.worldUniforms = {
      albedo: gl.getUniformLocation(this.worldProg, 'u_albedo'),
      emission: gl.getUniformLocation(this.worldProg, 'u_emission'),
      sceneSize: gl.getUniformLocation(this.worldProg, 'u_sceneSize'),
      texel: gl.getUniformLocation(this.worldProg, 'u_texel'),
      bloomStrength: gl.getUniformLocation(this.worldProg, 'u_bloomStrength'),
      saturation: gl.getUniformLocation(this.worldProg, 'u_saturation'),
    }

    this.lensUniforms = {
      outsideFbo: gl.getUniformLocation(this.lensProg, 'u_outsideFbo'),
      insideFbo: gl.getUniformLocation(this.lensProg, 'u_insideFbo'),
      worldSize: gl.getUniformLocation(this.lensProg, 'u_worldSize'),
      sceneSize: gl.getUniformLocation(this.lensProg, 'u_sceneSize'),
      lensX: gl.getUniformLocation(this.lensProg, 'u_lensX'),
      lensY: gl.getUniformLocation(this.lensProg, 'u_lensY'),
      lensRadiusPx: gl.getUniformLocation(this.lensProg, 'u_lensRadiusPx'),
      scaleX: gl.getUniformLocation(this.lensProg, 'u_scaleX'),
      scaleY: gl.getUniformLocation(this.lensProg, 'u_scaleY'),
      tilt: gl.getUniformLocation(this.lensProg, 'u_tilt'),
      hideLens: gl.getUniformLocation(this.lensProg, 'u_hideLens'),
    }
  }

  private uploadTexture(tex: WebGLTexture, data: Uint8Array) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      SCENE_WIDTH,
      SCENE_HEIGHT,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data
    )
  }

  render(
    buffers: DualWorldBuffers,
    params: LensRenderParams,
    canvasWidth: number,
    canvasHeight: number
  ) {
    const gl = this.gl
    this.uploadTexture(this.outAlbedoTex, buffers.outsideAlbedo)
    this.uploadTexture(this.outEmissionTex, buffers.outsideEmission)
    this.uploadTexture(this.inAlbedoTex, buffers.insideAlbedo)
    this.uploadTexture(this.inEmissionTex, buffers.insideEmission)

    gl.bindVertexArray(this.vao)

    // Pass 1A: Render Outside World to HD FBO_Outside
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.outsideFbo.fbo)
    gl.viewport(0, 0, FBO_WIDTH, FBO_HEIGHT)
    gl.useProgram(this.worldProg)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, params.fullColor ? this.inAlbedoTex : this.outAlbedoTex)
    gl.uniform1i(this.worldUniforms.albedo, 0)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, params.fullColor ? this.inEmissionTex : this.outEmissionTex)
    gl.uniform1i(this.worldUniforms.emission, 1)
    gl.uniform2f(this.worldUniforms.sceneSize, SCENE_WIDTH, SCENE_HEIGHT)
    gl.uniform2f(this.worldUniforms.texel, 1 / SCENE_WIDTH, 1 / SCENE_HEIGHT)
    gl.uniform1f(this.worldUniforms.bloomStrength, params.fullColor ? 0.42 : 0.25)
    gl.uniform1f(this.worldUniforms.saturation, params.fullColor ? 1.18 : 0.18)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    // Pass 1B: Render Inside World to HD FBO_Inside
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.insideFbo.fbo)
    gl.viewport(0, 0, FBO_WIDTH, FBO_HEIGHT)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.inAlbedoTex)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.inEmissionTex)
    gl.uniform1f(this.worldUniforms.bloomStrength, 0.42)
    gl.uniform1f(this.worldUniforms.saturation, 1.18)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    // Pass 2: Composite Dual FBOs with Jelly Lens Portal Shader
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvasWidth, canvasHeight)
    gl.useProgram(this.lensProg)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.outsideFbo.tex)
    gl.uniform1i(this.lensUniforms.outsideFbo, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.insideFbo.tex)
    gl.uniform1i(this.lensUniforms.insideFbo, 1)

    gl.uniform2f(this.lensUniforms.worldSize, TRACK_WIDTH, TRACK_HEIGHT)
    gl.uniform2f(this.lensUniforms.sceneSize, SCENE_WIDTH, SCENE_HEIGHT)
    gl.uniform1f(this.lensUniforms.lensX, params.lensX / TRACK_WIDTH)
    gl.uniform1f(this.lensUniforms.lensY, 0.5)
    gl.uniform1f(this.lensUniforms.lensRadiusPx, 21.5)
    gl.uniform1f(this.lensUniforms.scaleX, params.scaleX)
    gl.uniform1f(this.lensUniforms.scaleY, params.scaleY)
    gl.uniform1f(this.lensUniforms.tilt, params.tilt)
    gl.uniform1f(this.lensUniforms.hideLens, params.hideLens ? 1.0 : 0.0)

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.bindVertexArray(null)
  }

  dispose() {
    const gl = this.gl
    gl.deleteTexture(this.outAlbedoTex)
    gl.deleteTexture(this.outEmissionTex)
    gl.deleteTexture(this.inAlbedoTex)
    gl.deleteTexture(this.inEmissionTex)
    gl.deleteTexture(this.outsideFbo.tex)
    gl.deleteTexture(this.insideFbo.tex)
    gl.deleteFramebuffer(this.outsideFbo.fbo)
    gl.deleteFramebuffer(this.insideFbo.fbo)
    gl.deleteBuffer(this.vbo)
    gl.deleteVertexArray(this.vao)
    gl.deleteProgram(this.worldProg)
    gl.deleteProgram(this.lensProg)
  }
}
