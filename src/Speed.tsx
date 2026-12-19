import { ArrowRight, Camera, Check, ChevronRight, Gauge, X } from 'lucide-react'
import type { Clip, Flight, Session, Tracking } from './model.ts'
import { fmt, mph } from './model.ts'
import type { Speed } from './flight.ts'
import { blockers, flightFrames, setupAdvice, scaleAdvice, scaleSource } from './flight.ts'

export type MarkTool = 'a' | 'b' | 'ball'
export function FilmAdvice() {
  return (
    <div className="textblock film-advice">
      <h3>
        <Camera />
        Next recording
      </h3>
      <p>{setupAdvice}</p>
      <p>
        {scaleAdvice}{' '}
        <a href={scaleSource} target="_blank" rel="noreferrer">
          Calibration guide
        </a>
      </p>
    </div>
  )
}
export function SpeedReadout({ s, speed, open }: { s: Session; speed: Speed; open?: () => void }) {
  return (
    <div className="speed" aria-live="polite">
      <Gauge />
      <span>
        <b>{speed.label}</b>
        {speed.estimate && (
          <small>
            ≈ {Math.round((speed.estimate.mps * 3.6) / (s.unit === 'mph' ? 1 : 1.609344))}{' '}
            {s.unit === 'mph' ? 'km/h' : 'mph'} · {flightFrames(s).length} verified centers
          </small>
        )}
        <small>{speed.reason}</small>
        <strong>Radar · {mph(s) == null ? 'No reading' : s.radar + ' ' + s.unit}</strong>
        {open && (
          <button className="subtle" onClick={open}>
            Ball speed <ChevronRight />
          </button>
        )}
      </span>
    </div>
  )
}
export function FlightEditor({
  s,
  c,
  i,
  t,
  speed,
  tool,
  select,
  seek,
  patch,
  details,
  markers,
}: {
  s: Session
  c: Clip
  i: number
  t: Tracking
  speed: Speed
  tool: MarkTool
  select: (k: MarkTool) => void
  seek: (i: number) => void
  patch: (p: Partial<Session>) => void
  details: () => void
  markers: () => void
}) {
  const f = s.flight ?? {}
  const update = (fields: Partial<Flight>) => patch({ flight: { ...f, checked: undefined, ...fields } })
  const ids = flightFrames(s)
  const end = s.contactEnd ?? s.markers.contact
  const blocked = blockers(c, s).length > 0
  const fp = t.frames[i]?.ball
  const canUse = i > end && fp && t.origins[i]?.ball !== 'Interpolated'
  const span = f.a && f.b ? Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) : null
  return (
    <div className="stack forms flight">
      <SpeedReadout {...{ s, speed }} />
      {blocked ? (
        <>
          <section>
            <h4>Capture requirements</h4>
            <p>
              Use a fixed side view of one serve. Mark contact and check timing. A 30 fps export of a 120
              fps recording can contain duplicate or missing frames.
            </p>
            <button className="outline" onClick={details}>
              Trim &amp; details <ArrowRight />
            </button>
            {s.movement === 'Serve' && (
              <button className="outline" onClick={markers}>
                Review contact <ArrowRight />
              </button>
            )}
          </section>
          <FilmAdvice />
        </>
      ) : (
        <>
          <section>
            <h4>1 · Set the scale</h4>
            {s.timing === 'Slow motion' ? (
              <>
                <label>
                  Original capture fps
                  <input
                    type="number"
                    min="1"
                    value={f.captureFps ?? ''}
                    onChange={(e) => update({ captureFps: e.target.value })}
                  />
                </label>
                <small>
                  Enter only for constant slow motion with every captured frame preserved exactly once.
                </small>
              </>
            ) : (
              <small>Real-time source · {c.fps} fps · Using frame timestamps</small>
            )}
            <p>
              Click both ends of a measured length in the video. Use two flat marks along the ball’s
              direction, at the same distance from the camera as the flight.
            </p>
            <div className="two">
              {(['a', 'b'] as const).map((k) => (
                <button key={k} className="outline" aria-pressed={tool === k} onClick={() => select(k)}>
                  {f[k] && <Check />}Point {k.toUpperCase()}
                </button>
              ))}
            </div>
            <label>
              Measured distance (m)
              <input
                type="number"
                min="0.01"
                step="any"
                placeholder="Enter measured length"
                value={f.metres ?? ''}
                onChange={(e) => update({ metres: e.target.value })}
              />
            </label>
            {span != null && <small>Reference spans {Math.round(span)} px</small>}
            <label className="check">
              <input
                type="checkbox"
                checked={!!f.plane}
                onChange={(e) => update({ plane: e.target.checked })}
              />
              The camera was fixed, level and square to the flight. The marks were in the flight plane.
            </label>
          </section>
          <section>
            <h4>2 · Follow the ball</h4>
            <p>
              Mark the center on 4 or more clear frames just after contact. Step with the arrow keys.
              Finish before the bounce. A click corrects the ball on that frame.
            </p>
            <button
              className="outline"
              disabled={end >= s.end}
              onClick={() => {
                select('ball')
                seek(end + 1)
              }}
            >
              Start after contact <ArrowRight />
            </button>
            <button className="outline" aria-pressed={tool === 'ball'} onClick={() => select('ball')}>
              Mark ball · {fmt(c.times[i], 3)}
            </button>
            {i <= end && tool === 'ball' && (
              <small>Advance past the contact window to mark flight.</small>
            )}
            {canUse && !ids.includes(i) && (
              <button className="outline" onClick={() => update({ samples: [...ids, i] })}>
                Use {t.origins[i].ball.toLowerCase()} center
              </button>
            )}
            <div className="sample-list">
              {ids.map((j) => (
                <div key={j}>
                  <button
                    className={i === j ? 'current' : ''}
                    onClick={() => seek(j)}
                    disabled={j < s.start || j > s.end}
                  >
                    {fmt(c.times[j], 3)} · {t.origins[j]?.ball ?? 'Missing'}
                  </button>
                  <button
                    title={'Remove frame ' + (j + 1)}
                    onClick={() => update({ samples: ids.filter((n) => n !== j) })}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
            <label className="check">
              <input
                type="checkbox"
                disabled={!speed.review}
                checked={!!speed.review && f.checked === speed.review}
                onChange={(e) => update({ checked: e.target.checked ? speed.review : undefined })}
              />
              I verified every center on the same ball, after contact and before the bounce.
            </label>
            {ids.length >= 4 && (
              <div className="speed-feedback">
                {speed.estimate && <b>{speed.label}</b>}
                <small>{speed.reason}</small>
              </div>
            )}
            {!!ids.length && (
              <button className="subtle" onClick={() => update({ samples: [] })}>
                Clear selection · keep ball edits
              </button>
            )}
          </section>
        </>
      )}
      <section>
        <h4>How the estimate works</h4>
        <p>
          We convert the straight-line distance between the first and last selected ball centers to
          metres and divide by elapsed capture time. The intervening centers check for drift.
        </p>
        <small>
          The range allows ±5 px at each mark, more for a less even track, and ±1 cm in the scale length.
          It assumes correct timing and camera alignment. Depth, blur and lens distortion can cause
          larger errors. This is an early flight average. Use radar separately for a measured reading.
        </small>
        <a href={scaleSource} target="_blank" rel="noreferrer">
          How line calibration works
        </a>
      </section>
    </div>
  )
}
