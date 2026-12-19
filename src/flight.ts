import type { Clip, Session, Tracking, Point } from './model.ts'
import { active, isRealtime, speedStatus } from './model.ts'

export const setupAdvice =
  'Film at 120 fps in good light. Raise the tripod to chest height and keep it level. Include the feet, toss apex and landing. Keep the unedited original.'
export const scaleAdvice =
  'For speed, film side-on, square to the serve direction. Put two flat marks 2 m apart along the intended ball path. Include both marks and the first few metres of flight.'
export const scaleSource = 'https://kinovea.org/help/en/measurement/calibration.html'
export type Speed = {
  label: string
  reason: string
  review?: string
  estimate?: { metres: number; seconds: number; mps: number; low: number; high: number; range: string }
}
export const flightFrames = (s: Session) => [...new Set(s.flight?.samples ?? [])].sort((a, b) => a - b)
export function blockers(c: Clip, s: Session) {
  const reasons: string[] = []
  if (s.movement !== 'Serve') reasons.push('Tag one serve in Trim & details.')
  if (!c.accurate) reasons.push('Source timestamps are missing or unordered.')
  else if (c.repeated.length / c.times.length >= 0.4)
    reasons.push('Many frames repeat. Use the original recording with known capture timing.')
  else if (!isRealtime(c, s) && !(s.timing === 'Slow motion' && !c.vfr))
    reasons.push('Confirm unedited timing in Trim & details. Variable-speed edits cannot be measured.')
  if (s.view !== 'Side') reasons.push('Use a fixed side view perpendicular to the flight.')
  if (s.flags?.includes('Contact hidden') || !active(s, s.markers.contact))
    reasons.push('Mark visible contact before measuring flight.')
  return reasons
}
export function ballSpeed(c: Clip, s: Session, t: Tracking): Speed {
  const f = s.flight ?? {}
  const missing = (reason: string, review?: string): Speed => ({ label: speedStatus, reason, review })
  const issues = blockers(c, s)
  const calibrated = !!(f.a && f.b && f.plane && Number(f.metres) > 0)
  if (issues.length || !calibrated)
    return missing(
      (calibrated ? '' : 'No calibrated flight path. ') +
        (issues.join(' ') || 'Mark a known length in the flight plane and confirm the camera setup.'),
    )
  const real = isRealtime(c, s)
  const rate = Number(f.captureFps)
  if (!real && (!Number.isFinite(rate) || rate <= c.fps || c.repeated.length))
    return missing(
      'Uniform slow motion requires a verified original frame rate higher than playback and no repeated frames.',
    )
  const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const valid = (p: Point) => p && p[0] >= 0 && p[0] < c.width && p[1] >= 0 && p[1] < c.height
  const ref = Number(f.metres)
  const span = distance(f.a!, f.b!)
  if (!valid(f.a!) || !valid(f.b!) || !Number.isFinite(ref) || ref <= 0.01 || span < 100)
    return missing('Use a measured reference spanning at least 100 image pixels.')
  const ids = flightFrames(s)
  if (ids.length < 4)
    return missing('Select at least four clear ball centers after contact and before the bounce.')
  const first = ids[0],
    last = ids[ids.length - 1]
  const end = s.contactEnd ?? s.markers.contact
  if (end < s.markers.contact || ids.some((i) => !Number.isInteger(i) || !active(s, i) || i <= end))
    return missing('All selected frames must be inside this trim, after the contact window.')
  if (c.repeated.some((i) => i >= first && i <= last))
    return missing('The flight contains repeated frames. Use distinct frames from the original.')
  const clock = (i: number) => (real ? c.times[i] : i / rate)
  const dt = clock(last) - clock(first)
  if (!(dt > 0 && dt <= 0.2 && clock(first) - clock(end) <= 0.1))
    return missing('Choose a short flight starting within 0.1 s of contact and spanning at most 0.2 s.')
  const pts = ids.map((i) => t.frames[i]?.ball!)
  if (pts.some((p, j) => !valid(p) || !['Manual', 'Tracked'].includes(t.origins[ids[j]]?.ball)))
    return missing('A selected ball is hidden, interpolated or missing. Check the centers again.')
  const p = pts[0],
    q = pts[pts.length - 1]
  const travel = distance(p, q)
  if (travel < 100) return missing('Track a longer stretch of flight, at least 100 image pixels.')
  // Reject a reversing or implausibly uneven short track before asking for visual validation.
  let residual = 0
  for (let j = 1; j < ids.length; j++) {
    const prev = pts[j - 1],
      v = pts[j]
    const elapsed = (clock(ids[j]) - clock(ids[j - 1])) / dt
    const u = (clock(ids[j]) - clock(first)) / dt
    const error = Math.hypot(v[0] - p[0] - (q[0] - p[0]) * u, v[1] - p[1] - (q[1] - p[1]) * u)
    residual = Math.max(residual, error)
    if (
      !(elapsed > 0) ||
      (v[0] - prev[0]) * (q[0] - p[0]) + (v[1] - prev[1]) * (q[1] - p[1]) <= 0 ||
      error > Math.max(8, travel * 0.06) ||
      Math.abs(distance(prev, v) - travel * elapsed) > 10 + 0.3 * travel * elapsed
    )
      return missing(
        'The path changes direction or timing too abruptly. Check for drift, blur or a bounce.',
      )
  }
  const metres = (ref * travel) / span
  const mps = metres / dt
  if (!(mps > 0 && mps <= 100))
    return missing(
      'Check the length, units and capture rate. This result is outside the supported range.',
    )
  // Any changed measurement, source center, timing, or trim requires a fresh visual check.
  const review = JSON.stringify([
    c.id,
    s.id,
    s.start,
    s.end,
    s.markers.contact,
    end,
    s.timing,
    real ? null : rate,
    f.a,
    f.b,
    ref,
    ids,
    ids.map(clock),
    pts,
    ids.map((i) => t.origins[i].ball),
  ])
  if (f.checked !== review)
    return missing('Review the selected centers against the video and confirm them below.', review)
  // Sensitivity to endpoint placement and reference length, conditional on correct timing and geometry.
  const delta = 2 * Math.max(5, Math.ceil(residual))
  const low = (Math.max(0, travel - delta) * (ref - 0.01)) / (span + 10) / dt
  const high = ((travel + delta) * (ref + 0.01)) / (span - 10) / dt
  const convert = s.unit === 'km/h' ? 3.6 : 3.6 / 1.609344
  const range = Math.floor(low * convert) + '–' + Math.ceil(high * convert) + ' ' + s.unit
  return {
    label: '≈ ' + Math.round(mps * convert) + ' ' + s.unit + ' · Flight average',
    reason:
      metres.toFixed(2) +
      ' m over ' +
      (dt * 1000).toFixed(1) +
      ' ms · ' +
      range +
      ' with marking uncertainty. Launch speed is unknown.',
    review,
    estimate: { metres, seconds: dt, mps, low, high, range },
  }
}
