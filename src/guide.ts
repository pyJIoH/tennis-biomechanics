import type { Frame, Point, Session, Tracking } from './model.ts'
import { active, clamp } from './model.ts'
import { kneeBend, measure, phases, sides } from './serve.ts'

// Only the visible projected pose is used. The blue geometry never enters the observation track.
export const bones = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [27, 31],
  [28, 30],
  [28, 32],
]
export const lines = {
  rise: 'Front leg',
  rear: 'Rear leg',
  toss: 'Tossing arm',
  hit: 'Hitting arm',
  trunk: 'Trunk',
}
export type Line = keyof typeof lines
export const stages: Record<string, { line: Line; title: string; cue: string }> = {
  setup: {
    line: 'trunk',
    title: 'Find your starting balance',
    cue: 'Start comfortably over your feet. Use the upright line to check your starting lean.',
  },
  release: {
    line: 'toss',
    title: 'Carry the tossing hand up',
    cue: 'Follow the ball upward with your tossing hand after it leaves your fingers.',
  },
  trophy: {
    line: 'rise',
    title: 'Start the rise',
    cue: 'Let the legs begin to straighten as the racket drops. Keep your usual bend at trophy.',
  },
  drop: {
    line: 'rise',
    title: 'Keep the rise connected',
    cue: 'Continue upward as the racket changes direction. Let the swing flow into contact.',
  },
  contact: {
    line: 'hit',
    title: 'Reach through contact',
    cue: 'Keep your comfortable reach and a soft elbow. The blue line illustrates the direction of the reach.',
  },
  landing: {
    line: 'trunk',
    title: 'Settle over the landing foot',
    cue: 'Watch the shoulder and hip centers as the front foot takes your weight. Allow the follow-through.',
  },
  finish: {
    line: 'trunk',
    title: 'Recover your balance',
    cue: 'Let the swing finish, then bring the torso back over your base for the next ball.',
  },
}
export function markedStages(s: Session) {
  return Object.keys(phases).filter((k) => active(s, s.markers[k]))
}
export function nearStage(s: Session, i: number, times: number[]) {
  return markedStages(s).reduce(
    (a, b) =>
      !a || Math.abs(times[s.markers[b]] - times[i]) < Math.abs(times[s.markers[a]] - times[i]) ? b : a,
    '',
  )
}
const distance = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1])
function rotate(p: Point, a: Point, radians: number): Point {
  const u = p[0] - a[0],
    v = p[1] - a[1],
    c = Math.cos(radians),
    s = Math.sin(radians)
  return [a[0] + u * c - v * s, a[1] + u * s + v * c, 1]
}
function body(raw: Frame) {
  const r: Frame = {}
  for (const id of bones.flat()) if (raw[id]) r[id] = raw[id]
  const head = raw[8] ?? raw[7] ?? raw[0]
  if (head) r[0] = head
  return r
}
function centers(s: Session, r: Frame) {
  const m = measure(s, r)
  if (m.center) r[50] = m.center
  if (m.shoulders) r[51] = m.shoulders
  return r
}
function chain(s: Session, line: Line) {
  const { front, hit } = sides(s)
  const k = line === 'toss' ? front : hit
  if (line === 'trunk') return [50, 51]
  if (line === 'rise') return [27 + front, 25 + front, 23 + front]
  if (line === 'rear') return [27 + hit, 25 + hit, 23 + hit]
  return [11 + k, 13 + k, 15 + k]
}
// Anchor the selected ankle in the drawing. Solve the knee as the intersection of
// two circles so neither projected leg segment stretches or changes bend side.
function lift(row: Frame, selected: number, amount: number, endBend?: number): Frame {
  const hip = row[23 + selected]!,
    ankle = row[27 + selected]!,
    knee = row[25 + selected]!
  const reach = distance(hip, knee) + distance(knee, ankle)
  const available = Math.sqrt(Math.max(0, reach ** 2 - (hip[0] - ankle[0]) ** 2)) - (ankle[1] - hip[1])
  let liftPx = Math.max(0, available) * amount * 0.85
  if (endBend != null) {
    const a = distance(hip, knee),
      b = distance(knee, ankle)
    const radius2 = a * a + b * b + 2 * a * b * Math.cos((endBend * Math.PI) / 180)
    const height = Math.sqrt(Math.max(0, radius2 - (hip[0] - ankle[0]) ** 2))
    liftPx = Math.max(0, height - (ankle[1] - hip[1])) * amount
  }
  const out: Frame = {}
  for (const [k, p] of Object.entries(row)) if (p) out[k] = [p[0], p[1] - liftPx, 1]
  for (const side of [0, 1]) {
    const a = row[27 + side],
      b = row[25 + side],
      h = row[23 + side],
      q = out[23 + side]
    if (!a || !b || !h || !q) {
      // A hidden knee does not justify moving the other foot along with the hips.
      for (const k of [27, 29, 31]) if (row[k + side]) out[k + side] = row[k + side]
      if (liftPx) delete out[25 + side]
      continue
    }
    const d = distance(a, q),
      u = distance(b, h),
      v = distance(b, a)
    if (d < 1 || d > u + v || d < Math.abs(u - v)) continue
    const x = (d * d + v * v - u * u) / (2 * d),
      y = Math.sqrt(Math.max(0, v * v - x * x))
    const dx = (q[0] - a[0]) / d,
      dy = (q[1] - a[1]) / d
    const sign = Math.sign((h[0] - a[0]) * (b[1] - a[1]) - (h[1] - a[1]) * (b[0] - a[0])) || 1
    out[25 + side] = [a[0] + dx * x - sign * dy * y, a[1] + dy * x + sign * dx * y, 1]
    for (const k of [27, 29, 31]) if (row[k + side]) out[k + side] = row[k + side]
  }
  return out
}
export type GuideRef = { s: Session; t: Tracking }
export type Guide = {
  phase: string
  amount: number
  at: number
  line: Line
  ids: number[]
  focus: number
  measured: Frame
  target: Frame
  ref?: string
  issue: string
  note: string
  observation: string
  extra: string
  bend?: { you: number; blue: number; change: number; matchedDrop: boolean }
}
export function poseGuide(
  s: Session,
  t: Tracking,
  phase: string,
  line: Line,
  amount: number,
  ref?: GuideRef,
): Guide {
  const at = s.markers[phase],
    raw = t.frames[at] ?? {}
  const measured = centers(s, body(raw))
  const ids = chain(s, line)
  // A shoulder–wrist direction is visible even if the tossing elbow is obscured.
  // Never reconstruct a joint from the line between the endpoints.
  if (line === 'toss' && !measured[ids[1]]) ids.splice(1, 1)
  const leg = line === 'rise' || line === 'rear'
  const focus = leg ? ids[1] : ids.at(-1)!
  const m = measure(s, raw)
  const guide: Guide = {
    phase,
    amount,
    at,
    line,
    ids,
    focus,
    measured,
    target: {},
    issue: '',
    note: '',
    observation: '',
    extra: '',
    ref: ref ? ref.s.name || 'Second serve' : undefined,
  }
  const reject = (issue: string) => ({ ...guide, issue, target: {} })
  if (s.movement !== 'Serve' || !stages[phase] || !active(s, at))
    return reject('Mark a serve phase to open its guide.')
  if (!s.hand || !['Side', 'Rear'].includes(s.view))
    return reject('Set your serving hand and a side or rear view in Trim & details.')
  if (phase === 'contact' && s.flags?.includes('Contact hidden'))
    return reject('Contact is flagged as hidden. Review another phase.')
  if (ids.some((id) => !measured[id]))
    return reject(
      'A point in this line is hidden or untracked. Check Fix points or choose another line.',
    )
  const start = measured[ids[0]]!,
    end = measured[ids.at(-1)!]!
  if (distance(start, end) < 8 || (line === 'hit' && m.values[2] == null))
    return reject('This line is too foreshortened to compare. Choose another line or camera angle.')
  const p = clamp(amount, 0, 100) / 100
  const side = line === 'rear' ? sides(s).hit : sides(s).front
  const which = line === 'rear' ? 'Rear' : 'Front'
  const you = leg ? kneeBend(measured, side) : null
  const low =
    phase === 'trophy' && active(s, s.markers.drop) && s.markers.drop > at
      ? kneeBend(t.frames[s.markers.drop] ?? {}, side)
      : null
  const goal = you != null && low != null && low < you ? low : undefined
  function compareBend(target: Frame, matchedDrop = false) {
    const blue = kneeBend(target, side)
    if (leg && you != null && blue != null) guide.bend = { you, blue, change: blue - you, matchedDrop }
  }
  if (leg) {
    if (you == null || start[1] <= end[1])
      return reject('Check the selected hip, knee and ankle points.')
    guide.observation =
      which + ' knee · ' + (side ? 'right' : 'left') + ' · ≈' + you + '° in 2D. Zero is straight.'
    guide.note =
      'Blue previews the next part of the rise. The diagram fixes the ankle to show how hip and knee move together. Let your feet move naturally.'
    if (goal != null)
      guide.note =
        'Blue models the rise toward your own racket-low bend (≈' +
        goal +
        '°). The ankle is aligned for comparison. This angle is specific to this view and attempt.'
    const a = measure(s, t.frames[s.markers.trophy]).center,
      b = measure(s, t.frames[s.markers.drop]).center
    if (a && b && (phase === 'trophy' || phase === 'drop')) {
      const rise = Math.round(a[1] - b[1])
      guide.extra =
        'From trophy to racket low, your hip midpoint ' +
        (rise > 0
          ? 'rose ' + rise + ' px.'
          : rise < 0
            ? 'fell ' + -rise + ' px.'
            : 'stayed level in the image.')
    }
  } else if (line === 'trunk') {
    guide.observation = 'Trunk lean · ' + m.lean + '° from image vertical.'
    guide.note =
      'The blue center line previews a more upright torso. A natural lean during the swing is expected.'
  } else {
    guide.observation =
      line === 'hit'
        ? 'Inside elbow angle · ' + m.values[2] + '° in this view. Zero is folded.'
        : 'Toss arm · ' + m.values[1] + '° from straight down.'
    guide.note =
      line === 'hit'
        ? phase === 'contact' && amount === 0
          ? 'The rings follow your current arm. Use the slider to explore a different direction while keeping the same elbow bend.'
          : 'The example keeps your elbow bend and turns the arm toward vertical. Avoid forcing a higher contact.'
        : 'Blue illustrates following the toss upward. The arm can stay angled and still reach high.'
  }
  if (ref) {
    const r = ref.s
    if (r.movement !== 'Serve' || r.hand !== s.hand || r.view !== s.view)
      return reject('Choose a serve with the same hand and camera view.')
    if (phase === 'contact' && r.flags?.includes('Contact hidden'))
      return reject('Contact is hidden in the reference.')
    const j = r.markers[phase],
      row = ref.t.frames[j] ?? {}
    if (!active(r, j)) return reject('The reference has no marker for this phase.')
    const source = centers(r, body(row))
    if (ids.some((id) => !source[id]) || (line === 'hit' && measure(r, row).values[2] == null))
      return reject('The reference lacks a clear view of this line.')
    const a = measured[50],
      b = measured[51],
      c = source[50],
      d = source[51]
    if (!a || !b || !c || !d || Math.min(distance(a, b), distance(c, d)) < 15)
      return reject('Both hips and shoulders must be visible for alignment.')
    const scale = distance(a, b) / distance(c, d)
    const anchor = ids[0],
      base = source[anchor]!
    for (const [id, q] of Object.entries(source)) {
      if (q)
        guide.target[id] = [start[0] + scale * (q[0] - base[0]), start[1] + scale * (q[1] - base[1]), 1]
    }
    guide.note =
      'Blue shows the recorded ' +
      phases[phase].toLowerCase() +
      ' pose, scaled by projected trunk length and aligned at the ' +
      (leg ? which.toLowerCase() + ' ankle' : line === 'trunk' ? 'hip center' : 'shoulder') +
      '. Differences may reflect camera position or style.'
    const diff = Math.round(distance(measured[focus]!, guide.target[focus]!))
    guide.extra =
      'The highlighted points are ' +
      diff +
      ' px apart after alignment. Treat this as a visual comparison only.'
    compareBend(guide.target)
    return guide
  }
  if (leg) {
    guide.target = centers(s, lift(body(raw), side, p, goal))
    compareBend(guide.target, goal != null)
  } else {
    const delta = Math.atan2(end[0] - start[0], start[1] - end[1])
    const turn = -clamp(delta, -Math.PI / 8, Math.PI / 8) * p
    const moving = line === 'trunk' ? [0, 11, 12, 13, 14, 15, 16] : ids.slice(1)
    const out = body(raw)
    for (const id of moving) if (out[id]) out[id] = rotate(out[id]!, start, turn)
    guide.target = centers(s, out)
  }
  return guide
}
