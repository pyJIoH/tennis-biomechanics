import { useEffect, useRef } from 'react'
import { Check, ChevronRight, Plus, Printer, RefreshCw, Trash2, X } from 'lucide-react'
import { fmt, mediaURL, recordingDay, mph } from './model.ts'
import { setupAdvice, scaleAdvice } from './flight.ts'
import type { Clip, Session } from './model.ts'
import { stageSource, reviewSource, phases } from './serve.ts'
import { drawing } from './Guide.tsx'
import { stages, lines } from './guide.ts'
import type { Guide } from './guide.ts'
import type { Lesson } from './serve.ts'
import { Context, Source } from './Coaching.tsx'

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: React.ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <header className="dialog-header">
          <h2>{title}</h2>
          <button className="icon" title="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Library({
  clips,
  sessions,
  current,
  choose,
  refresh,
  busy,
  compare,
  history,
  remove,
  segment,
  add,
}: {
  clips: Clip[]
  sessions: Session[]
  current?: Session
  choose: (s: Session) => void
  refresh: () => void
  busy: boolean
  compare?: boolean
  history?: boolean
  remove: (s: Session) => void
  segment?: boolean
  add?: (c: Clip) => void
}) {
  const features = ['hand', 'view', 'stance', 'serveType', 'number', 'target'] as const
  const score = (candidate: Session) => {
    if (!compare || !current) return 0
    if (current.id === candidate.id) return -100
    const same = current.movement === candidate.movement
    return features.reduce(
      (total, k) => total + (!current[k] || !candidate[k] ? 0 : current[k] === candidate[k] ? 1 : -1),
      same ? 15 : 0,
    )
  }
  const best = (c: Clip) => Math.max(...sessions.filter((v) => v.clip === c.id).map(score))
  const order = compare ? [...clips].sort((a, b) => best(b) - best(a)) : clips
  return (
    <>
      {!segment && (
        <div className="row spread">
          <small>
            {history ? 'Saved on this device' : './videos/ · ' + clips.length + ' recordings'}
          </small>
          <button className="outline" onClick={refresh} disabled={busy}>
            <RefreshCw className={busy ? 'spin' : ''} />
            {busy ? 'Scanning…' : 'Refresh'}
          </button>
        </div>
      )}
      {compare && (
        <p>
          Closest matches appear first. Tag a supplied pro clip as Professional in its details. Unknown
          settings are shown as ?.
        </p>
      )}
      {compare && sessions.length < 2 && (
        <p>Add another recording to ./videos/ and refresh, or use + to mark another attempt.</p>
      )}
      {order.map((c) => {
        const list = sessions
          .filter((s) => s.clip === c.id && (!history || s.savedAt))
          .sort((a, b) => score(b) - score(a))
        if (history && !list.length) return null
        return c.error ? (
          <p key={c.name}>
            {c.name} · {c.error}
          </p>
        ) : (
          <div key={c.id} className="file">
            {!segment && (
              <button
                className="recording"
                disabled={!list[0] || (compare && current?.id === list[0].id)}
                onClick={() => choose(list[0])}
              >
                <img src={mediaURL(c, 'thumb.jpg')} />
                <div>
                  <b>{c.name}</b>
                  {c.recordedOn && <small>Recorded {recordingDay(c)}</small>}
                  <small>
                    {fmt(c.duration)} · {c.width} × {c.height} · {c.fps} fps
                  </small>
                </div>
                {current?.clip === c.id ? <Check /> : <ChevronRight />}
              </button>
            )}
            {list.map((s) => (
              <div className="item" key={s.id}>
                <button
                  className={s.id === current?.id ? 'current' : ''}
                  disabled={compare && s.id === current?.id}
                  onClick={() => choose(s)}
                >
                  <div>
                    <b>
                      {s.name || 'Untitled'} {s.radar && ' · ' + s.radar + ' ' + s.unit}
                    </b>
                    <small>
                      {s.player} · {s.movement} · {fmt(c.times[s.start])}–{fmt(c.times[s.end])}
                    </small>
                    {compare && (
                      <small>{[s.role, ...features.map((k) => s[k] || '?')].join(' · ')}</small>
                    )}
                    {history && s.savedAt && <small>Saved {new Date(s.savedAt).toLocaleString()}</small>}
                  </div>
                  {s.id === current?.id && <Check />}
                </button>
                {!compare && (history || segment) && (
                  <button title="Delete session" className="icon" onClick={() => remove(s)}>
                    <Trash2 />
                  </button>
                )}
              </div>
            ))}
            {add && (
              <button className="outline" onClick={() => add(c)}>
                <Plus />
                Add segment
              </button>
            )}
          </div>
        )
      })}
      {history && !sessions.some((s) => s.savedAt) && (
        <p>Save an attempt to keep it in session history.</p>
      )}
      {compare && current?.movement === 'Serve' && !sessions.some((v) => v.role === 'Professional') && (
        <Context />
      )}
      {!history && !segment && (
        <p>
          Place MP4 or MOV recordings in <code>./videos/</code> and click Refresh. The service creates
          local playback copies. Originals stay read-only.
        </p>
      )}
    </>
  )
}
export function PrintLesson({
  c,
  s,
  data,
  images,
  diagrams,
}: {
  c: Clip
  s: Session
  data: Lesson
  images: Record<string, string>
  diagrams: { g: Guide; image: string }[]
}) {
  const f = data.findings[0]
  return (
    <article className="printable">
      <div className="print-head">
        <b>tennis-biomechanics</b>
        <button className="primary" onClick={() => window.print()}>
          <Printer />
          Print / Save PDF
        </button>
      </div>
      <h2>
        {s.name} · {s.player}
        {c.recordedOn && ' · ' + recordingDay(c)}
      </h2>
      <p>
        {c.name} · {s.view || 'Unknown'} view · {s.hand || 'Unknown'} hand ·{' '}
        {s.serveType || 'Type unknown'} · {s.timing || 'Timing unverified'}
      </p>
      <div className="stills">
        {Object.entries(images).map(([label, url]) => (
          <figure key={label}>
            <img src={url} />
            <figcaption>{label}</figcaption>
          </figure>
        ))}
      </div>
      <small>
        {diagrams.length
          ? 'Lime shows your 2D pose. Blue shows the ' +
            (diagrams[0].g.ref ? 'reference clip.' : 'rehearsal example.') +
            ' See the guide on page two.'
          : 'Source timestamps · projected 2D · manual edits included where marked in review'}
      </small>
      {data.strength && (
        <p>
          <b>Strength · {data.strength.title}</b> — {data.strength.description}
        </p>
      )}
      {data.findings.map((v, j) => (
        <section key={v.title}>
          <h3>
            {j + 1}. {v.title} · {fmt(c.times[v.frame])}
          </h3>
          <p>
            <b>What I see</b> — {v.observation}
          </p>
          <p>
            <b>Why it may matter</b> — {v.why} {v.alternative} {v.confidence} confidence. {v.reason}{' '}
            <Source href={v.source}>Research</Source>
          </p>
          <p>
            <b>What to try</b> — “{v.cue}” {v.drill} {v.criterion}
          </p>
        </section>
      ))}
      <p>{s.notes}</p>
      <p>{data.warnings.join(' ')}</p>
      <p>
        {data.speed.label} · {data.speed.reason} Radar ·{' '}
        {mph(s) != null ? s.radar + ' ' + s.unit : 'none'}.
      </p>
      {s.movement === 'Serve' && (
        <p>
          <Source href={stageSource}>Eight-stage model</Source> ·{' '}
          <Source href={reviewSource}>Serve review</Source> · No laboratory angle targets.
        </p>
      )}
      {s.movement === 'Serve' && (
        <p>
          <b>Next recording</b> · {setupAdvice} {scaleAdvice}
        </p>
      )}
      {f && (
        <section>
          <h3>10-minute court test</h3>
          <p>
            Warm up for 2 min. Hit 8 baseline serves in 3 min, then 8 in 3 min with one cue. “{f.cue}”
            Keep target, effort and serve type similar. Use the last 2 min to compare results. Without
            radar, pace stays open.
          </p>
          <table>
            <thead>
              <tr>
                <th>Set</th>
                <th>In</th>
                <th>Target</th>
                <th>{f.change}</th>
                <th>Mean radar ({s.unit})</th>
              </tr>
            </thead>
            <tbody>
              {['Baseline', 'Cue'].map((name, j) => (
                <tr key={name}>
                  <th>{name}</th>
                  {[0, 1, 2, 3].map((n) => (
                    <td key={n}>{s.practice[j + '-' + n] || '____'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {diagrams.length > 0 && (
        <div className="guide-sheet">
          <b>
            tennis-biomechanics · {s.name} {c.recordedOn && ' · ' + recordingDay(c)}
          </b>
          <h2>Serve guide</h2>
          <p>
            The solid lime line follows your visible joints. The dashed blue line shows{' '}
            {diagrams[0].g.ref
              ? 'the same phase from ' + diagrams[0].g.ref + '.'
              : 'one way to rehearse the movement with your proportions.'}{' '}
            Where the colors overlap, the two positions agree. Individual positions vary.
          </p>
          {diagrams.map(({ g, image }) => (
            <div className="guide-row" key={g.phase}>
              <img src={image} alt={phases[g.phase] + ' with guide'} />
              <div className="guide-print-plot">{drawing(g, true)}</div>
              <div>
                <small>
                  {phases[g.phase]} · {fmt(c.times[g.at])}
                </small>
                <h3>{lines[g.line]}</h3>
                <p>{g.observation}</p>
                <p>{stages[g.phase].cue}</p>
                {g.bend && (
                  <p>
                    Blue ≈{g.bend.blue}° · {g.bend.change > 0 ? '+' : ''}
                    {g.bend.change}° vs. your bend.{' '}
                    {g.bend.matchedDrop && 'Based on your own racket-low bend.'}
                  </p>
                )}
                {g.phase === 'drop' && !g.ref && g.bend ? (
                  <p>Blue shows the next movement. Let the rise continue naturally.</p>
                ) : (
                  g.extra && <p>{g.extra}</p>
                )}
              </div>
            </div>
          ))}
          <small>
            Projected 2D · source video timestamps · <Source href={stageSource}>Serve stages</Source> ·{' '}
            <Source href={reviewSource}>Measurement limits</Source>
          </small>
        </div>
      )}
    </article>
  )
}
