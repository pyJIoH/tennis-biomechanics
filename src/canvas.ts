import { clamp, joints, mediaURL, midpoint } from './model.ts'
import type { Clip, Frame, Layers, Point, Region, Session, Tracking } from './model.ts'
import { legSide, measure, sides } from './serve.ts'
import { flightFrames } from './flight.ts'

import { bones } from './guide.ts'
import type { Guide } from './guide.ts'

export type Scene = {
  c: Clip
  s: Session
  t: Tracking
  i: number
  layers: Layers
  fit: boolean
  guide?: Guide
  blue?: boolean
  mirror?: boolean
  edit?: string
  flightTool?: 'a' | 'b' | 'ball'
}
export function view({ c, s, fit, layers, t }: Scene, w: number, h: number) {
  let [x, y, a, b] = s.region ?? [0, 0, c.width, c.height]
  if (fit || !s.region) {
    x = y = 0
    a = c.width
    b = c.height
  } else if (layers.ball) {
    for (const row of Object.values(t.frames)) {
      const p = row.ball
      if (!p) continue
      if (y > p[1] - 80) {
        const top = Math.max(p[1] - 80, 0)
        b += y - top
        y = top
      }
      if (x > p[0] - 40) {
        const left = Math.max(p[0] - 40, 0)
        a += x - left
        x = left
      }
      a = Math.max(a, p[0] + 40 - x)
      b = Math.max(b, p[1] + 60 - y)
    }
  }
  if (s.region && !fit) b = Math.min(c.height - y, b * (1 + 30 / h))
  const z = Math.min(w / a, h / b)
  const dx = (w - c.width * z) / 2,
    dy = (h - c.height * z) / 2
  const left = dx > 0 ? dx : clamp(w / 2 - (x + a / 2) * z, 2 * dx, 0)
  const top = dy > 0 ? dy : clamp(h / 2 - (y + b / 2) * z, 2 * dy, 0)
  return { left, top, z }
}
export function render(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  scene: Scene,
  w: number,
  h: number,
  dpr = 1,
  box?: Region | null,
) {
  const { c, s, t, i, layers, blue, mirror, edit } = scene
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#080a0d'
  ctx.fillRect(0, 0, w, h)
  if (video.readyState < 2) return
  const { left, top, z } = view(scene, w, h)
  ctx.save()
  if (mirror) {
    ctx.translate(w, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, left, top, c.width * z, c.height * z)
  ctx.restore()
  const color = blue ? '#56afff' : '#c0ff36'
  const px = (p: Point) => (mirror ? w - (left + p[0] * z) : left + p[0] * z)
  const py = (p: Point) => top + p[1] * z
  const row: Frame = t.frames[i] ?? {}
  const origin = t.origins[i] ?? {}
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  function line(x: number, y: number, x2: number, y2: number, stroke: string, size = 1.5) {
    ctx.beginPath()
    ctx.strokeStyle = stroke
    ctx.lineWidth = size
    ctx.moveTo(x, y)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  function dot(x: number, y: number, r: number, fill: string, stroke: string, size = 1.4) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = size
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
  function tag(x: number, y: number, text: string, ink: string, side = 1, dy = -23) {
    ctx.font = '600 12px Inter Variable, sans-serif'
    const width = ctx.measureText(text).width + 18
    const l = clamp(x + (side === 1 ? 38 : -38 - width), 5, w - width - 5),
      mid = clamp(y + dy, 16, h - 17)
    line(x, y, l + (side === 1 ? 3 : width - 3), mid, ink, 1)
    ctx.fillStyle = 'rgba(12,17,20,.9)'
    ctx.beginPath()
    ctx.roundRect(l, mid - 12, width, 24, 6)
    ctx.fill()
    ctx.strokeStyle = ink + '80'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = ink
    ctx.textBaseline = 'middle'
    ctx.fillText(text, l + 9, mid + 0.5)
  }
  for (const k of ['ball', 'racket'] as const) {
    if (!layers[k]) continue
    const hue = k === 'ball' ? '#ffda5a' : blue ? '#56afff' : '#bdff45'
    const start = k === 'ball' ? (s.markers.release ?? s.start) : Math.max(s.start, i - 65)
    const finish = k === 'ball' && s.markers.contact != null && i >= start ? s.markers.contact : i
    for (let j = start + 1; j <= finish; j++) {
      const a = t.frames[j - 1]?.[k],
        b = t.frames[j]?.[k]
      if (!a || !b) continue
      ctx.globalAlpha =
        j > i ? 0.5 : k === 'ball' ? 0.95 : 0.18 + (0.8 * (j - start)) / Math.max(i - start, 1)
      ctx.setLineDash(a[2] === 0 || b[2] === 0 || j > i ? [3, 4] : [])
      line(px(a), py(a), px(b), py(b), '#14211999', 4)
      line(px(a), py(a), px(b), py(b), hue, 2)
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    const p = row[k]
    if (p) {
      dot(px(p), py(p), k === 'ball' ? 9 : 13, '#12171a25', hue, 2)
      tag(
        px(p),
        py(p),
        origin[k] + ' ' + (k === 'ball' ? 'ball' : 'racket'),
        hue,
        k === 'ball' ? 1 : -1,
        k === 'ball' ? -14 : 18,
      )
    }
  }
  const guide = scene.guide
  const onLeg = guide?.bend && !guide.issue && i === guide.at
  if (layers.skeleton) {
    ctx.shadowColor = 'rgba(8,20,0,.65)'
    ctx.shadowBlur = 3
    for (const [a, b] of bones) {
      if (onLeg && a >= 23) continue
      const p = row[a],
        q = row[b]
      if (p && q) line(px(p), py(p), px(q), py(q), color, a >= 27 ? 1.7 : 2.8)
    }
    const l = row[11],
      r = row[12],
      head = row[8] ?? row[7] ?? row[0]
    if (head && l && r) line((px(l) + px(r)) / 2, (py(l) + py(r)) / 2, px(head), py(head), color, 2.4)
    ctx.shadowBlur = 0
    for (const key of [...new Set(bones.flat())]) {
      if (onLeg && key >= 23 && !guide.ids.includes(key)) continue
      const p = row[key]
      if (p) dot(px(p), py(p), key > 28 ? 2.6 : 4.3, color, '#19230f', 1.25)
    }
    if (head) dot(px(head), py(head), 4.3, color, '#19230f')
  }
  if (guide && !guide.issue && i === guide.at) {
    const { ids, focus, target, measured } = guide
    const ink = '#60b7ff'
    ctx.save()
    const stroke = (p: Point, q: Point, width: number) => {
      ctx.setLineDash([5, 4])
      line(px(p), py(p), px(q), py(q), '#051425dd', width + 2)
      line(px(p), py(p), px(q), py(q), ink, width)
      ctx.setLineDash([])
    }
    if (layers.skeleton && guide.bend) {
      for (let j = 1; j < ids.length; j++) {
        const a = measured[ids[j - 1]]!,
          b = measured[ids[j]]!
        line(px(a), py(a), px(b), py(b), '#091810d9', 6)
        line(px(a), py(a), px(b), py(b), color, 3.8)
      }
      for (const id of ids) {
        const q = measured[id]!
        dot(px(q), py(q), id === focus ? 5.8 : 4.4, color, '#0a1b12')
      }
    }
    if (layers.skeleton && ids.length === 2) {
      const a = measured[ids[0]]!,
        b = measured[ids[1]]!
      if (guide.line === 'toss') ctx.setLineDash([2, 4])
      line(px(a), py(a), px(b), py(b), color, 2.5)
      ctx.setLineDash([])
      for (const p of [a, b]) dot(px(p), py(p), 4, color, '#0c1b22')
    }
    for (let j = 1; j < ids.length; j++) {
      const a = target[ids[j - 1]]!,
        b = target[ids[j]]!
      stroke(a, b, guide.bend ? 3.2 : 2.6)
    }
    const u = measured[focus]!,
      v = target[focus]!
    const angle = Math.atan2(py(v) - py(u), px(v) - px(u))
    if (layers.skeleton && Math.hypot(px(v) - px(u), py(v) - py(u)) > 19) {
      const x = px(v) - 8 * Math.cos(angle),
        y = py(v) - 8 * Math.sin(angle)
      line(px(u), py(u), x, y, '#fff', 1.8)
      for (const r of [-0.55, 0.55])
        line(x, y, x - 6 * Math.cos(angle + r), y - 6 * Math.sin(angle + r), '#fff', 1.8)
    }
    for (const id of ids) {
      const q = target[id]!
      dot(px(q), py(q), id === focus ? 7 : 5.5, '#187dcc10', ink, 2)
    }
    tag(
      px(v),
      py(v),
      guide.bend
        ? (guide.ref ? 'Reference' : 'Preview') + ' ≈' + guide.bend.blue + '°'
        : guide.ref
          ? 'Reference'
          : guide.amount === 0
            ? 'Your pose'
            : guide.line === 'rise'
              ? 'Rise preview'
              : 'Guide',
      ink,
      guide.bend ? (px(v) < px(u) ? -1 : 1) : px(v) > w / 2 ? 1 : -1,
      guide.bend ? -36 : -12,
    )
    if (guide.bend && layers.skeleton)
      tag(px(u), py(u), 'You ≈' + guide.bend.you + '°', color, px(v) < px(u) ? 1 : -1, 22)
    ctx.restore()
  }
  if (layers.angles && s.hand) {
    const { front, hit } = sides(s)
    const { values } = measure(s, row)
    if (values[2] == null && values[1] != null) {
      const shoulder = row[11 + front]!,
        wrist = row[15 + front]!
      const x = px(shoulder),
        y = py(shoulder),
        beta = Math.atan2(py(wrist) - y, px(wrist) - x)
      line(x, y, x, y + 28, '#ffffffb0', 1.2)
      ctx.beginPath()
      ctx.arc(x, y, 19, Math.PI / 2, beta, px(wrist) > x)
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      tag(x, y, values[1] + '°', color, px(wrist) > x ? 1 : -1, 10)
    }
    for (const [joint, metric, side] of [
      [25 + legSide(s), 0, 1],
      [13 + hit, 2, -1],
    ]) {
      if (metric === 0 && onLeg) continue
      const p = row[joint],
        a = row[joint - 2],
        b = row[joint + 2]
      if (!p || values[metric] == null || !a || !b) continue
      const x = px(p),
        y = py(p)
      const alpha = metric === 0 ? Math.atan2(y - py(a), x - px(a)) : Math.atan2(py(a) - y, px(a) - x),
        beta = Math.atan2(py(b) - y, px(b) - x)
      if (metric === 0) {
        ctx.setLineDash([3, 3])
        line(x, y, x + 27 * Math.cos(alpha), y + 27 * Math.sin(alpha), '#ffffffcb')
        ctx.setLineDash([])
      }
      ctx.beginPath()
      ctx.arc(x, y, 18, alpha, beta, Math.sin(beta - alpha) < 0)
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.6
      ctx.stroke()
      tag(
        x,
        y,
        (metric === 0 ? (s.leg ?? 'Front') + ' ≈' : '') + values[metric] + '°',
        color,
        side,
        metric === 0 ? -18 : -27,
      )
    }
  }
  if (edit && row[edit]) {
    const p = row[edit]!
    dot(px(p), py(p), 10, 'transparent', '#fff', 2)
    tag(px(p), py(p), origin[edit] + ' · ' + joints[edit], '#ffffff', 1, 38)
  }
  if (scene.flightTool) {
    const { a, b } = s.flight ?? {}
    const ink = '#69d9ed'
    if (a && b) line(px(a), py(a), px(b), py(b), ink, 2)
    for (const [k, p] of [
      ['A', a],
      ['B', b],
    ] as const) {
      if (!p) continue
      dot(px(p), py(p), 5, '#132330', ink, 2)
      tag(px(p), py(p), k, ink, k === 'A' ? -1 : 1)
    }
    const selected = flightFrames(s)
    let prev: Point | undefined
    for (const j of selected) {
      const p = t.frames[j]?.ball
      if (!p || t.origins[j]?.ball === 'Interpolated') {
        prev = undefined
        continue
      }
      if (prev) {
        ctx.setLineDash([3, 5])
        line(px(prev), py(prev), px(p), py(p), '#ffda5a', 1.6)
        ctx.setLineDash([])
      }
      dot(px(p), py(p), j === i ? 9 : 4, '#171a1d33', '#ffda5a', 2)
      prev = p
    }
    if (row.ball && !layers.ball && i > (s.contactEnd ?? s.markers.contact)) {
      dot(px(row.ball), py(row.ball), 9, 'transparent', '#ffda5a', 2)
      tag(px(row.ball), py(row.ball), origin.ball + ' ball', '#ffda5a', 1, -28)
    }
  }
  if (box) {
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.setLineDash([6, 5])
    ctx.strokeRect(left + box[0] * z, top + box[1] * z, box[2] * z, box[3] * z)
    ctx.setLineDash([])
  }
}
export async function still(scene: Scene) {
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.playsInline = true
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('The still took too long to decode.')), 12000)
    video.onloadedmetadata = () => {
      video.currentTime = midpoint(scene.c, scene.i)
    }
    video.onseeked = () => {
      clearTimeout(timeout)
      resolve()
    }
    video.onerror = () => {
      clearTimeout(timeout)
      reject(Error('Unable to load the recording.'))
    }
    video.src = mediaURL(scene.c)
  })
  const canvas = document.createElement('canvas')
  render(canvas, video, scene, 390, 450, 2)
  video.removeAttribute('src')
  video.load()
  return canvas.toDataURL('image/jpeg', 0.93)
}
