import { useState } from 'react'
import { ArrowLeft, ArrowRight, Crosshair, Eye, EyeOff, ScanLine, Waypoints } from 'lucide-react'
import type { Clip, Frame, Point, Session } from './model.ts'
import { fmt, joints } from './model.ts'
import { bones, lines, markedStages, stages } from './guide.ts'
import type { Guide, Line } from './guide.ts'
import { phases, stageSource, reviewSource } from './serve.ts'

const lime = '#c2fa50',
  blue = '#62baff'
function pointName(id: number) {
  return id === 50 ? 'Hip center' : id === 51 ? 'Shoulder center' : joints[id]
}
export function drawing(g: Guide, focusOnly: boolean) {
  const keys = focusOnly ? g.ids : [0, ...new Set(bones.flat()), ...g.ids]
  const pts = [g.measured, g.target].flatMap((row) =>
    keys.map((id) => row[id]).filter((v): v is Point => !!v),
  )
  if (!pts.length) return null
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1])
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2,
    cy = (Math.max(...ys) + Math.min(...ys)) / 2
  const scale = Math.min(
    (focusOnly ? 206 : 132) / Math.max(1, Math.max(...xs) - Math.min(...xs)),
    268 / Math.max(1, Math.max(...ys) - Math.min(...ys)),
  )
  function separation() {
    if (!focusOnly || !g.bend) return null
    const a = g.measured[g.focus]!,
      b = g.target[g.focus]!
    const dx = (b[0] - a[0]) * scale,
      dy = (b[1] - a[1]) * scale
    const length = Math.hypot(dx, dy)
    if (length < 34) return null
    return (
      <g
        transform={`translate(${(a[0] - cx) * scale + 212} ${(a[1] - cy) * scale + 156}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}
        stroke="#fff"
        strokeWidth="2.3"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d={`M10 0 H${length - 12} m-6 -5 l6 5 -6 5`} />
      </g>
    )
  }
  function skeleton(row: Frame, isGuide: boolean) {
    const x = (p: Point) => (p[0] - cx) * scale + (focusOnly ? 212 : isGuide ? 267 : 93)
    const y = (p: Point) => (p[1] - cy) * scale + 156
    const color = isGuide ? blue : lime
    const focusEdges = g.ids.slice(1).map((id, j) => [g.ids[j], id])
    const ids = [...new Set(bones.flat())]
    const labelY = new Map<number, number>()
    let last = -10
    for (const id of [...g.ids].sort((a, b) => y(row[a]!) - y(row[b]!))) {
      last = Math.min(246 + labelY.size * 22, Math.max(last + 22, y(row[id]!)))
      labelY.set(id, last)
    }
    return (
      <g key={String(isGuide)} stroke={color} fill={color} strokeLinecap="round" strokeLinejoin="round">
        {!focusOnly && (
          <g opacity=".57">
            {bones.map(
              ([a, b]) =>
                row[a] &&
                row[b] && (
                  <line
                    key={a + '-' + b}
                    x1={x(row[a])}
                    x2={x(row[b])}
                    y1={y(row[a])}
                    y2={y(row[b])}
                    strokeWidth="2.5"
                  />
                ),
            )}
            {row[0] && row[51] && (
              <>
                <line x1={x(row[0])} x2={x(row[51])} y1={y(row[0])} y2={y(row[51])} strokeWidth="2" />
                <circle cx={x(row[0])} cy={y(row[0])} r="9" fill="#11191f" strokeWidth="2.5" />
              </>
            )}
            {ids.map((id) => (
              <g key={id}>
                {row[id] && <circle cx={x(row[id])} cy={y(row[id])} r={id > 28 ? 1.8 : 3} />}
              </g>
            ))}
          </g>
        )}
        {focusEdges.map(([a, b]) => (
          <line
            key={a + '-' + b}
            x1={x(row[a]!)}
            x2={x(row[b]!)}
            y1={y(row[a]!)}
            y2={y(row[b]!)}
            strokeWidth={focusOnly ? 4 : 3.5}
            strokeDasharray={focusOnly && isGuide ? '7 7' : undefined}
          />
        ))}
        {g.ids.map((id) => {
          const p = row[id]!
          return (
            <g key={id}>
              {id === g.focus && <circle cx={x(p)} cy={y(p)} r={focusOnly ? 17 : 12} opacity=".18" />}
              <circle
                cx={x(p)}
                cy={y(p)}
                r={focusOnly ? (isGuide ? 8 : 6) : 4.5}
                stroke={isGuide ? color : '#172126'}
                fill={isGuide ? '#13212a55' : color}
                strokeWidth={isGuide ? 2.5 : 1.5}
              >
                <title>{(isGuide ? 'Guide · ' : 'You · ') + pointName(id)}</title>
              </circle>
              {focusOnly && !isGuide && (
                <g stroke="none">
                  <line
                    x1={x(p) - 12}
                    y1={y(p)}
                    x2="76"
                    y2={labelY.get(id)}
                    stroke="#75918e"
                    strokeDasharray="2 3"
                  />
                  <text
                    x="6"
                    y={labelY.get(id)! - 5}
                    fill="#e4ebef"
                    fontSize="15"
                    fontFamily="Arial, sans-serif"
                  >
                    {pointName(id).replace('Left ', '').replace('Right ', '')}
                  </text>
                </g>
              )}
            </g>
          )
        })}
      </g>
    )
  }
  return (
    <svg
      className="guide-plot"
      viewBox="0 0 360 312"
      role="img"
      aria-label={'Projected ' + lines[g.line].toLowerCase() + ' comparison at ' + phases[g.phase]}
    >
      {Array.from({ length: 13 }, (_, i) => (
        <line key={'v' + i} x1={i * 30} y1="0" x2={i * 30} y2="312" stroke="#ffffff0b" />
      ))}
      {Array.from({ length: 11 }, (_, i) => (
        <line key={'h' + i} x1="0" y1={i * 30 + 6} x2="360" y2={i * 30 + 6} stroke="#ffffff0b" />
      ))}
      {!focusOnly && <line x1="180" x2="180" y1="0" y2="312" stroke="#465159" strokeDasharray="3 5" />}
      {skeleton(g.measured, false)}
      {skeleton(g.target, true)}
      {separation()}
    </svg>
  )
}
export function GuideBoard({
  g,
  c,
  i,
  jump,
}: {
  g: Guide
  c: Clip
  i: number
  jump: (k: string) => void
}) {
  const [focus, setFocus] = useState(false)
  return (
    <section className="guide-board">
      <header>
        <h3>
          <Waypoints />
          Pose comparison
        </h3>
        <button className="subtle" disabled={!g.phase} onClick={() => setFocus(!focus)}>
          {focus ? <ScanLine /> : <Crosshair />}
          {focus ? 'Full body' : 'Focus line'}
        </button>
      </header>
      <div className="guide-labels">
        <b>You{g.bend && ' ≈' + g.bend.you + '°'}</b>
        <b>
          {g.ref ? 'Reference' : 'Rehearsal'}
          {g.bend && ' ≈' + g.bend.blue + '°'}
        </b>
      </div>
      <div className="guide-graphic">{g.issue ? <p>{g.issue}</p> : drawing(g, focus)}</div>
      {g.bend && (
        <div className="bend-change" aria-live="polite">
          {g.bend.change
            ? '≈' + Math.abs(g.bend.change) + '° ' + (g.bend.change < 0 ? 'less' : 'more') + ' bend'
            : 'Same bend'}{' '}
          · 2D
        </div>
      )}
      <div className="guide-caption">
        {g.phase ? (
          <button className="time-link" onClick={() => jump(g.phase)}>
            {i !== g.at ? 'Jump to ' : ''}
            {phases[g.phase]} · {fmt(c.times[g.at])}
          </button>
        ) : (
          <span>No phase marked</span>
        )}
        {!g.issue && <span>{pointName(g.focus)}</span>}
      </div>
    </section>
  )
}

export function GuidePanel({
  s,
  c,
  i,
  g,
  jump,
  sessions,
  clips,
  reference,
  setReference,
  amount,
  setAmount,
  show,
  setShow,
  setLine,
  details,
  fix,
  markers,
}: {
  s: Session
  c: Clip
  i: number
  g: Guide
  jump: (k: string) => void
  sessions: Session[]
  clips: Clip[]
  reference: string
  setReference: (id: string) => void
  amount: number
  setAmount: (v: number) => void
  show: boolean
  setShow: (v: boolean) => void
  setLine: (l: Line) => void
  details: () => void
  fix: () => void
  markers: () => void
}) {
  const order = markedStages(s),
    n = order.indexOf(g.phase)
  const stage = stages[g.phase]
  const others = sessions.filter((r) => r.id !== s.id && r.movement === 'Serve')
  const other = others.find((r) => r.id === reference)
  const now = g.at === i
  return (
    <div className="stack forms pose-panel">
      {stage && (
        <section>
          <div className="row spread">
            <button title="Previous guide phase" disabled={n <= 0} onClick={() => jump(order[n - 1])}>
              <ArrowLeft />
            </button>
            <button className="phase-readout" onClick={() => jump(g.phase)}>
              {phases[g.phase]} · {n + 1}/{order.length}
            </button>
            <button
              title="Next guide phase"
              disabled={n === order.length - 1}
              onClick={() => jump(order[n + 1])}
            >
              <ArrowRight />
            </button>
          </div>
          {!now && (
            <button className="outline" onClick={() => jump(g.phase)}>
              Compare at {fmt(c.times[g.at])}
              <ArrowRight />
            </button>
          )}
          <h3>{stage.title}</h3>
          <p>{stage.cue}</p>
          {g.extra && <p className="sequence">{g.extra}</p>}
        </section>
      )}
      <section>
        <label>
          Compare with
          <select value={reference} onChange={(e) => setReference(e.target.value)}>
            <option value="">Rehearsal model</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name} · {other.player} · {clips.find((b) => b.id === other.clip)?.name}
              </option>
            ))}
          </select>
        </label>
        {other && (
          <small>
            {other.role} · {other.hand || 'Unknown hand'} · {other.view || 'Unknown view'} ·{' '}
            {other.serveType || 'Type unknown'} · {other.stance || 'Stance unknown'}. Check that both
            views face the same way.
          </small>
        )}
        {stage && (
          <div className="two line-picker">
            {(Object.keys(lines) as Line[]).map((l) => (
              <button className="outline" aria-pressed={g.line === l} key={l} onClick={() => setLine(l)}>
                {lines[l]}
              </button>
            ))}
          </div>
        )}
        {g.issue ? (
          <>
            <p className="mismatch">{g.issue}</p>
            {!s.hand || !['Side', 'Rear'].includes(s.view) ? (
              <button className="outline" onClick={details}>
                Trim &amp; details
              </button>
            ) : !stage ? (
              <button className="outline" onClick={markers}>
                Mark serve phases
              </button>
            ) : (
              <button className="outline" onClick={fix}>
                Check my points
              </button>
            )}
          </>
        ) : (
          <>
            <b>{g.observation}</b>
            {g.line === 'toss' && g.ids.length === 2 && (
              <small>Shoulder to wrist only. The tossing elbow is hidden.</small>
            )}
            <p>{g.note}</p>
            {!reference && (
              <label className="preview-range">
                Rehearsal amount
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={amount}
                  onChange={(e) => setAmount(+e.target.value)}
                />
                <span className="row spread">
                  <small>Your pose</small>
                  <small>{g.bend?.matchedDrop ? 'Your racket-low bend' : 'Example'}</small>
                </span>
              </label>
            )}
            <button className="outline" aria-pressed={show} onClick={() => setShow(!show)}>
              {show ? <EyeOff /> : <Eye />}
              {show ? 'Hide guide on video' : 'Show guide on video'}
            </button>
          </>
        )}
      </section>
      <section>
        <h4>Reading the lines</h4>
        <p>
          Lime shows your measured points. Blue shows a{' '}
          {other ? 'second attempt' : 'practice example based on your visible limb lengths'}. The video
          guide appears at the marked frame. Between markers, the diagram shows the nearest phase.
        </p>
        <small>
          These are projected 2D positions. Gaps mean a point is unclear. Each shape is an illustration,
          never a grade or a required joint angle.
        </small>
        <div className="row">
          <a href={stageSource} target="_blank" rel="noreferrer">
            Serve stages
          </a>
          <a href={reviewSource} target="_blank" rel="noreferrer">
            Measurement limits
          </a>
        </div>
      </section>
    </div>
  )
}
