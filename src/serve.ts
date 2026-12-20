import { isRealtime } from './model.ts'
import { ballSpeed } from './flight.ts'
import type { Clip, Frame, Point, Session, Tracking } from './model.ts'

export const stageSource = 'https://pubmed.ncbi.nlm.nih.gov/23016050/'
export const reviewSource =
  'https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2024.1432030/full'
export const tossSource = 'https://doi.org/10.1080/24748668.2018.1519750'
export const phases: Record<string, string> = {
  setup: 'Setup',
  release: 'Ball release',
  trophy: 'Trophy',
  drop: 'Racket low',
  contact: 'Contact',
  landing: 'Landing',
  finish: 'Finish',
}
export const definitions: Record<string, string> = {
  setup: 'Ready position before the toss.',
  release: 'First visible separation of ball and hand.',
  trophy: 'Loaded position near the first racket peak and deep knee bend.',
  drop: 'Lowest visible racket head behind the back. Acceleration follows.',
  contact: 'Best image of ball meeting strings. Mark a window if uncertain.',
  landing: 'Weight accepted on the first landing foot after contact.',
  finish: 'End of the follow-through and recovery.',
}
export const series = [
  {
    name: 'Knee bend',
    color: '#c2fb57',
    unit: '°',
    desc: 'Selected hip–knee–ankle bend in the image. 0° is straight.',
  },
  {
    name: 'Tossing arm',
    color: '#69d9ed',
    unit: '°',
    desc: 'Shoulder to tossing wrist. 0° is down, 180° up.',
  },
  {
    name: 'Hitting elbow',
    color: '#ffa86a',
    unit: '°',
    desc: 'Inside angle at the elbow. 0° is folded, 180° straight.',
  },
  {
    name: 'Wrist height',
    color: '#b9a1ff',
    unit: ' px',
    desc: 'Hitting wrist above the midpoint of the hips. 0 px is level.',
  },
]
type Maybe = Point | null | undefined
export function angle(a: Maybe, b: Maybe, c: Maybe) {
  if (!a || !b || !c) return null
  const x = a[0] - b[0],
    y = a[1] - b[1],
    u = c[0] - b[0],
    v = c[1] - b[1]
  if (Math.min(Math.hypot(x, y), Math.hypot(u, v)) < 3) return null
  return Math.round((Math.atan2(Math.abs(x * v - y * u), x * u + y * v) * 180) / Math.PI)
}
function mid(a: Maybe, b: Maybe): Maybe {
  if (a && b) return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1]
}
function fromVertical(a: Maybe, b: Maybe, dir: number) {
  return a && b ? angle([a[0], a[1] + dir * 10, 1], a, b) : null
}
export function sides(s: Session) {
  const right = s.hand === 'Right'
  return { front: right ? 0 : 1, hit: right ? 1 : 0 }
}
export function legSide(s: Session, leg = s.leg) {
  return leg === 'Rear' ? sides(s).hit : sides(s).front
}
export function kneeBend(row: Frame, side: number) {
  const inside = angle(row[23 + side], row[25 + side], row[27 + side])
  return inside == null ? null : 180 - inside
}
export function measure(s: Session, row: Frame = {}) {
  const { front: f, hit: h } = sides(s)
  const center = mid(row[23], row[24]),
    shoulders = mid(row[11], row[12])
  const bend = kneeBend(row, legSide(s))
  const wrist = row[15 + h],
    upper = row[11 + h],
    elbow = row[13 + h]
  // An arm aimed toward the lens can have a deceptively straight projection.
  // Suppress the number when either arm segment is very short relative to the other.
  const segment = (p: Maybe, q: Maybe) => (p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0)
  const a = segment(upper, elbow),
    b = segment(elbow, wrist)
  const foreshortened = Math.min(a, b) < 0.42 * Math.max(a, b)
  const values = s.hand
    ? [
        bend,
        fromVertical(row[11 + f], row[15 + f], 1),
        foreshortened ? null : angle(upper, elbow, wrist),
        wrist && center ? Math.round(center[1] - wrist[1]) : null,
      ]
    : [null, null, null, null]
  return { values, lean: fromVertical(center, shoulders, -1), center, shoulders }
}
export type Finding = {
  title: string
  frame: number
  overlay: 'ball' | 'racket' | 'angles' | 'skeleton'
  observation: string
  why: string
  confidence: string
  reason: string
  alternative: string
  cue: string
  drill: string
  criterion: string
  change: string
  source: string
  loopStart?: number
  loopEnd?: number
}
const value = (v: number | null | undefined, suffix = '°') => (v == null ? 'Unclear' : v + suffix)
export function lesson(c: Clip, s: Session, t: Tracking) {
  const m = s.markers,
    { frames, origins } = t
  const { hit, front } = sides(s)
  const serve = s.movement === 'Serve'
  const frame = (i: number) => frames[i] ?? {}
  const at = (i: number) => measure(s, frame(i))
  const hitRow = frame(m.contact)
  const raise = at(m.trophy).values[1],
    flex = at(m.trophy).values[0],
    extension = at(m.drop).values[0]
  const contactElbow = at(m.contact).values[2],
    wrist = hitRow[15 + hit],
    shoulder = hitRow[11 + hit]
  const contactBall =
    !s.flags?.includes('Contact hidden') && origins[m.contact]?.ball !== 'Interpolated'
      ? hitRow.ball
      : null
  const ballFrames: number[] = []
  for (let i = m.release; i <= m.contact; i++) {
    if (frame(i).ball && origins[i].ball !== 'Interpolated') ballFrames.push(i)
  }
  const peak = ballFrames.reduce<number | undefined>(
    (best, i) => (best == null || frame(i).ball![1] < frame(best).ball![1] ? i : best),
    undefined,
  )
  const top = peak == null ? null : frame(peak).ball
  const coverage = ballFrames.length / (m.contact - m.release + 1)
  const validPeak =
    !s.flags?.includes('Cropped toss') &&
    !!top &&
    peak != null &&
    peak > m.release &&
    peak < m.contact &&
    top[1] > 0.015 * c.height &&
    ballFrames.some((i) => i < peak && frame(i).ball![1] > top[1] + c.height * 0.02)
  const fall = contactBall && top && validPeak ? Math.round(contactBall[1] - top[1]) : null
  const frontFoot = s.hand ? frame(m.release)[27 + front] : null
  const offset = frontFoot && top && validPeak ? Math.round(top[0] - frontFoot[0]) : null
  const direction =
    s.view === 'Rear' ? 'lateral' : s.view === 'Side' ? 'along the forward axis' : 'in the image'
  const drop = frame(m.drop).racket
  const landing = s.hand ? frame(m.landing)[27 + front] : null
  const finish = s.hand ? frame(m.finish)[27 + front] : null
  const landed = landing && finish ? Math.round(Math.abs(landing[0] - finish[0])) : null
  const spread =
    ballFrames.length > 1
      ? Math.round(
          Math.max(...ballFrames.map((i) => frame(i).ball![0])) -
            Math.min(...ballFrames.map((i) => frame(i).ball![0])),
        )
      : null
  const reach = wrist && shoulder && s.hand ? Math.round(shoulder[1] - wrist[1]) : null
  const kneeChange =
    flex != null && extension != null && drop && origins[m.drop]?.racket !== 'Interpolated'
      ? flex - extension
      : null
  // Use the centers of both hips and the marked racket independently. A descending
  // ball, or a small change in a rear-view knee angle, cannot establish late contact.
  const headAt = (i: number) => (origins[i]?.racket === 'Interpolated' ? null : frame(i).racket)
  const loaded = at(m.trophy).center,
    low = at(m.drop).center,
    impact = at(m.contact).center
  const raised = loaded && low ? Math.round(loaded[1] - low[1]) : null
  const topHead = headAt(m.trophy),
    lowHead = headAt(m.drop),
    impactHead = headAt(m.contact)
  const risingTogether =
    raised != null &&
    raised > 0 &&
    !!impact &&
    !!low &&
    impact[1] < low[1] &&
    !!topHead &&
    !!lowHead &&
    !!impactHead &&
    lowHead[1] > topHead[1] &&
    impactHead[1] < lowHead[1]
  const observedHeights: number[] = []
  const repeats = new Set(c.repeated)
  for (let i = m.drop; i <= m.contact; i++) {
    const head = headAt(i)
    if (head && !repeats.has(i)) observedHeights.push(head[1])
  }
  const belowHighest =
    impactHead && contactBall && observedHeights.length >= 3
      ? Math.round(impactHead[1] - Math.min(impactHead[1], ...observedHeights))
      : null
  const evidence = [
    [
      'Toss peak vs. front ankle at release',
      offset == null
        ? 'Unclear'
        : Math.abs(offset) + ' px ' + (offset >= 0 ? 'right' : 'left') + ' · ' + direction,
    ],
    ['Peak to contact', value(fall, ' px down')],
    ['Hip midpoint rise · trophy to racket low', value(raised, ' px')],
    [
      'Racket center at contact vs. highest marked point since drop',
      belowHighest == null
        ? 'Unclear'
        : belowHighest === 0
          ? 'Highest observed'
          : belowHighest + ' px lower',
    ],
    [(s.leg ?? 'Front') + ' knee at trophy → racket low', value(flex) + ' → ' + value(extension)],
    [
      'Knee and racket sequence',
      kneeChange == null
        ? 'Mark knee & head'
        : kneeChange > 5
          ? 'Less bend by low point'
          : kneeChange < -5
            ? 'More bend by low point'
            : 'Little visible change',
    ],
    ['Trunk lean at trophy · 0° upright', value(at(m.trophy).lean)],
    ['Toss arm at trophy → racket low', value(raise) + ' → ' + value(at(m.drop).values[1])],
    ['Hitting elbow at contact', value(contactElbow)],
    ['Contact wrist above shoulder', value(reach, ' px')],
    ['Lead ankle shift from landing to finish', value(landed, ' px across')],
  ]
  const warnings: string[] = [...(s.flags ?? [])]
  if (!isRealtime(c, s))
    warnings.push(
      'Source clock only. ' +
        (c.repeated.length > c.times.length * 0.4
          ? 'Many repeated frames suggest slow motion.'
          : 'Confirm real-time capture in segment details.'),
    )
  if (!c.accurate)
    warnings.push('Source timestamps missing or unordered. Playback uses estimated intervals.')
  if (s.blur.some((i) => i >= s.start && i <= s.end))
    warnings.push('Low detail or possible blur. Check the moving edges.')
  const keys = Object.values(m).filter((i) => i >= s.start && i <= s.end)
  if (
    keys.some(
      (i) =>
        !frame(i)[27] ||
        !frame(i)[28] ||
        [27, 28, 31, 32].some((k) => (frame(i)[k]?.[1] ?? 0) > c.height * 0.985),
    )
  )
    warnings.push('One or both feet are missing or uncertain at a marker.')
  if (keys.some((i) => [11, 12, 13, 14, 15, 16].some((k) => !frame(i)[k])))
    warnings.push('Possible arm overlap or occlusion. Unreliable joints leave gaps.')
  if (serve && !validPeak)
    warnings.push('Toss apex missing or possibly cropped. Check the top edge and mark the ball.')
  if (serve && (!contactBall || !hitRow.racket || (s.contactEnd != null && s.contactEnd > m.contact)))
    warnings.push('Contact is approximate. Check the ball and racket together in the contact window.')
  if (serve && !s.hand) warnings.push('Choose a serving hand to assign the front leg and hitting arm.')
  const findings: Finding[] = []
  let strength:
    | { title: string; description: string; frame: number; overlay: Finding['overlay'] }
    | undefined
  if (serve && reach != null && reach > 0 && contactElbow != null && contactElbow >= 145) {
    strength = {
      title: 'High reach at contact',
      description:
        belowHighest === 0
          ? 'The racket head is at its highest marked point since the drop. Keep your natural reach. A slight elbow bend is fine.'
          : 'Your hitting wrist is above your shoulder, with a projected elbow angle of ' +
            contactElbow +
            '°.',
      frame: m.contact,
      overlay: belowHighest === 0 ? 'racket' : 'angles',
    }
  } else if (serve && raise != null && raise >= 130) {
    strength = {
      title: 'Toss arm stays up',
      description: 'Your tossing arm is still above shoulder level as you load at trophy.',
      frame: m.trophy,
      overlay: 'angles',
    }
  } else if (serve && spread != null && spread < c.width * 0.04 && validPeak && coverage > 0.75) {
    strength = {
      title: 'A narrow toss path',
      description: 'The ball stays within a ' + spread + ' px horizontal band on this attempt.',
      frame: peak!,
      overlay: 'ball',
    }
  } else if (serve && kneeChange != null && kneeChange > 10) {
    strength = {
      title: 'Legs rise during the drop',
      description:
        'Your ' + (s.leg ?? 'Front').toLowerCase() + ' knee shows less bend by the racket low point.',
      frame: m.drop,
      overlay: 'racket',
    }
  }
  if (serve && risingTogether && !s.flags?.includes('Contact hidden')) {
    findings.push({
      title: 'Connect the rise and swing',
      frame: m.drop,
      overlay: 'racket',
      loopStart: m.trophy,
      loopEnd: m.contact,
      observation:
        'Your hips rise about ' + raised + ' px as the racket drops. They continue up toward contact.',
      why: 'A continuous swing may help you accelerate without forcing the arm.',
      confidence: 'Moderate',
      reason: 'The positions are visible. This view cannot measure force or racket speed.',
      alternative: 'Your timing may already work well.',
      cue: 'Rise and swing up in one motion.',
      drill:
        'Let the racket drop as your legs straighten, then swing up without a pause. Rehearse twice. Hit 8 with your usual toss.',
      criterion:
        'On 6 of 8, see the hips rise before the racket bottoms out and the swing continue into contact. Match or beat baseline target hits.',
      change: 'Continuous rise and swing',
      source: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2577481/',
    })
  }
  if (serve && raise != null && raise < 100) {
    findings.push({
      title: 'Keep the tossing arm up',
      frame: m.trophy,
      overlay: 'angles',
      observation:
        'Your tossing arm is at ' + raise + '° from down at trophy, near or below shoulder level.',
      why: 'A longer reach may help you keep a consistent sight line to the toss.',
      confidence: 'Low',
      reason: 'The arm may be foreshortened.',
      alternative: 'Your arm may be moving in depth.',
      cue: 'Reach up through trophy.',
      drill: 'Serve 8 balls, pausing between each to check the trophy frame.',
      criterion: 'See the toss wrist above the shoulder on 6 of 8 without losing target hits.',
      change: 'Wrist up at trophy',
      source: reviewSource,
    })
  }
  if (
    serve &&
    !findings.length &&
    reach != null &&
    contactElbow != null &&
    !s.flags?.includes('Contact hidden')
  ) {
    findings.push({
      title: 'Repeat your contact height',
      frame: m.contact,
      overlay: 'angles',
      observation:
        'Your hitting wrist is ' +
        Math.abs(reach) +
        ' px ' +
        (reach >= 0 ? 'above' : 'below') +
        ' your shoulder in the contact frame.',
      why: 'A consistent contact window can help control direction.',
      confidence: 'Low',
      reason: 'One attempt cannot show consistency.',
      alternative: 'Your serve type could change your reach.',
      cue: 'Meet it at the same height.',
      drill: 'Record 8 serves from a fixed camera to the same target.',
      criterion:
        'On 6 of 8, keep wrist height within a ball width of baseline with no loss of target hits.',
      change: 'Same wrist height',
      source: reviewSource,
    })
  }
  if (s.flags?.includes('Contact hidden') && strength?.frame === m.contact) strength = undefined
  return {
    speed: ballSpeed(c, s, t),
    raised,
    belowHighest,
    strength,
    findings: findings.slice(0, 3),
    warnings,
    evidence,
    fall,
    peak,
    flex,
    contactElbow,
    raise,
    spread,
  }
}
export type Lesson = ReturnType<typeof lesson>
