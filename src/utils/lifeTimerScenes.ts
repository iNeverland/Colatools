import {
  ActInfo,
  BOUNDARY_EVENING_SUBWAY,
  BOUNDARY_MORNING_SUBWAY,
  BOUNDARY_NIGHT_APARTMENT,
  BOUNDARY_OFFICE,
  BOUNDARY_SLEEP,
  TRACK_HEIGHT,
  TRACK_WIDTH,
  wrapTrackX,
} from './lifeTimerSchedule'

// 2x HD pixel-art buffer resolution mapped onto the 176x50 logical pill track
export const SCENE_SCALE = 2
export const SCENE_WIDTH = TRACK_WIDTH * SCENE_SCALE // 352
export const SCENE_HEIGHT = TRACK_HEIGHT * SCENE_SCALE // 100

const B_MORNING_SUBWAY = BOUNDARY_MORNING_SUBWAY * SCENE_SCALE // 98
const B_OFFICE = BOUNDARY_OFFICE * SCENE_SCALE // 148
const B_EVENING_SUBWAY = BOUNDARY_EVENING_SUBWAY * SCENE_SCALE // 204
const B_NIGHT_APT = BOUNDARY_NIGHT_APARTMENT * SCENE_SCALE // 254
const B_SLEEP = BOUNDARY_SLEEP * SCENE_SCALE // 302

export interface DualWorldBuffers {
  outsideAlbedo: Uint8Array
  outsideEmission: Uint8Array
  insideAlbedo: Uint8Array
  insideEmission: Uint8Array
}

// Standard 4x4 Bayer ordered dithering matrix
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]

function bayerThreshold(x: number, y: number): number {
  const bx = ((x % 4) + 4) % 4
  const by = ((y % 4) + 4) % 4
  return (BAYER_4X4[by * 4 + bx] + 0.5) / 16
}

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v | 0
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function mixRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]
}

function toSketchGray(r: number, g: number, b: number): [number, number, number] {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b
  const desat = 0.1
  return [
    clampByte(lerp(luma + 1, r, desat)),
    clampByte(lerp(luma + 2, g, desat)),
    clampByte(lerp(luma + 5, b, desat)),
  ]
}

export function createDualWorldBuffers(): DualWorldBuffers {
  const size = SCENE_WIDTH * SCENE_HEIGHT * 4
  return {
    outsideAlbedo: new Uint8Array(size),
    outsideEmission: new Uint8Array(size),
    insideAlbedo: new Uint8Array(size),
    insideEmission: new Uint8Array(size),
  }
}

class PixelWorldPainter {
  private buffers: DualWorldBuffers
  private fgMask = new Uint8Array(SCENE_WIDTH * SCENE_HEIGHT)

  constructor(buffers: DualWorldBuffers) {
    this.buffers = buffers
  }

  clear() {
    this.buffers.outsideAlbedo.fill(0)
    this.buffers.outsideEmission.fill(0)
    this.buffers.insideAlbedo.fill(0)
    this.buffers.insideEmission.fill(0)
    this.fgMask.fill(0)
  }

  private idx(x: number, y: number): number {
    const wx = ((x % SCENE_WIDTH) + SCENE_WIDTH) % SCENE_WIDTH
    return (y * SCENE_WIDTH + wx) * 4
  }

  setBg(
    x: number,
    y: number,
    inRgb: [number, number, number],
    outRgb?: [number, number, number],
    inEm: [number, number, number] = [0, 0, 0],
    outEm: [number, number, number] = [0, 0, 0]
  ) {
    if (y < 0 || y >= SCENE_HEIGHT) return
    const i = this.idx(x, y)
    const oRgb = outRgb ?? toSketchGray(inRgb[0], inRgb[1], inRgb[2])

    this.buffers.insideAlbedo[i] = clampByte(inRgb[0])
    this.buffers.insideAlbedo[i + 1] = clampByte(inRgb[1])
    this.buffers.insideAlbedo[i + 2] = clampByte(inRgb[2])
    this.buffers.insideAlbedo[i + 3] = 255

    this.buffers.insideEmission[i] = clampByte(inEm[0])
    this.buffers.insideEmission[i + 1] = clampByte(inEm[1])
    this.buffers.insideEmission[i + 2] = clampByte(inEm[2])
    this.buffers.insideEmission[i + 3] = 255

    this.buffers.outsideAlbedo[i] = clampByte(oRgb[0])
    this.buffers.outsideAlbedo[i + 1] = clampByte(oRgb[1])
    this.buffers.outsideAlbedo[i + 2] = clampByte(oRgb[2])
    this.buffers.outsideAlbedo[i + 3] = 255

    this.buffers.outsideEmission[i] = clampByte(outEm[0])
    this.buffers.outsideEmission[i + 1] = clampByte(outEm[1])
    this.buffers.outsideEmission[i + 2] = clampByte(outEm[2])
    this.buffers.outsideEmission[i + 3] = 255
  }

  blendInsideBg(
    x: number,
    y: number,
    tintRgb: [number, number, number],
    alpha: number,
    addEm: [number, number, number] = [0, 0, 0]
  ) {
    if (y < 0 || y >= SCENE_HEIGHT) return
    const i = this.idx(x, y)
    this.buffers.insideAlbedo[i] = clampByte(lerp(this.buffers.insideAlbedo[i], tintRgb[0], alpha))
    this.buffers.insideAlbedo[i + 1] = clampByte(
      lerp(this.buffers.insideAlbedo[i + 1], tintRgb[1], alpha)
    )
    this.buffers.insideAlbedo[i + 2] = clampByte(
      lerp(this.buffers.insideAlbedo[i + 2], tintRgb[2], alpha)
    )
    this.buffers.insideEmission[i] = clampByte(this.buffers.insideEmission[i] + addEm[0])
    this.buffers.insideEmission[i + 1] = clampByte(this.buffers.insideEmission[i + 1] + addEm[1])
    this.buffers.insideEmission[i + 2] = clampByte(this.buffers.insideEmission[i + 2] + addEm[2])
  }

  blendOutsideBg(x: number, y: number, tintRgb: [number, number, number], alpha: number) {
    if (y < 0 || y >= SCENE_HEIGHT) return
    const i = this.idx(x, y)
    this.buffers.outsideAlbedo[i] = clampByte(lerp(this.buffers.outsideAlbedo[i], tintRgb[0], alpha))
    this.buffers.outsideAlbedo[i + 1] = clampByte(
      lerp(this.buffers.outsideAlbedo[i + 1], tintRgb[1], alpha)
    )
    this.buffers.outsideAlbedo[i + 2] = clampByte(
      lerp(this.buffers.outsideAlbedo[i + 2], tintRgb[2], alpha)
    )
  }

  setInsideOnly(
    x: number,
    y: number,
    inRgb: [number, number, number],
    inEm: [number, number, number] = [0, 0, 0],
    markFg = false
  ) {
    if (y < 0 || y >= SCENE_HEIGHT) return
    const wx = ((x % SCENE_WIDTH) + SCENE_WIDTH) % SCENE_WIDTH
    const i = (y * SCENE_WIDTH + wx) * 4
    this.buffers.insideAlbedo[i] = clampByte(inRgb[0])
    this.buffers.insideAlbedo[i + 1] = clampByte(inRgb[1])
    this.buffers.insideAlbedo[i + 2] = clampByte(inRgb[2])
    this.buffers.insideAlbedo[i + 3] = 255
    this.buffers.insideEmission[i] = clampByte(inEm[0])
    this.buffers.insideEmission[i + 1] = clampByte(inEm[1])
    this.buffers.insideEmission[i + 2] = clampByte(inEm[2])
    this.buffers.insideEmission[i + 3] = 255
    if (markFg) this.fgMask[y * SCENE_WIDTH + wx] = 1
  }

  setOutsideOnly(
    x: number,
    y: number,
    outRgb: [number, number, number],
    outEm: [number, number, number] = [0, 0, 0],
    markFg = false
  ) {
    if (y < 0 || y >= SCENE_HEIGHT) return
    const wx = ((x % SCENE_WIDTH) + SCENE_WIDTH) % SCENE_WIDTH
    const i = (y * SCENE_WIDTH + wx) * 4
    this.buffers.outsideAlbedo[i] = clampByte(outRgb[0])
    this.buffers.outsideAlbedo[i + 1] = clampByte(outRgb[1])
    this.buffers.outsideAlbedo[i + 2] = clampByte(outRgb[2])
    this.buffers.outsideAlbedo[i + 3] = 255
    this.buffers.outsideEmission[i] = clampByte(outEm[0])
    this.buffers.outsideEmission[i + 1] = clampByte(outEm[1])
    this.buffers.outsideEmission[i + 2] = clampByte(outEm[2])
    this.buffers.outsideEmission[i + 3] = 255
    if (markFg) this.fgMask[y * SCENE_WIDTH + wx] = 1
  }

  setFg(
    x: number,
    y: number,
    inRgb: [number, number, number],
    outRgb?: [number, number, number],
    inEm: [number, number, number] = [0, 0, 0],
    outEm: [number, number, number] = [0, 0, 0],
    outlineType = 1
  ) {
    if (y < 0 || y >= SCENE_HEIGHT) return
    const wx = ((x % SCENE_WIDTH) + SCENE_WIDTH) % SCENE_WIDTH
    this.setBg(wx, y, inRgb, outRgb, inEm, outEm)
    this.fgMask[y * SCENE_WIDTH + wx] = outlineType
  }

  fillRectBg(
    x0: number,
    y0: number,
    w: number,
    h: number,
    inRgb: [number, number, number],
    outRgb?: [number, number, number],
    inEm: [number, number, number] = [0, 0, 0],
    outEm: [number, number, number] = [0, 0, 0]
  ) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.setBg(x0 + dx, y0 + dy, inRgb, outRgb, inEm, outEm)
      }
    }
  }

  fillRectFg(
    x0: number,
    y0: number,
    w: number,
    h: number,
    inRgb: [number, number, number],
    outRgb?: [number, number, number],
    inEm: [number, number, number] = [0, 0, 0],
    outEm: [number, number, number] = [0, 0, 0],
    outlineType = 1
  ) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.setFg(x0 + dx, y0 + dy, inRgb, outRgb, inEm, outEm, outlineType)
      }
    }
  }

  /**
   * Warm-top / cool-bottom directional shading + crisp 1px dark foreground outline
   */
  applyForegroundLightingAndOutline() {
    const mask = this.fgMask
    const { insideAlbedo, outsideAlbedo, insideEmission } = this.buffers

    // Pass 1: Warm-top / cool-bottom shading on foreground surfaces
    for (let y = 0; y < SCENE_HEIGHT; y++) {
      for (let x = 0; x < SCENE_WIDTH; x++) {
        const idx = y * SCENE_WIDTH + x
        if (mask[idx] === 0) continue

        const upEmpty = y === 0 || mask[(y - 1) * SCENE_WIDTH + x] === 0
        const up2Empty = y <= 1 || mask[(y - 2) * SCENE_WIDTH + x] === 0
        const downEmpty = y === SCENE_HEIGHT - 1 || mask[(y + 1) * SCENE_WIDTH + x] === 0
        const p = idx * 4

        if (upEmpty || up2Empty) {
          const strength = upEmpty ? 1.0 : 0.45
          insideAlbedo[p] = clampByte(insideAlbedo[p] + 22 * strength)
          insideAlbedo[p + 1] = clampByte(insideAlbedo[p + 1] + 16 * strength)
          insideAlbedo[p + 2] = clampByte(insideAlbedo[p + 2] + 4 * strength)

          outsideAlbedo[p] = clampByte(outsideAlbedo[p] + 16 * strength)
          outsideAlbedo[p + 1] = clampByte(outsideAlbedo[p + 1] + 15 * strength)
          outsideAlbedo[p + 2] = clampByte(outsideAlbedo[p + 2] + 12 * strength)
        } else if (downEmpty) {
          insideAlbedo[p] = clampByte(insideAlbedo[p] - 18)
          insideAlbedo[p + 1] = clampByte(insideAlbedo[p + 1] - 10)
          insideAlbedo[p + 2] = clampByte(insideAlbedo[p + 2] + 14)

          outsideAlbedo[p] = clampByte(outsideAlbedo[p] - 14)
          outsideAlbedo[p + 1] = clampByte(outsideAlbedo[p + 1] - 12)
          outsideAlbedo[p + 2] = clampByte(outsideAlbedo[p + 2] - 4)
        }
      }
    }

    // Pass 2: 1px crisp dark outline around foreground objects (mask === 1)
    for (let y = 0; y < SCENE_HEIGHT; y++) {
      for (let x = 0; x < SCENE_WIDTH; x++) {
        const idx = y * SCENE_WIDTH + x
        if (mask[idx] !== 0) continue

        const lx = (x - 1 + SCENE_WIDTH) % SCENE_WIDTH
        const rx = (x + 1) % SCENE_WIDTH
        const hasFgNeighbor =
          mask[y * SCENE_WIDTH + lx] === 1 ||
          mask[y * SCENE_WIDTH + rx] === 1 ||
          (y > 0 && mask[(y - 1) * SCENE_WIDTH + x] === 1) ||
          (y < SCENE_HEIGHT - 1 && mask[(y + 1) * SCENE_WIDTH + x] === 1)

        if (!hasFgNeighbor) continue
        const p = idx * 4
        insideAlbedo[p] = 16
        insideAlbedo[p + 1] = 18
        insideAlbedo[p + 2] = 30
        // Suppress bloom bleeding right over the crisp 1px dark outline
        insideEmission[p] = clampByte(insideEmission[p] * 0.2)
        insideEmission[p + 1] = clampByte(insideEmission[p + 1] * 0.2)
        insideEmission[p + 2] = clampByte(insideEmission[p + 2] * 0.2)

        outsideAlbedo[p] = 28
        outsideAlbedo[p + 1] = 30
        outsideAlbedo[p + 2] = 34
      }
    }
  }
}

function drawUnifiedGround(p: PixelWorldPainter) {
  // Unified ground y = 78..99 (matches y = 39..49 in 176x50)
  for (let y = 78; y < SCENE_HEIGHT; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const thresh = bayerThreshold(x, y)
      const isTopEdge = y === 78
      const isTrim = y === 79 || y === 80

      let inColor: [number, number, number] = [44, 48, 66]
      let outColor: [number, number, number] = [66, 68, 74]

      if (x < B_MORNING_SUBWAY) {
        inColor = isTopEdge ? [184, 142, 102] : isTrim ? [128, 94, 68] : [68, 52, 46]
        outColor = isTopEdge ? [136, 138, 142] : isTrim ? [94, 96, 100] : [62, 64, 68]
      } else if (x < B_OFFICE) {
        inColor = isTopEdge ? [96, 166, 198] : isTrim ? [58, 92, 118] : [36, 52, 74]
        outColor = isTopEdge ? [132, 134, 138] : isTrim ? [88, 90, 94] : [56, 58, 62]
      } else if (x < B_EVENING_SUBWAY) {
        inColor = isTopEdge ? [146, 142, 174] : isTrim ? [76, 78, 104] : [44, 48, 68]
        outColor = isTopEdge ? [128, 130, 134] : isTrim ? [84, 86, 90] : [54, 56, 60]
      } else if (x < B_NIGHT_APT) {
        inColor = isTopEdge ? [136, 106, 188] : isTrim ? [68, 52, 102] : [34, 28, 58]
        outColor = isTopEdge ? [120, 122, 126] : isTrim ? [78, 80, 84] : [48, 50, 55]
      } else {
        const seamT = x >= 340 ? (x - 340) / 12 : 0
        const baseIn: [number, number, number] = isTopEdge
          ? [110, 116, 164]
          : isTrim
            ? [58, 60, 98]
            : [30, 32, 56]
        const mornIn: [number, number, number] = isTopEdge
          ? [184, 142, 102]
          : isTrim
            ? [128, 94, 68]
            : [68, 52, 46]
        inColor = mixRgb(baseIn, mornIn, seamT)
        outColor = isTopEdge ? [114, 116, 120] : isTrim ? [74, 76, 80] : [46, 48, 54]
      }

      if (y >= 82) {
        const depth = (y - 82) / 18
        const tileDot = x % 8 === 0 && y % 4 === 2 ? 1 : 0
        if (depth * 0.55 + tileDot * 0.25 > thresh) {
          inColor = [inColor[0] - 9, inColor[1] - 8, inColor[2] - 2]
          outColor = [outColor[0] - 8, outColor[1] - 8, outColor[2] - 7]
        }
      }

      p.setBg(x, y, inColor, outColor)
    }
  }
}

function drawAct1MorningApartment(p: PixelWorldPainter, timeSec: number) {
  for (let y = 0; y < 78; y++) {
    for (let x = 0; x < B_MORNING_SUBWAY; x++) {
      const grad = y / 77
      const dither = grad > bayerThreshold(x, y) ? 1 : 0
      const inWall: [number, number, number] = dither ? [52, 44, 68] : [74, 58, 84]
      const outWall: [number, number, number] = dither ? [72, 74, 78] : [86, 88, 92]
      p.setBg(x, y, inWall, outWall)
    }
  }

  for (let y = 0; y < 78; y++) {
    p.setBg(B_MORNING_SUBWAY - 1, y, [34, 30, 46], [56, 58, 62])
  }

  // Blinds window (百叶窗) x=10..36, y=12..48
  p.fillRectBg(9, 11, 29, 39, [42, 36, 54], [58, 60, 64])
  for (let y = 13; y < 48; y++) {
    const isSlat = y % 4 < 2
    for (let x = 11; x < 36; x++) {
      if (isSlat) {
        const slatEdge = y % 4 === 0
        p.setBg(
          x,
          y,
          slatEdge ? [138, 114, 116] : [104, 86, 92],
          slatEdge ? [102, 104, 108] : [86, 88, 92]
        )
      } else {
        const sunPulse = 0.88 + 0.12 * Math.sin(timeSec * 1.4 + x * 0.15)
        p.setBg(
          x,
          y,
          [250 * sunPulse, 204 * sunPulse, 132 * sunPulse],
          [148, 150, 154],
          [85 * sunPulse, 58 * sunPulse, 22 * sunPulse],
          [16, 16, 16]
        )
      }
    }
  }
  // Slanted Bayer-dithered morning sun rays
  for (let y = 49; y < 77; y++) {
    const shift = Math.floor((y - 49) * 0.55)
    for (let x = 12 + shift; x < 35 + shift; x++) {
      if (x >= B_MORNING_SUBWAY - 2) continue
      const fade = 1 - (y - 49) / 30
      if (fade * 0.6 > bayerThreshold(x, y)) {
        p.blendInsideBg(x, y, [242, 186, 108], 0.34, [24, 16, 6])
        p.blendOutsideBg(x, y, [118, 120, 124], 0.32)
      }
    }
  }

  // LD Wall Painting (LD画 -> 镜内霓虹画) x=43..70, y=15..38
  p.fillRectBg(43, 15, 28, 24, [30, 26, 44], [50, 52, 56])
  p.fillRectBg(45, 17, 24, 20, [16, 18, 32], [72, 74, 78])
  const neonPulse = 0.82 + 0.18 * Math.sin(timeSec * 3.0)
  for (let x = 43; x < 71; x++) {
    p.setInsideOnly(x, 15, [56, 238, 255], [22 * neonPulse, 155 * neonPulse, 195 * neonPulse])
    p.setInsideOnly(x, 38, [248, 82, 200], [185 * neonPulse, 30 * neonPulse, 145 * neonPulse])
  }
  for (let y = 16; y < 38; y++) {
    p.setInsideOnly(43, y, [56, 238, 255], [18 * neonPulse, 140 * neonPulse, 185 * neonPulse])
    p.setInsideOnly(70, y, [248, 82, 200], [175 * neonPulse, 26 * neonPulse, 138 * neonPulse])
  }
  // Crisp 2x pixel "LD" glyph centered inside frame
  const ldGlyph = [
    '1.....111.',
    '1.....1..1',
    '1.....1..1',
    '1.....1..1',
    '1111..111.',
  ]
  for (let gy = 0; gy < ldGlyph.length; gy++) {
    for (let gx = 0; gx < ldGlyph[gy].length; gx++) {
      if (ldGlyph[gy][gx] === '1') {
        const hueCol: [number, number, number] = gx < 5 ? [72, 246, 255] : [252, 102, 218]
        for (let sy = 0; sy < 2; sy++) {
          for (let sx = 0; sx < 2; sx++) {
            p.setBg(
              47 + gx * 2 + sx,
              22 + gy * 2 + sy,
              hueCol,
              [124, 126, 130],
              [hueCol[0] * 0.55, hueCol[1] * 0.55, hueCol[2] * 0.55],
              [0, 0, 0]
            )
          }
        }
      }
    }
  }

  // Side table & Coffee Mug (咖啡 -> 咖啡爆星) x=75..93, y=56..77
  p.fillRectFg(75, 64, 18, 3, [156, 106, 70], [102, 104, 108])
  p.fillRectFg(77, 67, 3, 11, [112, 74, 52], [82, 84, 88])
  p.fillRectFg(88, 67, 3, 11, [112, 74, 52], [82, 84, 88])
  // Ceramic mug
  p.fillRectFg(79, 55, 9, 9, [246, 232, 206], [138, 140, 144], [30, 22, 12], [0, 0, 0])
  p.fillRectFg(88, 57, 2, 5, [226, 204, 170], [122, 124, 128])
  p.fillRectFg(80, 55, 7, 2, [142, 72, 32], [72, 74, 78])

  // Outside: crisp faint steam wisps
  const steamOff = Math.floor(timeSec * 3) % 4
  p.fillRectBg(82, 50 - (steamOff % 2) * 2, 2, 2, [0, 0, 0], [134, 136, 140])
  p.fillRectBg(85, 46 - ((steamOff + 1) % 2) * 2, 2, 2, [0, 0, 0], [120, 122, 126])

  // Inside: Crisp Coffee Bursting Stars (咖啡爆星)
  const starCycle = timeSec * 2.8
  const stars: Array<[number, number, number]> = [
    [77, 48, 0],
    [83, 44, 1.3],
    [89, 47, 2.4],
    [80, 50, 3.6],
    [86, 41, 4.7],
  ]
  for (const [sx, sy, phase] of stars) {
    const tw = Math.sin(starCycle + phase)
    if (tw > -0.15) {
      const lift = Math.floor(((starCycle + phase) % 4) * 1.1)
      const col: [number, number, number] = tw > 0.5 ? [255, 246, 150] : [255, 188, 82]
      const em: [number, number, number] = [col[0] * 0.75, col[1] * 0.7, 36]
      p.setInsideOnly(sx, sy - lift, col, em)
      if (tw > 0.45) {
        p.setInsideOnly(sx - 1, sy - lift, col, em)
        p.setInsideOnly(sx + 1, sy - lift, col, em)
        p.setInsideOnly(sx, sy - lift - 1, col, em)
        p.setInsideOnly(sx, sy - lift + 1, col, em)
      }
    }
  }
}

function drawAct2MorningSubway(p: PixelWorldPainter, timeSec: number) {
  for (let y = 0; y < 78; y++) {
    for (let x = B_MORNING_SUBWAY; x < B_OFFICE; x++) {
      const dither = y / 77 > bayerThreshold(x, y) ? 1 : 0
      const inCol: [number, number, number] = dither ? [30, 48, 74] : [44, 68, 102]
      const outCol: [number, number, number] = dither ? [66, 68, 72] : [78, 80, 84]
      p.setBg(x, y, inCol, outCol)
    }
  }

  // Ceiling light strips
  for (let x = B_MORNING_SUBWAY + 4; x < B_OFFICE - 4; x += 6) {
    p.fillRectBg(x, 4, 4, 2, [196, 248, 255], [136, 138, 142], [90, 170, 200], [16, 16, 18])
  }

  // Subway windows with crisp streaking tunnel lights (隧道光)
  p.fillRectBg(B_MORNING_SUBWAY + 4, 15, 42, 32, [16, 24, 40], [38, 40, 44])
  const streakOffset = Math.floor(timeSec * 64)
  for (let y = 18; y < 44; y++) {
    for (let x = B_MORNING_SUBWAY + 6; x < B_OFFICE - 6; x++) {
      const wx = (x + streakOffset) % 28
      if ((y === 23 || y === 24 || y === 34 || y === 35) && wx < 9) {
        const bright = wx < 4 ? 1 : 0.65
        p.setBg(
          x,
          y,
          [92 * bright, 234 * bright, 255 * bright],
          [142 * bright, 144 * bright, 148 * bright],
          [50 * bright, 165 * bright, 205 * bright],
          [24 * bright, 24 * bright, 26 * bright]
        )
      } else if ((y === 29 || y === 30) && (x + Math.floor(timeSec * 40)) % 22 < 5) {
        p.setBg(x, y, [255, 214, 128], [128, 130, 134], [130, 92, 24], [14, 14, 14])
      }
    }
  }

  // Handrail bar + swaying hand straps (拉环)
  p.fillRectBg(B_MORNING_SUBWAY + 2, 9, 46, 2, [132, 164, 196], [108, 110, 114])
  const sway = Math.round(Math.sin(timeSec * 3.1) * 1.5)
  for (const hx of [B_MORNING_SUBWAY + 10, B_MORNING_SUBWAY + 24, B_MORNING_SUBWAY + 38]) {
    p.fillRectFg(hx, 11, 2, 3, [142, 176, 208], [104, 106, 110])
    p.fillRectFg(hx - 1 + sway, 14, 4, 4, [72, 222, 246], [116, 118, 122], [18, 80, 105], [0, 0, 0])
  }

  // Subway bench seats
  p.fillRectFg(B_MORNING_SUBWAY + 2, 62, 12, 15, [54, 108, 146], [84, 86, 90])
  p.fillRectFg(B_OFFICE - 14, 62, 12, 15, [54, 108, 146], [84, 86, 90])
}

function drawAct3Office(p: PixelWorldPainter, timeSec: number, actInfo: ActInfo) {
  for (let y = 0; y < 78; y++) {
    for (let x = B_OFFICE; x < B_EVENING_SUBWAY; x++) {
      const dither = y / 77 > bayerThreshold(x, y) ? 1 : 0
      const inCol: [number, number, number] = dither ? [38, 42, 64] : [52, 56, 80]
      const outCol: [number, number, number] = dither ? [66, 68, 72] : [78, 80, 84]
      p.setBg(x, y, inCol, outCol)
    }
  }

  // Day/Night Office Window (昼夜窗) x=152..184, y=10..39
  p.fillRectBg(152, 10, 33, 30, [30, 34, 48], [52, 54, 58])
  const pDay = actInfo.actProgress
  let skyTop: [number, number, number] = [84, 176, 242]
  let skyBot: [number, number, number] = [174, 224, 255]
  if (pDay > 0.45 && pDay <= 0.78) {
    const t = (pDay - 0.45) / 0.33
    skyTop = mixRgb([84, 176, 242], [122, 66, 146], t)
    skyBot = mixRgb([174, 224, 255], [248, 138, 88], t)
  } else if (pDay > 0.78) {
    const t = (pDay - 0.78) / 0.22
    skyTop = mixRgb([122, 66, 146], [18, 22, 52], t)
    skyBot = mixRgb([248, 138, 88], [46, 40, 88], t)
  }
  for (let y = 12; y < 38; y++) {
    const wy = (y - 12) / 25
    for (let x = 154; x < 183; x++) {
      const useBot = wy > bayerThreshold(x, y) ? 1 : 0
      const col = useBot ? skyBot : skyTop
      const em: [number, number, number] =
        pDay > 0.78 ? [0, 0, 0] : [col[0] * 0.18, col[1] * 0.18, col[2] * 0.18]
      p.setBg(x, y, col, undefined, em)
    }
  }
  if (pDay <= 0.75) {
    const sunY = Math.round(16 + pDay * 18)
    p.fillRectBg(173, sunY, 5, 5, [255, 228, 128], [148, 150, 154], [140, 105, 28], [16, 16, 16])
  } else {
    p.fillRectBg(174, 16, 4, 4, [252, 236, 168], [144, 146, 150], [135, 118, 55], [14, 14, 14])
    p.setBg(159, 17, [224, 238, 255], [136, 138, 142], [110, 130, 170], [8, 8, 8])
    p.setBg(167, 23, [224, 238, 255], [136, 138, 142], [110, 130, 170], [8, 8, 8])
  }
  // Crisp window frame crossbars
  p.fillRectBg(154, 24, 29, 2, [34, 38, 52], [58, 60, 64])
  p.fillRectBg(168, 12, 2, 26, [34, 38, 52], [58, 60, 64])

  // Office Desk x=154..201, y=61..77
  p.fillRectFg(154, 61, 47, 4, [132, 108, 92], [96, 98, 102])
  p.fillRectFg(156, 65, 4, 13, [84, 72, 68], [72, 74, 78])
  p.fillRectFg(195, 65, 4, 13, [84, 72, 68], [72, 74, 78])

  // Crisp HD Monitor x=157..176, y=42..58 (镜内屏变眨眼橘猫)
  p.fillRectFg(164, 57, 6, 4, [72, 76, 92], [78, 80, 84])
  p.fillRectFg(157, 42, 20, 15, [42, 46, 62], [60, 62, 66])

  // Outside monitor screen: crisp gray spreadsheet bars
  for (let y = 44; y < 55; y++) {
    for (let x = 159; x < 175; x++) {
      const isRow = y % 3 === 1 && x < 172
      p.setOutsideOnly(x, y, isRow ? [118, 120, 124] : [70, 72, 76], [0, 0, 0], true)
    }
  }

  // Inside monitor screen: Crisp Blinking Orange Pixel Cat (眨眼橘猫)
  for (let y = 44; y < 55; y++) {
    for (let x = 159; x < 175; x++) {
      p.setInsideOnly(x, y, [22, 28, 46], [6, 10, 20], true)
    }
  }
  // Cat ears
  p.setInsideOnly(162, 45, [255, 160, 60], [95, 45, 8], true)
  p.setInsideOnly(163, 45, [255, 160, 60], [95, 45, 8], true)
  p.setInsideOnly(162, 46, [255, 170, 74], [95, 45, 8], true)
  p.setInsideOnly(163, 46, [255, 170, 74], [95, 45, 8], true)
  p.setInsideOnly(170, 45, [255, 160, 60], [95, 45, 8], true)
  p.setInsideOnly(171, 45, [255, 160, 60], [95, 45, 8], true)
  p.setInsideOnly(170, 46, [255, 170, 74], [95, 45, 8], true)
  p.setInsideOnly(171, 46, [255, 170, 74], [95, 45, 8], true)
  // Cat face
  for (let y = 47; y <= 53; y++) {
    for (let x = 162; x <= 171; x++) {
      const isCheek = y >= 50 && (x === 162 || x === 171)
      const isStripe = y === 47 && (x === 166 || x === 167)
      const col: [number, number, number] = isStripe
        ? [214, 104, 34]
        : isCheek
          ? [255, 184, 106]
          : [255, 158, 58]
      p.setInsideOnly(x, y, col, [85, 40, 8], true)
    }
  }
  // Pink cat nose & cute mouth
  p.setInsideOnly(166, 51, [255, 128, 156], [100, 40, 55], true)
  p.setInsideOnly(167, 51, [255, 128, 156], [100, 40, 55], true)
  p.setInsideOnly(165, 52, [140, 62, 20], [0, 0, 0], true)
  p.setInsideOnly(168, 52, [140, 62, 20], [0, 0, 0], true)
  // Crisp blinking cat eyes
  const isBlinking = timeSec % 2.8 > 2.58
  if (isBlinking) {
    p.setInsideOnly(163, 49, [92, 42, 14], [0, 0, 0], true)
    p.setInsideOnly(164, 49, [92, 42, 14], [0, 0, 0], true)
    p.setInsideOnly(169, 49, [92, 42, 14], [0, 0, 0], true)
    p.setInsideOnly(170, 49, [92, 42, 14], [0, 0, 0], true)
  } else {
    p.setInsideOnly(163, 49, [255, 248, 168], [175, 150, 55], true)
    p.setInsideOnly(164, 49, [36, 42, 54], [0, 0, 0], true)
    p.setInsideOnly(169, 49, [255, 248, 168], [175, 150, 55], true)
    p.setInsideOnly(170, 49, [36, 42, 54], [0, 0, 0], true)
  }

  // 17:00 Desk Lamp (17点台灯) x=186..199, y=44..60
  p.fillRectFg(192, 49, 2, 12, [118, 124, 144], [88, 90, 94])
  p.fillRectFg(187, 45, 12, 4, [224, 178, 86], [108, 110, 114])
  if (actInfo.isLampOn) {
    // Crisp glowing bulb edge
    p.fillRectFg(189, 49, 8, 2, [255, 242, 168], [148, 150, 154], [185, 140, 45], [22, 22, 22])
    // Delicate Bayer-dithered translucent light cone (no blurry wash!)
    for (let y = 51; y < 61; y++) {
      const spread = Math.floor((y - 50) * 1.1) + 4
      for (let x = 193 - spread; x <= 193 + spread; x++) {
        if (x < 181 || x > 201) continue
        if (0.58 - (y - 51) * 0.04 > bayerThreshold(x, y)) {
          p.blendInsideBg(x, y, [255, 214, 120], 0.36, [24, 16, 4])
          p.blendOutsideBg(x, y, [132, 134, 138], 0.28)
        }
      }
    }
  }
}

function drawAct4EveningSubway(p: PixelWorldPainter, timeSec: number) {
  for (let y = 0; y < 78; y++) {
    for (let x = B_EVENING_SUBWAY; x < B_NIGHT_APT; x++) {
      const dither = y / 77 > bayerThreshold(x, y) ? 1 : 0
      const inCol: [number, number, number] = dither ? [28, 22, 54] : [42, 32, 78]
      const outCol: [number, number, number] = dither ? [56, 58, 62] : [68, 70, 74]
      p.setBg(x, y, inCol, outCol)
    }
  }

  for (let x = B_EVENING_SUBWAY + 4; x < B_NIGHT_APT - 4; x += 8) {
    p.fillRectBg(x, 4, 4, 2, [214, 188, 255], [122, 124, 128], [90, 68, 155], [14, 14, 16])
  }

  // Night carriage windows (夜景车厢 -> 镜内紫罗兰星夜) x=208..249, y=15..46
  p.fillRectBg(208, 15, 42, 32, [20, 16, 38], [38, 40, 44])
  const scroll = Math.floor(timeSec * 14)
  for (let y = 17; y < 45; y++) {
    const wy = (y - 17) / 27
    for (let x = 210; x < 248; x++) {
      const useBot = wy > bayerThreshold(x, y) ? 1 : 0
      const skyIn: [number, number, number] = useBot ? [92, 42, 146] : [22, 14, 58]
      const skyOut: [number, number, number] = [28, 30, 34]
      p.setBg(x, y, skyIn, skyOut)

      if (y >= 36 && (x + scroll) % 12 < 2 && (y + x) % 4 === 0) {
        p.setOutsideOnly(x, y, [132, 134, 138], [18, 18, 20])
      }
      const starHash = ((x + Math.floor(scroll * 0.4)) * 37 + y * 19) % 53
      if (starHash === 0) {
        const tw = 0.7 + 0.3 * Math.sin(timeSec * 4 + x + y)
        p.setInsideOnly(x, y, [245 * tw, 212 * tw, 255], [140 * tw, 95 * tw, 185 * tw])
      }
    }
  }

  // Crisp Stardust Spirit Butterflies (星尘灵蝶)
  for (let i = 0; i < 3; i++) {
    const bx = Math.round(215 + i * 12 + Math.sin(timeSec * 1.9 + i * 2.1) * 5)
    const by = Math.round(25 + (i % 2) * 8 + Math.cos(timeSec * 2.7 + i * 1.5) * 4)
    const flap = Math.sin(timeSec * 11 + i * 2) > 0 ? 1 : 0
    const wingCol: [number, number, number] = i === 1 ? [126, 248, 255] : [236, 148, 255]
    const wingEm: [number, number, number] = i === 1 ? [70, 175, 210] : [155, 75, 195]
    p.setInsideOnly(bx, by, [255, 250, 224], [180, 165, 100])
    p.setInsideOnly(bx, by + 1, [255, 250, 224], [180, 165, 100])
    p.setInsideOnly(bx - 1, by - flap, wingCol, wingEm)
    p.setInsideOnly(bx - 2, by - flap, wingCol, wingEm)
    p.setInsideOnly(bx + 1, by - flap, wingCol, wingEm)
    p.setInsideOnly(bx + 2, by - flap, wingCol, wingEm)
    p.setInsideOnly(bx - 3, by + 2, [196, 146, 255], [90, 55, 150])
  }

  p.fillRectBg(B_EVENING_SUBWAY + 2, 9, 46, 2, [118, 92, 162], [96, 98, 102])
  p.fillRectFg(206, 62, 10, 15, [72, 52, 118], [76, 78, 82])
  p.fillRectFg(242, 62, 10, 15, [72, 52, 118], [76, 78, 82])
}

function drawAct5NightApartment(
  p: PixelWorldPainter,
  timeSec: number,
  actInfo: ActInfo,
  lensX: number
) {
  const isSleep = actInfo.isSleepPhase || lensX >= BOUNDARY_SLEEP
  for (let y = 0; y < 78; y++) {
    for (let x = B_NIGHT_APT; x < SCENE_WIDTH; x++) {
      const grad = y / 77
      const dither = grad > bayerThreshold(x, y) ? 1 : 0
      const isDreamZone = x >= B_SLEEP
      if (!isDreamZone) {
        const inCol: [number, number, number] = isSleep
          ? dither
            ? [18, 20, 42]
            : [26, 28, 56]
          : dither
            ? [40, 34, 64]
            : [56, 44, 78]
        const outCol: [number, number, number] = isSleep
          ? dither
            ? [32, 34, 38]
            : [40, 42, 46]
          : dither
            ? [58, 60, 64]
            : [70, 72, 76]
        p.setBg(x, y, inCol, outCol)
      } else {
        const inCol: [number, number, number] = dither ? [22, 22, 64] : [38, 28, 88]
        const outCol: [number, number, number] = dither ? [26, 28, 32] : [34, 36, 40]
        p.setBg(x, y, inCol, outCol)
      }
    }
  }

  // Night window x=268..291, y=14..40
  p.fillRectBg(268, 14, 24, 27, [24, 24, 44], [44, 46, 50])
  p.fillRectBg(270, 16, 20, 23, [14, 16, 42], [28, 30, 34])
  p.fillRectBg(282, 20, 3, 3, [252, 232, 152], [116, 118, 122], [125, 105, 40], [12, 12, 12])
  p.setBg(274, 22, [204, 228, 255], [96, 98, 102], [95, 115, 150], [0, 0, 0])

  // Cozy sofa / bed x=262..294, y=62..77
  p.fillRectFg(262, 62, 32, 15, [76, 62, 112], [68, 70, 74])
  p.fillRectFg(264, 58, 8, 6, [156, 134, 198], [94, 96, 100])

  // Standing lamp
  p.fillRectFg(258, 48, 2, 29, [110, 106, 128], [76, 78, 82])
  if (!isSleep) {
    p.fillRectFg(256, 42, 6, 6, [255, 206, 118], [114, 116, 120], [150, 105, 32], [16, 16, 16])
  } else {
    p.fillRectFg(256, 42, 6, 6, [62, 60, 88], [52, 54, 58])
  }

  // Inside Dream Sphere (镜内变梦境球): Dream clouds + crescent moon + orbiting spirit butterflies
  const cloudDrift = Math.sin(timeSec * 0.7) * 4
  const clouds: Array<[number, number, number]> = [
    [Math.round(308 + cloudDrift), 56, 22],
    [Math.round(330 - cloudDrift * 0.6), 49, 16],
  ]
  for (const [cx0, cy0, cw] of clouds) {
    for (let dy = -4; dy <= 2; dy++) {
      for (let dx = 0; dx < cw; dx++) {
        const dist = Math.abs(dx - cw / 2) / (cw / 2) + Math.abs(dy) * 0.25
        if (dist < 0.95 && 1 - dist > bayerThreshold(cx0 + dx, cy0 + dy) * 0.55) {
          p.setInsideOnly(cx0 + dx, cy0 + dy, [132, 124, 218], [32, 28, 86])
        }
      }
    }
  }

  // Crisp glowing crescent moon (弯月) centered around (326, 24)
  const moonX = 326
  const moonY = 24
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -8; dx <= 8; dx++) {
      const rOuter = Math.hypot(dx, dy)
      const rInner = Math.hypot(dx - 3.8, dy + 1.0)
      if (rOuter <= 7.8 && rInner >= 5.6) {
        p.setInsideOnly(moonX + dx, moonY + dy, [255, 242, 174], [175, 148, 62])
      }
    }
  }

  // Crisp spirit butterflies orbiting the crescent moon (灵蝶绕弯月)
  for (let i = 0; i < 3; i++) {
    const ang = timeSec * 1.8 + i * ((Math.PI * 2) / 3)
    const ox = Math.round(moonX + Math.cos(ang) * 14.5)
    const oy = Math.round(moonY + Math.sin(ang) * 10.2)
    const flap = Math.sin(timeSec * 10 + i) > 0 ? 1 : 0
    const wCol: [number, number, number] = i === 0 ? [126, 250, 255] : [238, 152, 255]
    const wEm: [number, number, number] = i === 0 ? [70, 180, 215] : [165, 80, 200]
    p.setInsideOnly(ox, oy, [255, 252, 225], [185, 170, 110])
    p.setInsideOnly(ox, oy + 1, [255, 252, 225], [185, 170, 110])
    p.setInsideOnly(ox - 1, oy - flap, wCol, wEm)
    p.setInsideOnly(ox - 2, oy - flap, wCol, wEm)
    p.setInsideOnly(ox + 1, oy - flap, wCol, wEm)
    p.setInsideOnly(ox + 2, oy - flap, wCol, wEm)
  }
}

function drawSleepingInBed(
  p: PixelWorldPainter,
  cx: number,
  baseY: number,
  timeSec: number
) {
  const breath = Math.sin(timeSec * 2.0) > 0.35 ? 1 : 0

  const woodIn: [number, number, number] = [126, 86, 68]
  const woodDarkIn: [number, number, number] = [94, 62, 50]
  const mattressIn: [number, number, number] = [212, 214, 232]
  const pillowIn: [number, number, number] = [238, 236, 250]
  const blanketIn: [number, number, number] = [104, 136, 216]
  const blanketFoldIn: [number, number, number] = [194, 212, 248]
  const skinIn: [number, number, number] = [255, 222, 194]
  const hairIn: [number, number, number] = [44, 42, 68]
  const hairHighlight: [number, number, number] = [74, 72, 108]

  // Bed headboard (left), footboard (right), and bed frame/legs
  p.fillRectFg(cx - 15, baseY - 17, 3, 18, woodIn, toSketchGray(...woodIn))
  p.fillRectFg(cx + 13, baseY - 11, 2, 12, woodIn, toSketchGray(...woodIn))
  p.fillRectFg(cx - 13, baseY - 5, 26, 3, woodDarkIn, toSketchGray(...woodDarkIn))
  // Mattress
  p.fillRectFg(cx - 12, baseY - 8, 25, 3, mattressIn, toSketchGray(...mattressIn))

  // Pillow under head
  p.fillRectFg(cx - 12, baseY - 12, 8, 4, pillowIn, toSketchGray(...pillowIn))

  // Lying protagonist head (facing upward on pillow, x = cx-11 .. cx-3, y = baseY-18 .. baseY-10)
  for (let dy = 0; dy < 9; dy++) {
    for (let dx = -11; dx <= -3; dx++) {
      const py = baseY - 18 + dy
      const px = cx + dx
      const isCorner = (dy === 0 || dy === 8) && (dx === -11 || dx === -3)
      if (isCorner) continue
      const isHair = dx <= -8 || (dy <= 1 && dx <= -5) || (dy >= 7 && dx <= -7)
      const col = isHair ? (dx === -10 && dy >= 2 && dy <= 5 ? hairHighlight : hairIn) : skinIn
      p.setFg(px, py, col, toSketchGray(...col))
    }
  }
  // Peaceful closed sleeping eye (horizontal lash line)
  p.setFg(cx - 6, baseY - 14, [38, 40, 56], [48, 50, 54])
  p.setFg(cx - 5, baseY - 14, [38, 40, 56], [48, 50, 54])

  // Cozy blanket covering torso & legs with slow breathing rise
  const topBlanketY = baseY - 15 - breath
  for (let y = topBlanketY; y <= baseY - 7; y++) {
    for (let x = cx - 3; x <= cx + 12; x++) {
      // Gentle tapered profile at foot end
      if (y === topBlanketY && x >= cx + 9) continue
      const isFold = x <= cx - 1
      const col = isFold ? blanketFoldIn : blanketIn
      p.setFg(x, y, col, toSketchGray(...col))
    }
  }

  // Floating Zzz directly above sleeping protagonist's head (both outside sketch & inside dream)
  drawFloatingZzz(p, cx - 7, baseY - 26, timeSec)
}

function drawFloatingZzz(
  p: PixelWorldPainter,
  baseX: number,
  baseY: number,
  timeSec: number
) {
  const float1 = Math.round(((timeSec * 3.2) % 7) * 0.8)
  const float2 = Math.round(((timeSec * 3.2 + 3.5) % 7) * 0.8)

  // Large 'Z' (5x5)
  const zx = baseX
  const zy = baseY - float1
  const z1In: [number, number, number] = [176, 244, 255]
  const z1Em: [number, number, number] = [80, 170, 215]
  const z1Out: [number, number, number] = [172, 176, 184]
  const z1OutEm: [number, number, number] = [20, 22, 26]
  for (let dx = 0; dx < 5; dx++) {
    p.setFg(zx + dx, zy, z1In, z1Out, z1Em, z1OutEm)
    p.setFg(zx + dx, zy + 4, z1In, z1Out, z1Em, z1OutEm)
  }
  p.setFg(zx + 3, zy + 1, z1In, z1Out, z1Em, z1OutEm)
  p.setFg(zx + 2, zy + 2, z1In, z1Out, z1Em, z1OutEm)
  p.setFg(zx + 1, zy + 3, z1In, z1Out, z1Em, z1OutEm)

  // Smaller 'z' (3x3) above and to the right
  const sx = baseX + 7
  const sy = baseY - 6 - float2
  const z2In: [number, number, number] = [228, 192, 255]
  const z2Em: [number, number, number] = [130, 88, 195]
  const z2Out: [number, number, number] = [142, 146, 154]
  const z2OutEm: [number, number, number] = [14, 16, 20]
  for (let dx = 0; dx < 3; dx++) {
    p.setFg(sx + dx, sy, z2In, z2Out, z2Em, z2OutEm)
    p.setFg(sx + dx, sy + 2, z2In, z2Out, z2Em, z2OutEm)
  }
  p.setFg(sx + 1, sy + 1, z2In, z2Out, z2Em, z2OutEm)
}

/**
 * Draws a crisp 2x HD pixel-art protagonist locked to sphere center (主角锁球心),
 * preserving the exact same pose across x = 49 / 74 / 102 / 127 with 4x4 Bayer dissolve.
 */
function drawProtagonistAndHeadIcons(
  p: PixelWorldPainter,
  lensX: number,
  timeSec: number,
  actInfo: ActInfo
) {
  const cx = Math.round(wrapTrackX(lensX) * SCENE_SCALE)
  const bob = Math.sin(timeSec * 3.2) > 0.65 ? 1 : 0
  const baseY = 77 // feet touch unified ground line y=78

  // In sleep state, protagonist lies in bed sleeping with floating Zzz instead of standing with battery
  if (actInfo.id === 'night-apartment' && actInfo.isSleepPhase) {
    drawSleepingInBed(p, cx, baseY, timeSec)
    return
  }

  const boundaries = [
    B_MORNING_SUBWAY,
    B_OFFICE,
    B_EVENING_SUBWAY,
    B_NIGHT_APT,
  ]
  let dissolveAlpha = 1
  for (const b of boundaries) {
    const dist = Math.abs(wrapTrackX(lensX) * SCENE_SCALE - b)
    if (dist < 5.5) {
      dissolveAlpha = dist / 5.5
      break
    }
  }

  let coatColor: [number, number, number] = [235, 158, 92]
  if (actInfo.id === 'morning-subway') coatColor = [56, 182, 224]
  else if (actInfo.id === 'office') coatColor = [78, 134, 224]
  else if (actInfo.id === 'evening-subway') coatColor = [152, 112, 228]
  else if (actInfo.id === 'night-apartment') {
    coatColor = actInfo.isSleepPhase ? [108, 138, 212] : [126, 176, 158]
  }
  const prevColor: [number, number, number] = [148, 152, 178]

  const skinIn: [number, number, number] = [255, 222, 194]
  const hairIn: [number, number, number] = [44, 42, 68]
  const hairHighlight: [number, number, number] = [74, 72, 108]
  const pantsIn: [number, number, number] = [46, 54, 86]
  const collarIn: [number, number, number] = [242, 246, 255]

  // Crisp Head (10x10 centered at cx, y = baseY-28 .. baseY-19)
  for (let dy = 0; dy < 10; dy++) {
    for (let dx = -5; dx <= 4; dx++) {
      const py = baseY - 28 + dy + bob
      const px = cx + dx
      const isCorner = (dy === 0 || dy === 9) && (dx === -5 || dx === 4)
      if (isCorner) continue
      const isHair = dy <= 3 || (dy === 4 && (dx <= -4 || dx >= 3)) || (dy === 5 && (dx === -5 || dx === 4))
      const col = isHair ? (dy === 1 && dx >= -2 && dx <= 1 ? hairHighlight : hairIn) : skinIn
      p.setFg(px, py, col, toSketchGray(col[0], col[1], col[2]))
    }
  }
  // Crisp Eyes (2px tall)
  p.setFg(cx - 3, baseY - 22 + bob, [30, 32, 48], [44, 46, 50])
  p.setFg(cx - 3, baseY - 23 + bob, [30, 32, 48], [44, 46, 50])
  p.setFg(cx + 2, baseY - 22 + bob, [30, 32, 48], [44, 46, 50])
  p.setFg(cx + 2, baseY - 23 + bob, [30, 32, 48], [44, 46, 50])

  // Crisp White Collar & Torso (10x10, y = baseY-18 .. baseY-9) with 4x4 Bayer dissolve
  for (let dy = 0; dy < 10; dy++) {
    for (let dx = -5; dx <= 4; dx++) {
      const py = baseY - 18 + dy + bob
      const px = cx + dx
      const isCollar = dy <= 1 && dx >= -2 && dx <= 1
      const isSleeveShadow = dy >= 2 && (dx === -5 || dx === 4)
      const useTarget = dissolveAlpha > bayerThreshold(px, py)
      const baseCoat = useTarget ? coatColor : mixRgb(prevColor, coatColor, 0.5)
      const col = isCollar
        ? collarIn
        : isSleeveShadow
          ? ([baseCoat[0] * 0.84, baseCoat[1] * 0.84, baseCoat[2] * 0.9] as [number, number, number])
          : baseCoat
      p.setFg(px, py, col, toSketchGray(col[0], col[1], col[2]))
    }
  }

  // Crisp Legs & Shoes (y = baseY-8 .. baseY)
  for (let dy = 0; dy < 9; dy++) {
    const py = baseY - 8 + dy
    const isShoe = dy >= 7
    const col: [number, number, number] = isShoe ? [34, 36, 52] : pantsIn
    const gCol = toSketchGray(col[0], col[1], col[2])
    p.setFg(cx - 3, py, col, gCol)
    p.setFg(cx - 2, py, col, gCol)
    p.setFg(cx + 1, py, col, gCol)
    p.setFg(cx + 2, py, col, gCol)
  }

  // --- Act-specific Inside-Lens Protagonist Accessories & Overhead Easter Eggs ---
  if (actInfo.id === 'morning-apartment') {
    drawCoffeeCupIcon(p, cx, baseY - 43 + bob, timeSec)
  } else if (actInfo.id === 'morning-subway') {
    // Crisp cyan noise-canceling headphones (青色降噪耳机)
    const headY = baseY - 24 + bob
    for (let dy = 0; dy < 4; dy++) {
      p.setInsideOnly(cx - 6, headY + dy, [64, 245, 255], [32, 165, 200], true)
      p.setInsideOnly(cx - 5, headY + dy, [46, 212, 236], [24, 130, 175], true)
      p.setInsideOnly(cx + 4, headY + dy, [46, 212, 236], [24, 130, 175], true)
      p.setInsideOnly(cx + 5, headY + dy, [64, 245, 255], [32, 165, 200], true)
    }
    for (let dx = -5; dx <= 4; dx++) {
      p.setInsideOnly(cx + dx, baseY - 29 + bob, [62, 232, 252], [28, 145, 185], true)
    }

    // Crisp floating music notes (音符)
    const n1Y = baseY - 42 - Math.round((timeSec * 5) % 7)
    const n2Y = baseY - 38 - Math.round((timeSec * 5 + 3) % 7)
    drawMusicNote(p, cx - 12, n1Y, [82, 248, 255], [45, 170, 205])
    drawMusicNote(p, cx + 10, n2Y, [255, 204, 96], [175, 120, 32])
  } else if (actInfo.id === 'office') {
    if (actInfo.isOvertime) {
      const blink = Math.sin(timeSec * 8.0) > -0.1
      if (blink) {
        drawBatteryIcon(p, cx, baseY - 41 + bob, 1, [255, 62, 82], [195, 26, 46])
      }
    } else {
      const bars = actInfo.actProgress < 0.35 ? 3 : actInfo.actProgress < 0.65 ? 2 : 1
      const col: [number, number, number] =
        bars === 3 ? [112, 238, 152] : bars === 2 ? [255, 208, 78] : [255, 132, 74]
      const em: [number, number, number] =
        bars === 3 ? [35, 150, 75] : bars === 2 ? [165, 115, 20] : [165, 60, 22]
      drawBatteryIcon(p, cx, baseY - 41 + bob, bars, col, em)
    }
  } else if (actInfo.id === 'evening-subway') {
    const houseBob = Math.round(Math.sin(timeSec * 2.5) * 1.5)
    drawLittleHouseIcon(p, cx, baseY - 42 + houseBob)
  } else if (actInfo.id === 'night-apartment') {
    drawBatteryIcon(p, cx, baseY - 41 + bob, 3, [84, 250, 148], [34, 175, 86])
  }
}

function drawCoffeeCupIcon(
  p: PixelWorldPainter,
  cx: number,
  topY: number,
  timeSec: number
) {
  const cupCol: [number, number, number] = [250, 236, 212]
  const cupShade: [number, number, number] = [218, 194, 166]
  const cupEm: [number, number, number] = [48, 34, 16]
  const coffeeTop: [number, number, number] = [148, 72, 32]
  const cremaCol: [number, number, number] = [212, 134, 68]
  const coffeeEm: [number, number, number] = [55, 28, 10]
  const saucerCol: [number, number, number] = [222, 212, 200]

  // Animated rising steam & golden morning sparkles above cup
  const sPhase = Math.floor(timeSec * 3.5) % 4
  const steamCol: [number, number, number] = [255, 232, 168]
  const steamEm: [number, number, number] = [140, 105, 38]
  p.setInsideOnly(cx - 2 + (sPhase % 2), topY + 1, steamCol, steamEm, true)
  p.setInsideOnly(cx - 2 + ((sPhase + 1) % 2), topY, steamCol, steamEm, true)
  p.setInsideOnly(cx + 1 - (sPhase % 2), topY + 1, steamCol, steamEm, true)
  p.setInsideOnly(cx + 1, topY - 1, [255, 244, 160], [175, 140, 42], true)

  // Coffee surface rim (y = topY + 3)
  for (let dx = -4; dx <= 3; dx++) {
    const isCrema = dx >= -1 && dx <= 1
    p.setInsideOnly(
      cx + dx,
      topY + 3,
      isCrema ? cremaCol : coffeeTop,
      coffeeEm,
      true
    )
  }

  // Cup body (y = topY + 4 .. topY + 8)
  for (let dy = 4; dy <= 8; dy++) {
    const inset = dy === 8 ? 1 : 0
    for (let dx = -4 + inset; dx <= 3 - inset; dx++) {
      const isRightShade = dx >= 2
      p.setInsideOnly(
        cx + dx,
        topY + dy,
        isRightShade ? cupShade : cupCol,
        cupEm,
        true
      )
    }
  }

  // Cup handle on the right (x = cx + 4 .. cx + 5, y = topY + 4 .. topY + 7)
  p.setInsideOnly(cx + 4, topY + 4, cupShade, cupEm, true)
  p.setInsideOnly(cx + 5, topY + 4, cupShade, cupEm, true)
  p.setInsideOnly(cx + 5, topY + 5, cupShade, cupEm, true)
  p.setInsideOnly(cx + 5, topY + 6, cupShade, cupEm, true)
  p.setInsideOnly(cx + 4, topY + 7, cupShade, cupEm, true)

  // Saucer plate underneath (y = topY + 9)
  for (let dx = -5; dx <= 4; dx++) {
    p.setInsideOnly(cx + dx, topY + 9, saucerCol, [28, 22, 14], true)
  }
}

function drawBatteryIcon(
  p: PixelWorldPainter,
  cx: number,
  topY: number,
  bars: number,
  fillCol: [number, number, number],
  fillEm: [number, number, number]
) {
  // Crisp 13x7 battery casing + terminal cap (inside lens)
  const x0 = cx - 6
  const x1 = cx + 6
  for (let x = x0; x <= x1; x++) {
    p.setInsideOnly(x, topY, [224, 232, 248], [32, 38, 56], true)
    p.setInsideOnly(x, topY + 6, [224, 232, 248], [32, 38, 56], true)
  }
  for (let y = topY + 1; y <= topY + 5; y++) {
    p.setInsideOnly(x0, y, [224, 232, 248], [32, 38, 56], true)
    p.setInsideOnly(x1, y, [224, 232, 248], [32, 38, 56], true)
  }
  // Terminal cap
  for (let y = topY + 2; y <= topY + 4; y++) {
    p.setInsideOnly(x1 + 1, y, [224, 232, 248], [32, 38, 56], true)
  }

  // Interior dark background + 3 distinct bar segments
  for (let y = topY + 1; y <= topY + 5; y++) {
    for (let x = x0 + 1; x <= x1 - 1; x++) {
      p.setInsideOnly(x, y, [18, 22, 34], [0, 0, 0], true)
    }
  }
  const fillCount = Math.max(0, Math.min(3, bars))
  for (let b = 0; b < 3; b++) {
    const bx0 = x0 + 2 + b * 3
    if (b < fillCount) {
      for (let y = topY + 2; y <= topY + 4; y++) {
        p.setInsideOnly(bx0, y, fillCol, fillEm, true)
        p.setInsideOnly(bx0 + 1, y, fillCol, fillEm, true)
      }
    } else {
      for (let y = topY + 2; y <= topY + 4; y++) {
        p.setInsideOnly(bx0, y, [38, 44, 62], [0, 0, 0], true)
        p.setInsideOnly(bx0 + 1, y, [38, 44, 62], [0, 0, 0], true)
      }
    }
  }
}

function drawMusicNote(
  p: PixelWorldPainter,
  x: number,
  y: number,
  col: [number, number, number],
  em: [number, number, number]
) {
  // Crisp 2x note head + stem + flag
  p.setInsideOnly(x, y + 4, col, em, true)
  p.setInsideOnly(x + 1, y + 4, col, em, true)
  p.setInsideOnly(x, y + 5, col, em, true)
  p.setInsideOnly(x + 1, y + 5, col, em, true)
  for (let dy = 0; dy <= 4; dy++) {
    p.setInsideOnly(x + 2, y + dy, col, em, true)
  }
  p.setInsideOnly(x + 3, y, col, em, true)
  p.setInsideOnly(x + 4, y + 1, col, em, true)
}

function drawLittleHouseIcon(p: PixelWorldPainter, cx: number, topY: number) {
  const roof: [number, number, number] = [255, 148, 86]
  const roofEm: [number, number, number] = [160, 75, 32]
  const wall: [number, number, number] = [255, 240, 204]
  const wallEm: [number, number, number] = [110, 95, 58]
  // Pitched roof (5 rows)
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = -dy; dx <= dy; dx++) {
      p.setInsideOnly(cx + dx, topY + dy, roof, roofEm, true)
    }
  }
  // Body & warm glowing door
  for (let dy = 5; dy <= 9; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const isDoor = dy >= 7 && dx >= -1 && dx <= 1
      p.setInsideOnly(
        cx + dx,
        topY + dy,
        isDoor ? [255, 204, 76] : wall,
        isDoor ? [185, 120, 24] : wallEm,
        true
      )
    }
  }
}

function drawGamepadIcon(p: PixelWorldPainter, cx: number, topY: number, timeSec: number) {
  const bodyIn: [number, number, number] = [232, 238, 255]
  const bodyShade: [number, number, number] = [176, 186, 224]
  const bodyEm: [number, number, number] = [56, 72, 130]
  const outBody: [number, number, number] = [174, 178, 188]
  const pulse = 0.8 + 0.2 * Math.sin(timeSec * 4.5)

  // Controller top bar & center body (y = topY + 1 .. topY + 5)
  for (let dy = 1; dy <= 5; dy++) {
    const xStart = dy === 1 ? -5 : -6
    const xEnd = dy === 1 ? 5 : 6
    for (let dx = xStart; dx <= xEnd; dx++) {
      const col = dy >= 4 ? bodyShade : bodyIn
      p.setFg(cx + dx, topY + dy, col, outBody, bodyEm, [10, 12, 16])
    }
  }

  // Left & right ergonomic grips (y = topY + 6 .. topY + 8)
  for (let dy = 6; dy <= 8; dy++) {
    const w = dy === 8 ? 2 : 3
    for (let i = 0; i < w; i++) {
      p.setFg(cx - 6 + i, topY + dy, bodyShade, outBody, bodyEm, [10, 12, 16])
      p.setFg(cx + 6 - i, topY + dy, bodyShade, outBody, bodyEm, [10, 12, 16])
    }
  }

  // Glowing D-pad (left)
  const dpadIn: [number, number, number] = [64, 240, 255]
  const dpadEm: [number, number, number] = [28 * pulse, 165 * pulse, 210 * pulse]
  p.setFg(cx - 4, topY + 3, dpadIn, [110, 114, 122], dpadEm)
  p.setFg(cx - 3, topY + 2, dpadIn, [110, 114, 122], dpadEm)
  p.setFg(cx - 3, topY + 3, dpadIn, [110, 114, 122], dpadEm)
  p.setFg(cx - 3, topY + 4, dpadIn, [110, 114, 122], dpadEm)
  p.setFg(cx - 2, topY + 3, dpadIn, [110, 114, 122], dpadEm)

  // Glowing ABXY buttons (right)
  p.setFg(cx + 3, topY + 2, [255, 110, 196], [116, 120, 128], [190 * pulse, 45 * pulse, 130 * pulse])
  p.setFg(cx + 4, topY + 3, [255, 212, 86], [128, 132, 140], [185 * pulse, 135 * pulse, 28 * pulse])
  p.setFg(cx + 2, topY + 3, [96, 232, 255], [118, 122, 130], [42 * pulse, 160 * pulse, 200 * pulse])
  p.setFg(cx + 3, topY + 4, [112, 246, 152], [122, 126, 134], [48 * pulse, 175 * pulse, 88 * pulse])
}

function drawRestDayFloor(p: PixelWorldPainter, isNight: boolean) {
  for (let y = 78; y < SCENE_HEIGHT; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const thresh = bayerThreshold(x, y)
      const isTopEdge = y === 78
      const isTrim = y === 79 || y === 80
      let inColor: [number, number, number] = isNight
        ? isTopEdge
          ? [86, 74, 96]
          : isTrim
            ? [54, 46, 66]
            : [28, 24, 40]
        : isTopEdge
          ? [178, 134, 96]
          : isTrim
            ? [124, 88, 64]
            : [68, 48, 44]
      let outColor: [number, number, number] = isTopEdge
        ? [134, 136, 140]
        : isTrim
          ? [92, 94, 98]
          : [58, 60, 65]

      if (y >= 82) {
        const depth = (y - 82) / 18
        const plankSeam = (x + (Math.floor((y - 82) / 4) % 2) * 12) % 24 === 0 || y % 4 === 2 ? 1 : 0
        if (depth * 0.45 + plankSeam * 0.25 > thresh) {
          inColor = [inColor[0] - 8, inColor[1] - 6, inColor[2] - 4]
          outColor = [outColor[0] - 8, outColor[1] - 8, outColor[2] - 7]
        }
      }

      p.setBg(x, y, inColor, outColor)
    }
  }
}

function drawRestDayGamingRoom(p: PixelWorldPainter, timeSec: number, isNight: boolean) {
  // Cozy apartment wall across full 352px width (warm-indigo by day, deep midnight by night)
  for (let y = 0; y < 78; y++) {
    for (let x = 0; x < SCENE_WIDTH; x++) {
      const grad = y / 77
      const dither = grad > bayerThreshold(x, y) ? 1 : 0
      const inWall: [number, number, number] = isNight
        ? dither
          ? [18, 18, 34]
          : [28, 26, 48]
        : dither
          ? [42, 38, 64]
          : [62, 52, 82]
      const outWall: [number, number, number] = dither ? [66, 68, 74] : [80, 82, 88]
      p.setBg(x, y, inWall, outWall)
    }
  }

  const nightDim = isNight ? 0.5 : 1

  // Two cozy room bays tiled seamlessly (offset 0 and 176)
  for (const offsetX of [0, 176]) {
    // Window: bright daylight sky by day, starry night sky by night
    const wx = offsetX + 18
    p.fillRectBg(wx, 12, 34, 34, isNight ? [20, 20, 36] : [34, 32, 52], [54, 56, 60])
    if (isNight) {
      p.fillRectBg(wx + 2, 14, 30, 30, [14, 22, 52], [44, 46, 52], [4, 8, 20])
      // Twinkling stars & crescent moon
      const twinkle = 0.75 + 0.25 * Math.sin(timeSec * 2.4 + offsetX)
      p.setBg(wx + 10, 19, [232, 240, 255], [140, 142, 146], [85 * twinkle, 95 * twinkle, 130 * twinkle])
      p.setBg(wx + 22, 22, [232, 240, 255], [140, 142, 146], [85 * twinkle, 95 * twinkle, 130 * twinkle])
      p.setBg(wx + 12, 35, [212, 224, 255], [130, 132, 136], [65 * twinkle, 75 * twinkle, 110 * twinkle])
      // Moon
      p.fillRectBg(wx + 21, 33, 3, 4, [246, 228, 158], [148, 150, 154], [90, 78, 36])
      p.setBg(wx + 23, 34, [14, 22, 52], [44, 46, 52])
      p.setBg(wx + 23, 35, [14, 22, 52], [44, 46, 52])
    } else {
      const skyGlow = 0.9 + 0.1 * Math.sin(timeSec * 0.9)
      p.fillRectBg(
        wx + 2,
        14,
        30,
        30,
        [112 * skyGlow, 178 * skyGlow, 224 * skyGlow],
        [138, 140, 144],
        [24, 48, 72],
        [10, 10, 12]
      )
    }
    // Window crossbars & curtains
    p.fillRectBg(wx + 16, 14, 2, 30, isNight ? [28, 28, 46] : [48, 44, 68], [64, 66, 70])
    p.fillRectBg(wx + 2, 28, 30, 2, isNight ? [28, 28, 46] : [48, 44, 68], [64, 66, 70])
    p.fillRectBg(
      wx + 2,
      14,
      5,
      30,
      [132 * nightDim, 92 * nightDim, 128 * (isNight ? 0.65 : 1)],
      [94, 96, 100]
    )
    p.fillRectBg(
      wx + 27,
      14,
      5,
      30,
      [132 * nightDim, 92 * nightDim, 128 * (isNight ? 0.65 : 1)],
      [94, 96, 100]
    )

    // Pixel landscape painting in warm wooden frame (26x20 at px, y=16..35)
    const px = offsetX + 74
    p.fillRectBg(px, 16, 26, 20, [132 * nightDim, 90 * nightDim, 56 * nightDim], [76, 78, 82])
    p.fillRectBg(px + 1, 17, 24, 18, [164 * nightDim, 118 * nightDim, 76 * nightDim], [92, 94, 98])
    if (offsetX === 0) {
      // Left painting: Sunset mountains & lake
      for (let dy = 0; dy < 16; dy++) {
        for (let dx = 0; dx < 22; dx++) {
          const x = px + 2 + dx
          const y = 18 + dy
          let col: [number, number, number]
          let em: [number, number, number] = [0, 0, 0]
          if (dy < 4) {
            col = [232, 114, 108]
          } else if (dy < 8) {
            col = [248, 166, 98]
          } else if (dy < 11) {
            col = [252, 212, 128]
          } else {
            col = dx >= 8 && dx <= 12 && dy % 2 === 1 ? [255, 224, 140] : [76, 124, 178]
          }
          const sdx = dx - 10
          const sdy = dy - 6
          if (sdx * sdx + sdy * sdy <= 4 && dy < 11) {
            col = [255, 240, 168]
            if (!isNight) em = [110, 80, 20]
          }
          const m1 = 11 - Math.max(0, 5 - Math.abs(dx - 5))
          const m2 = 11 - Math.max(0, 6 - Math.abs(dx - 16))
          if (dy >= m1 && dy < 11) {
            col = [88, 62, 112]
          } else if (dy >= m2 && dy < 11) {
            col = [68, 48, 94]
          }
          const finalCol: [number, number, number] = [
            col[0] * nightDim,
            col[1] * nightDim,
            col[2] * (isNight ? 0.65 : 1),
          ]
          p.setBg(x, y, finalCol, toSketchGray(...col), em)
        }
      }
    } else {
      // Right painting: Sunny green hills & clouds
      for (let dy = 0; dy < 16; dy++) {
        for (let dx = 0; dx < 22; dx++) {
          const x = px + 2 + dx
          const y = 18 + dy
          let col: [number, number, number] = dy < 6 ? [102, 186, 242] : [136, 208, 248]
          let em: [number, number, number] = [0, 0, 0]
          if (
            (dy >= 2 && dy <= 4 && dx >= 3 && dx <= 8 && !(dy === 2 && (dx === 3 || dx === 8))) ||
            (dy >= 3 && dy <= 5 && dx >= 14 && dx <= 19 && !(dy === 3 && (dx === 14 || dx === 19)))
          ) {
            col = [248, 252, 255]
            if (!isNight) em = [30, 34, 42]
          }
          const h1 = 11 - Math.round(Math.sin((dx / 22) * Math.PI) * 3)
          const h2 = 13 - Math.round(Math.sin(((dx + 6) / 22) * Math.PI) * 2)
          if (dy >= h2) {
            col = [64, 152, 92]
          } else if (dy >= h1) {
            col = [94, 188, 114]
          }
          if ((dx === 16 && dy >= 7 && dy <= 10) || (dy === 9 && dx >= 15 && dx <= 17)) {
            col = [42, 108, 66]
          }
          const finalCol: [number, number, number] = [
            col[0] * nightDim,
            col[1] * nightDim,
            col[2] * (isNight ? 0.65 : 1),
          ]
          p.setBg(x, y, finalCol, toSketchGray(...col), em)
        }
      }
    }

    // Wall bookshelf with colorful game cases / books
    const sx = offsetX + 118
    p.fillRectBg(sx, 26, 36, 3, [126 * nightDim, 86 * nightDim, 62 * nightDim], [86, 88, 92])
    const bookColors: Array<[number, number, number]> = [
      [88, 196, 232],
      [242, 122, 146],
      [248, 202, 92],
      [128, 218, 152],
      [172, 136, 242],
    ]
    for (let b = 0; b < 5; b++) {
      const bx = sx + 3 + b * 6
      const bh = 8 + (b % 2) * 2
      const col = bookColors[b]
      p.fillRectBg(
        bx,
        26 - bh,
        4,
        bh,
        [col[0] * nightDim, col[1] * nightDim, col[2] * (isNight ? 0.65 : 1)],
        toSketchGray(...col)
      )
    }

    // Cozy potted plant on the floor
    const plx = offsetX + 144
    p.fillRectBg(plx, 66, 10, 12, [168 * nightDim, 96 * nightDim, 72 * nightDim], [96, 98, 102])
    p.fillRectBg(plx - 1, 65, 12, 2, [188 * nightDim, 114 * nightDim, 86 * nightDim], [108, 110, 114])
    p.fillRectBg(plx + 1, 56, 8, 9, [76 * nightDim, 178 * nightDim, 112 * nightDim], [94, 96, 100])
    p.fillRectBg(plx - 2, 58, 4, 5, [92 * nightDim, 198 * nightDim, 124 * nightDim], [102, 104, 108])
    p.fillRectBg(plx + 8, 59, 4, 5, [64 * nightDim, 158 * nightDim, 98 * nightDim], [86, 88, 92])

    // Floor lamp (warm glow by day, turned off by night)
    const lx = offsetX + 62
    p.fillRectBg(lx, 50, 2, 28, isNight ? [48, 48, 64] : [86, 82, 106], [76, 78, 82])
    p.fillRectBg(
      lx - 4,
      44,
      10,
      6,
      isNight ? [96, 86, 68] : [255, 214, 134],
      [136, 138, 142],
      isNight ? [0, 0, 0] : [110, 72, 22],
      [12, 12, 12]
    )
  }

  // Cozy bed on the right side of the room (x = 248..308, y = 55..77)
  const bedX = 248
  const bedW = 60
  const woodFrame: [number, number, number] = isNight ? [74, 52, 46] : [138, 92, 64]
  const woodDark: [number, number, number] = isNight ? [52, 36, 34] : [96, 62, 44]
  // Wooden headboard (right) & footboard (left) + legs
  p.fillRectFg(bedX + bedW - 5, 56, 5, 22, woodFrame, toSketchGray(...woodFrame))
  p.fillRectFg(bedX, 62, 4, 16, woodFrame, toSketchGray(...woodFrame))
  p.fillRectFg(bedX + 4, 71, bedW - 9, 4, woodDark, toSketchGray(...woodDark))
  // White mattress base
  p.fillRectFg(
    bedX + 4,
    67,
    bedW - 9,
    4,
    isNight ? [128, 134, 158] : [236, 240, 248],
    [148, 150, 154]
  )
  // Fluffy pillow on right near headboard
  p.fillRectFg(
    bedX + bedW - 18,
    62,
    12,
    5,
    isNight ? [146, 154, 182] : [248, 250, 255],
    [164, 166, 170]
  )
  p.fillRectFg(
    bedX + bedW - 17,
    63,
    10,
    3,
    isNight ? [124, 132, 162] : [224, 232, 248],
    [150, 152, 156]
  )
  // Cozy sage-teal blanket / duvet with folded top edge
  p.fillRectFg(
    bedX + 4,
    64,
    bedW - 22,
    6,
    isNight ? [56, 102, 114] : [98, 184, 174],
    [118, 120, 124]
  )
  p.fillRectFg(
    bedX + bedW - 21,
    64,
    4,
    6,
    isNight ? [124, 132, 158] : [236, 242, 250],
    [152, 154, 158]
  )
}

function drawNightDeskAndBedSleeper(p: PixelWorldPainter, cx: number, baseY: number, timeSec: number) {
  // 1. Empty gaming chair & powered-off computer desk at center (cx)
  const deskLeft = cx + 4
  const deskRight = cx + 24
  const chairDark: [number, number, number] = [28, 30, 48]
  p.fillRectFg(cx - 11, baseY - 25, 4, 18, chairDark, toSketchGray(...chairDark))
  p.fillRectFg(cx - 10, baseY - 24, 2, 4, [38, 96, 118], [80, 82, 86])
  p.fillRectFg(cx - 10, baseY - 8, 12, 3, chairDark, toSketchGray(...chairDark))
  p.fillRectFg(cx - 6, baseY - 5, 2, 4, [44, 48, 66], [72, 74, 78])
  p.fillRectFg(cx - 10, baseY - 1, 10, 2, [32, 34, 48], [56, 58, 62])

  const deskWood: [number, number, number] = [78, 56, 46]
  const deskLeg: [number, number, number] = [52, 38, 34]
  p.fillRectFg(deskLeft, baseY - 12, deskRight - deskLeft + 1, 3, deskWood, toSketchGray(...deskWood))
  p.fillRectFg(deskLeft + 1, baseY - 9, 2, 10, deskLeg, toSketchGray(...deskLeg))
  p.fillRectFg(deskRight - 2, baseY - 9, 2, 10, deskLeg, toSketchGray(...deskLeg))

  // Powered-off monitor with tiny standby LED
  const mx = deskLeft + 9
  p.fillRectFg(mx + 4, baseY - 15, 3, 3, [34, 38, 52], [62, 64, 68])
  p.fillRectFg(mx + 2, baseY - 13, 7, 1, [42, 46, 62], [74, 76, 80])
  p.fillRectFg(mx, baseY - 27, 11, 13, [22, 24, 38], [52, 54, 58])
  p.fillRectFg(mx + 1, baseY - 25, 9, 10, [14, 16, 26], [34, 36, 40])
  p.setFg(mx + 9, baseY - 15, [64, 210, 140], [110, 114, 120], [28, 120, 72])

  // 2. Protagonist lying in the bed on the right (bedX = 248, bedW = 60, pillow at 290..302)
  const breath = Math.sin(timeSec * 1.8) > 0.2 ? 1 : 0
  const skinIn: [number, number, number] = [212, 182, 162]
  const hairIn: [number, number, number] = [32, 32, 54]

  // Sleeping head resting on pillow (facing up/left, x = 289..298, y = 57..64)
  for (let dy = 0; dy < 7; dy++) {
    for (let dx = 0; dx < 9; dx++) {
      if ((dy === 0 || dy === 6) && (dx === 0 || dx === 8)) continue
      const isHair = dx >= 5 || dy <= 1
      const col = isHair ? hairIn : skinIn
      p.setFg(289 + dx, 57 + dy, col, toSketchGray(...col))
    }
  }
  // Closed peaceful sleeping eye
  p.setFg(291, 61, [24, 26, 42], [44, 46, 50])
  p.setFg(292, 61, [24, 26, 42], [44, 46, 50])

  // Cozy blanket bulge rising gently with breathing over torso & legs
  const blanketTop = 62 - breath
  for (let y = blanketTop; y <= 69; y++) {
    for (let x = 254; x <= 288; x++) {
      if (y === blanketTop && (x <= 256 || x >= 286)) continue
      const isFold = x >= 285
      const col: [number, number, number] = isFold ? [146, 156, 186] : [68, 124, 138]
      p.setFg(x, y, col, toSketchGray(...col))
    }
  }

  // Floating Zzz above sleeping protagonist's head
  drawFloatingZzz(p, 286, 45, timeSec)
}

function drawSittingGamerAndGamepad(
  p: PixelWorldPainter,
  cx: number,
  baseY: number,
  timeSec: number
) {
  const bob = Math.sin(timeSec * 4.2) > 0.55 ? 1 : 0
  const deskLeft = cx + 4
  const deskRight = cx + 24

  // --- Gaming Chair (behind & supporting seated protagonist) ---
  const chairDark: [number, number, number] = [44, 48, 72]
  const chairAccent: [number, number, number] = [74, 206, 232]
  // Chair backrest & headrest
  p.fillRectFg(cx - 11, baseY - 25, 4, 18, chairDark, toSketchGray(...chairDark))
  p.fillRectFg(cx - 10, baseY - 24, 2, 4, chairAccent, toSketchGray(...chairAccent), [18, 95, 120])
  // Chair seat cushion
  p.fillRectFg(cx - 10, baseY - 8, 12, 3, chairDark, toSketchGray(...chairDark))
  // Chair stem & caster base
  p.fillRectFg(cx - 6, baseY - 5, 2, 4, [72, 76, 98], [72, 74, 78])
  p.fillRectFg(cx - 10, baseY - 1, 10, 2, [48, 52, 70], [56, 58, 62])

  // --- Sitting Protagonist (facing right toward monitor) ---
  const skinIn: [number, number, number] = [255, 222, 194]
  const hairIn: [number, number, number] = [44, 42, 68]
  const hairHighlight: [number, number, number] = [74, 72, 108]
  const hoodieIn: [number, number, number] = [96, 194, 168]
  const hoodieShade: [number, number, number] = [72, 156, 136]
  const pantsIn: [number, number, number] = [46, 54, 86]

  // Head (10x10 centered around cx - 3, y = baseY - 29 .. baseY - 20)
  const hx = cx - 3
  for (let dy = 0; dy < 10; dy++) {
    for (let dx = -4; dx <= 5; dx++) {
      const isCorner = (dy === 0 || dy === 9) && (dx === -4 || dx === 5)
      if (isCorner) continue
      const isHair = dy <= 3 || (dy === 4 && dx <= -2) || (dy === 5 && dx <= -3)
      const col = isHair ? (dy === 1 && dx >= -2 && dx <= 2 ? hairHighlight : hairIn) : skinIn
      p.setFg(hx + dx, baseY - 29 + dy + bob, col, toSketchGray(...col))
    }
  }
  // Eyes looking right toward screen
  p.setFg(hx + 2, baseY - 24 + bob, [30, 32, 48], [44, 46, 50])
  p.setFg(hx + 2, baseY - 23 + bob, [30, 32, 48], [44, 46, 50])

  // Seated Hoodie Torso
  for (let dy = 0; dy < 10; dy++) {
    for (let dx = -4; dx <= 3; dx++) {
      const col = dx <= -3 ? hoodieShade : hoodieIn
      p.setFg(hx + dx, baseY - 19 + dy + bob, col, toSketchGray(...col))
    }
  }

  // Arms reaching forward to controller/desk
  const handJitter = Math.sin(timeSec * 10) > 0.2 ? 0 : 1
  p.fillRectFg(hx + 2, baseY - 15 + bob, 6, 3, hoodieIn, toSketchGray(...hoodieIn))
  p.fillRectFg(hx + 7, baseY - 14 + handJitter, 3, 2, skinIn, toSketchGray(...skinIn))

  // Seated Legs & Shoes
  p.fillRectFg(hx - 2, baseY - 10, 8, 3, pantsIn, toSketchGray(...pantsIn))
  p.fillRectFg(hx + 4, baseY - 8, 3, 7, pantsIn, toSketchGray(...pantsIn))
  p.fillRectFg(hx + 4, baseY - 2, 4, 2, [34, 36, 52], [44, 46, 50])

  // --- Computer Desk & Glowing Gaming Monitor ---
  const deskWood: [number, number, number] = [148, 102, 72]
  const deskLeg: [number, number, number] = [94, 64, 48]
  // Desk top & legs
  p.fillRectFg(deskLeft, baseY - 12, deskRight - deskLeft + 1, 3, deskWood, toSketchGray(...deskWood))
  p.fillRectFg(deskLeft + 1, baseY - 9, 2, 10, deskLeg, toSketchGray(...deskLeg))
  p.fillRectFg(deskRight - 2, baseY - 9, 2, 10, deskLeg, toSketchGray(...deskLeg))

  // RGB Keyboard glow on desk
  const rgbShift = Math.sin(timeSec * 3.2) * 0.5 + 0.5
  p.setFg(
    deskLeft + 4,
    baseY - 13,
    [80 + 140 * rgbShift, 220, 255 - 80 * rgbShift],
    [130, 134, 140],
    [35 + 70 * rgbShift, 120, 160]
  )
  p.setFg(
    deskLeft + 5,
    baseY - 13,
    [255 - 90 * rgbShift, 120, 220],
    [130, 134, 140],
    [130, 45, 135]
  )
  p.setFg(deskLeft + 6, baseY - 13, [120, 245, 165], [130, 134, 140], [45, 140, 85])

  // Monitor stand & frame
  const mx = deskLeft + 9
  p.fillRectFg(mx + 4, baseY - 15, 3, 3, [54, 58, 76], [62, 64, 68])
  p.fillRectFg(mx + 2, baseY - 13, 7, 1, [68, 72, 92], [74, 76, 80])
  p.fillRectFg(mx, baseY - 27, 11, 13, [34, 38, 56], [52, 54, 58])

  // Animated colorful game screen
  const frameTick = Math.floor(timeSec * 6) % 3
  for (let sy = baseY - 25; sy <= baseY - 16; sy++) {
    for (let sx = mx + 1; sx <= mx + 9; sx++) {
      const isSprite =
        (sy === baseY - 20 + (frameTick % 2) && sx >= mx + 3 && sx <= mx + 5) ||
        (sy === baseY - 22 && sx === mx + 7)
      const screenCol: [number, number, number] = isSprite
        ? [255, 226, 98]
        : sy < baseY - 21
          ? [52, 164, 248]
          : [92, 74, 198]
      const screenEm: [number, number, number] = isSprite
        ? [175, 135, 28]
        : sy < baseY - 21
          ? [24, 96, 165]
          : [48, 34, 130]
      p.setFg(sx, sy, screenCol, toSketchGray(...screenCol), screenEm, [10, 10, 12])
    }
  }

  // --- Floating Gamepad Icon Above Head ---
  const iconFloat = Math.round(Math.sin(timeSec * 2.8) * 1.4)
  drawGamepadIcon(p, hx, baseY - 43 + iconFloat, timeSec)
}

export function renderDualWorldFrame(
  buffers: DualWorldBuffers,
  lensX: number,
  timeSec: number,
  actInfo: ActInfo
) {
  const painter = new PixelWorldPainter(buffers)
  painter.clear()

  if (actInfo.id === 'rest-gaming') {
    const isNight = actInfo.isSleepPhase
    drawRestDayGamingRoom(painter, timeSec, isNight)
    drawRestDayFloor(painter, isNight)
    if (isNight) {
      drawNightDeskAndBedSleeper(painter, Math.round(SCENE_WIDTH / 2), 77, timeSec)
    } else {
      drawSittingGamerAndGamepad(painter, Math.round(SCENE_WIDTH / 2), 77, timeSec)
    }
    painter.applyForegroundLightingAndOutline()
    return
  }

  drawAct1MorningApartment(painter, timeSec)
  drawAct2MorningSubway(painter, timeSec)
  drawAct3Office(painter, timeSec, actInfo)
  drawAct4EveningSubway(painter, timeSec)
  drawAct5NightApartment(painter, timeSec, actInfo, lensX)

  drawUnifiedGround(painter)
  drawProtagonistAndHeadIcons(painter, lensX, timeSec, actInfo)
  painter.applyForegroundLightingAndOutline()
}
