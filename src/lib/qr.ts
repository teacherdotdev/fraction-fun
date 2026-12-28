// A student link as a QR code. The encoding comes from qrcode-generator; this only turns
// its grid of squares ("modules") into something to draw or download.

import qrcode from 'qrcode-generator'

/** Blank margin round the code, in modules: scanners need it to find the edges. */
const QUIET = 4

export type Qr = {
  /** Modules along a side, margin included. */
  size: number
  /** Every dark module, as one SVG path. */
  path: string
}

/**
 * The code for some text, or null if it's too long for one. A student link carries its
 * whole activity, so it's long: the lowest error correction keeps the modules as few,
 * and so as big, as they can be, which matters most for a camera across a classroom.
 */
export function makeQr(text: string): Qr | null {
  const code = qrcode(0, 'L')
  code.addData(text)
  try {
    code.make()
  } catch {
    return null
  }
  const count = code.getModuleCount()
  let path = ''
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (code.isDark(r, c)) path += `M${c + QUIET} ${r + QUIET}h1v1h-1z`
    }
  }
  return { size: count + QUIET * 2, path }
}

/** The code as a PNG, big enough to stay sharp in a slide or on a handout. */
export function qrPng(qr: Qr): Promise<Blob | null> {
  const scale = Math.ceil(1000 / qr.size)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = qr.size * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(scale, scale)
  ctx.fillStyle = '#000'
  ctx.fill(new Path2D(qr.path))
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
