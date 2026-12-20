export type Point = [number, number, number]
export type Frame = Record<string, Point | null>
export type Track = Record<number, Frame>
export type Region = [number, number, number, number]
export type Flight = {
  a?: Point
  b?: Point
  metres?: string
  captureFps?: string
  plane?: boolean
  samples?: number[]
  checked?: string
}
export type Clip = {
  id: string
  name: string
  recordedOn?: string | null
  width: number
  height: number
  fps: number
  vfr: boolean
  codec: string
  duration: number
  times: number[]
  accurate: boolean
  repeated: number[]
  samples: number[]
  error?: string
}
export function recordingDay(c: Clip) {
  if (!c.recordedOn) return ''
  const [year, month, day] = c.recordedOn.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { dateStyle: 'long' })
}
export type Session = {
  id: string
  clip: string
  name: string
  player: string
  role: string
  movement: string
  hand: string
  leg?: 'Front' | 'Rear'
  view: string
  stance: string
  serveType: string
  number: string
  target: string
  radar: string
  unit: string
  timing: string
  flight?: Flight
  start: number
  end: number
  region: Region | null
  markers: Record<string, number>
  contactEnd?: number
  notes: string
  practice: Record<string, string>
  savedAt?: string
  points: Track
  edits: Track
  blur: number[]
  flags?: string[]
}
export type Layer = 'skeleton' | 'angles' | 'ball' | 'racket'
export type Layers = Record<Layer, boolean>
export const baseLayers: Layers = { skeleton: true, angles: true, ball: false, racket: false }
export const joints: Record<string, string> = {
  '0': 'Nose',
  '7': 'Left ear',
  '8': 'Right ear',
  '11': 'Left shoulder',
  '12': 'Right shoulder',
  '13': 'Left elbow',
  '14': 'Right elbow',
  '15': 'Left wrist',
  '16': 'Right wrist',
  '23': 'Left hip',
  '24': 'Right hip',
  '25': 'Left knee',
  '26': 'Right knee',
  '27': 'Left ankle',
  '28': 'Right ankle',
  '29': 'Left heel',
  '30': 'Right heel',
  '31': 'Left toe',
  '32': 'Right toe',
  ball: 'Ball',
  racket: 'Racket head',
}
export function blank(c: Clip, n = 1): Session {
  return {
    id: crypto.randomUUID(),
    clip: c.id,
    name: 'Segment ' + String(n).padStart(2, '0'),
    player: 'Me',
    role: 'My attempt',
    movement: 'Untagged',
    hand: '',
    view: '',
    stance: '',
    serveType: '',
    number: '',
    target: '',
    radar: '',
    unit: 'mph',
    timing: '',
    start: 0,
    end: c.times.length - 1,
    region: null,
    markers: {},
    notes: '',
    points: {},
    edits: {},
    blur: [],
    practice: {},
  }
}
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export function fmt(t: number, digits = 2) {
  const scale = 10 ** digits
  const v = Math.round(t * scale)
  return (
    String(Math.floor(v / 60 / scale)).padStart(2, '0') +
    ':' +
    ((v / scale) % 60).toFixed(digits).padStart(digits ? 3 + digits : 2, '0')
  )
}
export function frameAt(times: number[], t: number) {
  let a = 0,
    b = times.length - 1
  while (a < b) {
    const m = Math.ceil((a + b) / 2)
    if (times[m] <= t + 0.00002) a = m
    else b = m - 1
  }
  return a
}
export const midpoint = (c: Clip, i: number) => (c.times[i] + (c.times[i + 1] ?? c.duration)) / 2
export const active = (s: Session, i: number) => i >= s.start && i <= s.end
export const isRealtime = (c: Clip, s: Session) =>
  c.accurate && s.timing === 'Real time' && c.repeated.length / c.times.length < 0.4
export function relative(c: Clip, s: Session, i: number) {
  const anchor = s.markers.contact
  if (anchor == null) return 'Source time'
  const end = s.contactEnd ?? anchor
  if (i >= anchor && i <= end) return 'Contact'
  const d = c.times[i] - c.times[anchor]
  return (d > 0 ? '+' : '−') + Math.abs(d).toFixed(2) + ' s' + (isRealtime(c, s) ? '' : ' video')
}
export const mediaURL = (c: Clip, file = 'play.mp4') => '/api/media/' + c.id + '/' + file
export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch('/api/' + url, {
    method,
    headers: { 'X-Tennis': 'local', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) {
    let e
    try {
      e = await r.json()
    } catch {
      /* Backend may have stopped. */
    }
    throw Error(typeof e?.detail === 'string' ? e.detail : 'Local request failed (' + r.status + ').')
  }
  return r.json()
}
export function buildTrack(c: Clip, s: Session) {
  const frames: Track = {},
    origins: Record<number, Record<string, string>> = {}
  for (let i = s.start; i <= s.end; i++) {
    const row: Frame = {},
      source: Record<string, string> = {}
    for (const [k, p] of Object.entries({ ...s.points[i], ...s.edits[i] })) {
      if (p && p[2] >= 0.65 && p[0] >= 0 && p[1] >= 0 && p[0] < c.width && p[1] < c.height) {
        row[k] = p
        source[k] = s.edits[i]?.[k] ? 'Manual' : k === 'ball' || k === 'racket' ? 'Tracked' : 'MediaPipe'
      }
    }
    frames[i] = row
    origins[i] = source
  }
  // Only bridge short object gaps between manual anchors. No extrapolation across a hidden frame.
  for (const key of ['ball', 'racket']) {
    let last: number | undefined
    for (let i = s.start; i <= s.end; i++) {
      const p = frames[i][key]
      if (s.edits[i]?.[key] === null) last = undefined
      if (!p || origins[i][key] !== 'Manual') continue
      if (last != null && i - last <= 16 && c.times[i] - c.times[last] < 0.65) {
        const prev = frames[last][key]!
        for (let j = last + 1; j < i; j++) {
          if (frames[j][key]) continue
          const t = (c.times[j] - c.times[last]) / (c.times[i] - c.times[last])
          frames[j][key] = [prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t, 0]
          origins[j][key] = 'Interpolated'
        }
      }
      last = i
    }
  }
  return { frames, origins }
}
export type Tracking = ReturnType<typeof buildTrack>
export function aligned(a: Clip, s: Session, b: Clip, r: Session, i: number, phase?: string) {
  if (phase && r.markers[phase] != null) return r.markers[phase]
  const both = s.markers.contact != null && r.markers.contact != null
  const time =
    a.times[i] -
    a.times[both ? s.markers.contact : s.start] +
    b.times[both ? r.markers.contact : r.start]
  return clamp(frameAt(b.times, time), r.start, r.end)
}
export const speedStatus = 'Speed unavailable'
export function mph(s: Session) {
  return Number(s.radar) > 0 ? Number(s.radar) / (s.unit === 'mph' ? 1 : 1.609344) : null
}
