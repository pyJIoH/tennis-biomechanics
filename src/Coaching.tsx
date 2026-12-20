import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  CircleCheck,
  Crosshair,
  Info,
  Play,
  ScanEye,
  Timer,
  Waypoints,
} from 'lucide-react'
import { fmt, isRealtime, mph, recordingDay } from './model.ts'
import { FilmAdvice, SpeedReadout } from './Speed.tsx'
import type { Clip, Layer, Session } from './model.ts'
import type { Finding, Lesson } from './serve.ts'
import { reviewSource, series, stageSource, tossSource } from './serve.ts'
type Props = { c: Clip; s: Session; data: Lesson }
type Review = (i: number, k: Layer, start?: number, end?: number) => void
export function Source({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}
export function Context() {
  return (
    <section className="textblock">
      <h3>
        <BookOpen /> Professional context
      </h3>
      <p>
        Research only. The <Source href={stageSource}>eight-stage model</Source> places the leg load
        before the upward swing and contact. Look for that order, even when the style differs.
      </p>
      <p>
        Professional toss placement varies with serve type and target.{' '}
        <Source href={tossSource}>Toss study</Source>
      </p>
      <p>
        The <Source href={reviewSource}>2024 review</Source> found different measurement methods across
        studies. These projected angles cannot be graded against laboratory 3D values.
      </p>
    </section>
  )
}
export function Evidence({ s, c, data, openSpeed }: Props & { openSpeed: () => void }) {
  return (
    <div className="stack">
      <div className="textblock">
        <h3>What this view shows</h3>
        <p>
          {s.view === 'Rear'
            ? 'A rear view shows lateral movement. Forward distance into the court is hidden.'
            : s.view === 'Side'
              ? 'A side view shows forward and backward movement. Lateral placement is hidden.'
              : 'Use image positions only. A side or rear view is needed to interpret direction.'}{' '}
          Camera tilt and depth change the projection.
        </p>
        <p>
          No inference of shoulder rotation, pronation, joint loads or power transfer. Ankle movement
          alone cannot establish balance.
        </p>
        {s.movement === 'Serve' && (
          <dl>
            {data.evidence.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <small>
          Projected 2D · Original image pixels · {c.width} × {c.height}
        </small>
      </div>
      <SpeedReadout s={s} speed={data.speed} open={openSpeed} />
      <div className="textblock">
        <h3>
          <ScanEye />
          Footage check
        </h3>
        {data.warnings.map((v, j) => (
          <p key={j}>{v}</p>
        ))}
        <p>{s.notes}</p>
      </div>
      <FilmAdvice />
      {s.movement === 'Serve' && <Context />}
      <div className="textblock">
        <h3>How to read the plots</h3>
        {series.map((l) => (
          <p key={l.name}>
            <strong>{l.name}</strong> · {l.desc}
          </p>
        ))}
        <p>
          The front leg is opposite the hitting hand. The rear leg is on the hitting side. Select the
          knee in Trim &amp; details or Serve guide. Gaps indicate missing points, confidence below 0.65
          or a severely foreshortened arm. A hand edit overrides detection. Dashes on a trail indicate
          interpolation or the remaining toss path.
        </p>
        <p>
          Relative times use the start of the contact window.{' '}
          {isRealtime(c, s)
            ? 'Real-time capture confirmed.'
            : 'All seconds refer to the video timeline only.'}
        </p>
      </div>
    </div>
  )
}
export function Coach({
  c,
  s,
  data,
  play,
  guide,
  practice,
  details,
  markers,
}: Props & {
  play: Review
  guide: () => void
  practice: () => void
  details: () => void
  markers: () => void
}) {
  const { strength, findings } = data
  function stamp(f: number, fn: () => void) {
    return (
      <button className="time-link" title="Replay this moment" onClick={fn}>
        <Play fill="currentColor" />
        {fmt(c.times[f])}
      </button>
    )
  }
  return (
    <div className="coach">
      {strength && (
        <section className="strength">
          <header>
            <span className="eyebrow">
              <CircleCheck />
              Strength
            </span>
            {stamp(strength.frame, () => play(strength.frame, strength.overlay))}
          </header>
          <button className="finding-title" onClick={() => play(strength.frame, strength.overlay)}>
            {strength.title}
          </button>
          <p>{strength.description}</p>
        </section>
      )}
      {findings.map((f, j) => {
        const replay = () => play(f.frame, f.overlay, f.loopStart, f.loopEnd)
        return (
          <section className="finding" key={f.title}>
            <header>
              <span className="eyebrow">
                <Crosshair />
                {j ? 'Priority ' + (j + 1) : 'First priority'}
              </span>
              {stamp(f.frame, replay)}
            </header>
            <button className="finding-title" onClick={replay}>
              {f.title}
            </button>
            <h4>What I see</h4>
            <p>{f.observation}</p>
            <h4>Why it may matter</h4>
            <p>
              {f.why} {f.alternative} <Source href={f.source}>Research</Source>
            </p>
            <details className="confidence">
              <summary>
                <Info />
                {f.confidence} confidence <ChevronDown />
              </summary>
              <p>{f.reason}</p>
            </details>
            <h4>What to try</h4>
            <p className="cue">“{f.cue}”</p>
            <p>{f.drill}</p>
            {j === 0 && (
              <button className="guide-link" onClick={guide}>
                <Waypoints />
                Compare body positions <ArrowRight />
              </button>
            )}
            <details>
              <summary>
                Success criterion <ChevronDown />
              </summary>
              <p>{f.criterion}</p>
            </details>
          </section>
        )
      })}
      {!findings.length && (
        <div className="textblock">
          <h3>{s.movement === 'Serve' ? 'Build your lesson' : 'Review this recording'}</h3>
          <p>
            {s.movement === 'Serve'
              ? 'Confirm your serving hand, track the player and mark the serve phases. Check the ball path and racket at contact. Coaching appears only when the required points are visible.'
              : 'Trim and tag a movement or take notes. Select Serve for phase markers and coaching.'}
          </p>
          <button className="primary" onClick={details}>
            Trim &amp; details <ArrowRight />
          </button>
          <button className="outline" onClick={markers}>
            Edit markers
          </button>
          {s.notes && <p>{s.notes}</p>}
        </div>
      )}
      {s.movement === 'Serve' && <FilmAdvice />}
      {findings.length > 0 && (
        <button className="test primary" onClick={practice}>
          <Timer />
          10-minute court test <ArrowRight />
        </button>
      )}
    </div>
  )
}
export function Practice({
  f,
  s,
  patch,
}: {
  f: Finding
  s: Session
  patch: (changes: Partial<Session>) => void
}) {
  const p = s.practice
  const metrics = ['Serves in', 'Target hits', f.change, 'Mean radar (' + s.unit + ')']
  const compare = (k: number) => {
    const a = p['0-' + k],
      b = p['1-' + k]
    if (!a || !b) return ''
    return (Number(b) - Number(a) > 0 ? '+' : '') + Number((Number(b) - Number(a)).toFixed(1))
  }
  return (
    <div className="practice stack">
      <div className="prompt">
        <Timer />“{f.cue}”
      </div>
      <p>
        <b>0–2 min</b> · Warm up. Pick one target and serve type. Keep effort, camera and radar position
        the same.
      </p>
      <p>
        <b>2–5 min</b> · Hit 8 baseline serves as usual. Count serves in, target hits and the movement
        shown below.
      </p>
      <p>
        <b>5–8 min</b> · {f.drill}
      </p>
      <p>
        <b>8–10 min</b> · Check both sets on video. {f.criterion}
      </p>
      <p>
        Count movement successes against the same baseline reference in both sets. Leave radar blank
        unless measured on both sets.
      </p>
      <table>
        <thead>
          <tr>
            <th>Measure</th>
            <th>Baseline</th>
            <th>Cue</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((label, k) => (
            <tr key={k}>
              <td>{label}</td>
              {[0, 1].map((col) => {
                const key = col + '-' + k
                return (
                  <td key={key}>
                    <input
                      aria-label={label + (col ? ' cue' : ' baseline')}
                      type="number"
                      min={k === 3 ? 1 : 0}
                      max={k === 3 ? 400 : 8}
                      step={k === 3 ? 0.1 : 1}
                      placeholder={k === 3 ? '—' : '/ 8'}
                      value={p[key] ?? ''}
                      onChange={(e) => {
                        if (e.target.validity.valid) patch({ practice: { ...p, [key]: e.target.value } })
                      }}
                    />
                  </td>
                )
              })}
              <td>{compare(k) || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {metrics
          .slice(0, 3)
          .map((name, k) =>
            compare(k)
              ? name +
                (+compare(k) > 0
                  ? ' improved by ' + compare(k)
                  : +compare(k) < 0
                    ? ' fell by ' + Math.abs(+compare(k))
                    : ' stayed the same') +
                '. '
              : '',
          )}
        {compare(3)
          ? 'Radar change ' + compare(3) + ' ' + s.unit + '. One test cannot establish a cause.'
          : 'Without readings for both sets, pace remains an open question.'}
      </p>
    </div>
  )
}

export function Comparison({
  s,
  c,
  data,
  other,
  mirror,
  setMirror,
  choose,
  phaseMode,
  setPhaseMode,
  open,
}: Props & {
  other: Props
  mirror: boolean
  setMirror: (v: boolean) => void
  choose: () => void
  phaseMode: boolean
  setPhaseMode: (v: boolean) => void
  open: () => void
}) {
  const r = other.s
  const both = s.markers.contact != null && r.markers.contact != null
  const real = isRealtime(c, s) && isRealtime(other.c, r)
  const diff = (a: number | null, b: number | null) => (a != null && b != null ? Math.abs(a - b) : null)
  const d = diff(data.fall, other.data.fall),
    angle = (s.leg ?? 'Front') === (r.leg ?? 'Front') ? diff(data.flex, other.data.flex) : null
  const similar = s.view && s.view === r.view && c.width === other.c.width && c.height === other.c.height
  const ra = mph(s),
    rb = mph(r)
  return (
    <div className="compare stack">
      <div className="textblock">
        <h3>Compare attempts</h3>
        <button className="choose" onClick={choose}>
          <img src={'/api/media/' + other.c.id + '/thumb.jpg'} />
          <span>
            <b>{other.c.name}</b>
            <small>
              {r.name} · {r.role}
              {other.c.recordedOn && ' · ' + recordingDay(other.c)}
            </small>
          </span>
          <ChevronDown />
        </button>
        <p>
          {both
            ? 'Aligned at the start of contact.'
            : 'Showing segment starts. Mark contact on both attempts to synchronize.'}
        </p>
        <div className="tabs small">
          <button className={!phaseMode ? 'active' : ''} onClick={() => setPhaseMode(false)}>
            {real ? 'Real time' : 'Source time'}
          </button>
          <button className={phaseMode ? 'active' : ''} onClick={() => setPhaseMode(true)}>
            Match phases
          </button>
        </div>
        <p>
          {phaseMode
            ? 'Select a phase below the video for paired stills. Play resumes contact sync.'
            : 'Playback preserves source intervals. ' +
              (real
                ? 'Compare the rhythm at 1×.'
                : 'Slow or unverified footage cannot establish real rhythm.')}
        </p>
        <label className="check">
          <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> Mirror
          reference {mirror ? '· display only' : ''}
        </label>
        <dl>
          {(['movement', 'hand', 'view', 'stance', 'number', 'serveType', 'target'] as const).map(
            (k, j) => (
              <div key={k}>
                <dt>{['Movement', 'Hand', 'View', 'Stance', 'Serve', 'Type', 'Target'][j]}</dt>
                <dd className={s[k] && r[k] && s[k] !== r[k] ? 'mismatch' : ''}>
                  {s[k] || '?'} / {r[k] || '?'} {s[k] && r[k] && s[k] !== r[k] ? '· mismatch' : ''}
                </dd>
              </div>
            ),
          )}
        </dl>
        <small>
          ? means unknown. Check stance, framing and serve type before interpreting a difference.
        </small>
        <button className="subtle" onClick={open}>
          Review second attempt <ArrowRight />
        </button>
      </div>
      {s.movement === 'Serve' && r.movement === 'Serve' && (
        <div className="textblock">
          <h3>Visible differences</h3>
          {similar && d != null ? (
            <p>
              Your ball falls {data.fall} px vs. {other.data.fall} px in the reference.{' '}
              {d > 0
                ? 'That’s ' +
                  d +
                  ' px ' +
                  (data.fall! > other.data.fall! ? 'more' : 'less') +
                  ' descent in your image.'
                : 'The projected drops match.'}{' '}
              Depth and camera position affect this gap. The amount of descent alone cannot tell you
              whether to lower the toss.
            </p>
          ) : (
            <p>
              Compare the toss visually. Both arcs and matching views are needed for a pixel comparison.
            </p>
          )}
          {similar && angle != null && (
            <p>
              {s.leg ?? 'Front'} knee bend at trophy is {data.flex}° vs. {other.data.flex}°. Treat this
              as style or projection. More bend is not a pace target.
            </p>
          )}
          {(data.speed.estimate || other.data.speed.estimate) && (
            <p>
              Video · {data.speed.label} / {other.data.speed.label}. Compare only similar flight
              intervals and camera setups.
            </p>
          )}
          {ra != null && rb != null ? (
            <p>
              Radar · {s.radar} {s.unit} / {r.radar} {r.unit}.{' '}
              {ra === rb
                ? 'Equal readings.'
                : (ra > rb ? 'Your attempt' : 'Reference') +
                  ' was faster by ' +
                  Math.abs(ra - rb).toFixed(1) +
                  ' mph.'}
            </p>
          ) : (
            <p>Two measured readings are needed to rank pace.</p>
          )}
        </div>
      )}
      {r.role !== 'Professional' && <Context />}
    </div>
  )
}
