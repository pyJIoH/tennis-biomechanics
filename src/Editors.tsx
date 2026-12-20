import { useState } from 'react'
import { Crosshair, Focus, LoaderCircle, Scan, X } from 'lucide-react'
import { fmt, joints } from './model.ts'
import type { Clip, Session, Tracking } from './model.ts'
import { definitions, phases, stageSource } from './serve.ts'
import { Source } from './Coaching.tsx'

type Edit = {
  s: Session
  c: Clip
  i: number
  patch: (p: Partial<Session>) => void
  seek: (i: number) => void
}
export function Details({
  s,
  c,
  i,
  patch,
  seek,
  selecting,
  select,
  run,
  busy,
  dateRecording,
}: Edit & {
  selecting: boolean
  select: () => void
  run: () => void
  busy: boolean
  dateRecording: (day: string) => Promise<void>
}) {
  const [day, setDay] = useState(c.recordedOn ?? '')
  const [dateMessage, setDateMessage] = useState('')
  function input(label: string, key: 'player' | 'name' | 'target' | 'radar') {
    return (
      <label>
        {label}
        <input
          type={key === 'radar' ? 'number' : 'text'}
          min="0"
          placeholder="Unknown"
          value={s[key]}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      </label>
    )
  }
  function field(
    label: string,
    key: 'movement' | 'hand' | 'view' | 'stance' | 'number' | 'role' | 'serveType' | 'timing' | 'unit',
    choices: string[],
  ) {
    return (
      <label>
        {label}
        <select
          value={s[key]}
          onChange={(e) => {
            const value = e.target.value
            if (key === 'movement' && value !== s.movement)
              patch({
                movement: value,
                markers: {},
                contactEnd: undefined,
                flight: undefined,
                practice: {},
                serveType: '',
                number: '',
                radar: '',
              })
            else patch({ [key]: value, ...(key === 'unit' ? { radar: '', practice: {} } : {}) })
          }}
        >
          {!['movement', 'role', 'unit'].includes(key) && <option value="">Unknown</option>}
          {choices.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
    )
  }
  function trim(start: number, end: number) {
    const markers = Object.fromEntries(
      Object.entries(s.markers).filter(([, j]) => j >= start && j <= end),
    )
    patch({
      start,
      end,
      markers,
      contactEnd: markers.contact == null ? undefined : Math.min(end, s.contactEnd ?? markers.contact),
    })
  }
  return (
    <div className="forms stack">
      <section>
        <h4>Trim at playhead</h4>
        <small>Seek the full filmstrip. Trimming removes markers outside the selection.</small>
        <div className="two">
          <button className="outline" onClick={() => trim(i, Math.max(s.end, i))}>
            In · {fmt(c.times[s.start])}
          </button>
          <button className="outline" onClick={() => trim(Math.min(i, s.start), i)}>
            Out · {fmt(c.times[s.end])}
          </button>
        </div>
        <div className="row spread">
          <button className="subtle" onClick={() => seek(s.start)}>
            Go to in
          </button>
          <button className="subtle" onClick={() => trim(0, c.times.length - 1)}>
            Full clip
          </button>
          <button className="subtle" onClick={() => seek(s.end)}>
            Go to out
          </button>
        </div>
      </section>
      <section>
        <label htmlFor="recording-day">Recording date</label>
        <div className="row">
          <input
            id="recording-day"
            type="date"
            style={{ flex: 1 }}
            value={day}
            onChange={(e) => {
              setDay(e.target.value)
              setDateMessage('')
            }}
          />
          <button
            className="outline"
            style={{ width: 'auto' }}
            disabled={day === (c.recordedOn ?? '')}
            onClick={async () => {
              try {
                await dateRecording(day)
                setDateMessage('Recording date saved.')
              } catch (e) {
                setDateMessage(String(e))
              }
            }}
          >
            Save date
          </button>
        </div>
        <small aria-live="polite">{dateMessage || 'Shared by all segments of this recording.'}</small>
        <div className="two">
          {input('Segment name', 'name')}
          {input('Player', 'player')}
          {field('Movement', 'movement', [
            'Untagged',
            'Serve',
            'Forehand',
            'Backhand',
            'Volley',
            'Overhead',
            'Footwork',
            'Rally',
            'Match',
            'Other',
          ])}
          {field('Player role', 'role', ['My attempt', 'Professional', 'Other player'])}
          {field('Hand', 'hand', ['Right', 'Left'])}
          {field('Camera', 'view', ['Rear', 'Side', 'Front', 'Oblique'])}
        </div>
        <small>Changing movement clears its phases and practice log.</small>
        {s.movement === 'Serve' && (
          <label>
            Knee to review
            <select
              value={s.leg ?? 'Front'}
              onChange={(e) => patch({ leg: e.target.value === 'Rear' ? 'Rear' : 'Front' })}
            >
              <option value="Front">Front leg · opposite hitting hand</option>
              <option value="Rear">Rear leg · hitting side</option>
            </select>
          </label>
        )}
        {field('Recording plays in', 'timing', ['Real time', 'Slow motion', 'Variable speed'])}
        <small>
          {c.fps} fps file · {c.vfr ? 'Variable frame rate' : 'Constant frame rate'} ·{' '}
          {c.repeated.length} likely repeats. Confirm using capture settings.
        </small>
      </section>
      <section>
        <h4>Player tracking</h4>
        <button className="outline" onClick={select}>
          <Focus />
          {selecting ? 'Cancel selection' : s.region ? 'Reselect player' : 'Select player'}
        </button>
        {selecting ? (
          <p>
            Drag a box around the player in the video. Include the whole motion and feet. Changing the
            box resets body tracks and body corrections.
          </p>
        ) : (
          <small>
            {s.region
              ? 'Tracking inside your selected box.'
              : 'Using the most prominent player in the whole frame.'}
          </small>
        )}
        <button disabled={busy || selecting} className="primary" onClick={run}>
          {busy ? <LoaderCircle className="spin" /> : <Scan />}
          {busy ? 'Tracking locally…' : 'Track player & ball'}
        </button>
        <small>
          Runs MediaPipe locally for this trim. Manual edits take precedence. Seed racket tracking in Fix
          points.
        </small>
      </section>
      {s.movement === 'Serve' && (
        <section className="two">
          {field('Serve', 'number', ['First', 'Second'])}
          {field('Type', 'serveType', ['Flat', 'Slice', 'Kick'])}
          {field('Stance', 'stance', ['Platform', 'Pinpoint'])}
          {input('Target', 'target')}
          {input('Radar reading', 'radar')}
          {field('Unit', 'unit', ['mph', 'km/h'])}
        </section>
      )}
      <section>
        <label>
          Notes
          <textarea rows={4} value={s.notes} onChange={(e) => patch({ notes: e.target.value })} />
        </label>
        <h4>Flag footage issues</h4>
        {['Blur', 'Occlusion', 'Missing feet', 'Cropped toss', 'Contact hidden'].map((v) => (
          <label key={v} className="check">
            <input
              type="checkbox"
              checked={s.flags?.includes(v) ?? false}
              onChange={(e) =>
                patch({
                  flags: e.target.checked ? [...(s.flags ?? []), v] : s.flags?.filter((x) => x !== v),
                })
              }
            />
            {v}
          </label>
        ))}
      </section>
    </div>
  )
}
export function Points({
  s,
  c,
  i,
  patch,
  k,
  change,
  t,
  follow,
  busy,
}: Edit & { k: string; change: (k: string) => void; t: Tracking; follow: () => void; busy: boolean }) {
  const [original] = useState(s.edits)
  const p = t.frames[i]?.[k]
  const visible = t.origins[i]?.[k]
  const changeEdit = (action: 'reset' | 'undo' | 'hide') => {
    const row = { ...s.edits[i] }
    const prior = original[i]?.[k]
    if (action === 'hide') row[k] = null
    else if (action === 'undo' && prior !== undefined) row[k] = prior
    else delete row[k]
    patch({ edits: { ...s.edits, [i]: row } })
  }
  return (
    <div className="forms stack">
      <section>
        <h4>
          Frame {i + 1} · {fmt(c.times[i], 3)}
        </h4>
        <p>
          Choose a point and click its location on the video. Use ← and → to step. If the point is
          hidden, leave a gap.
        </p>
        <label>
          Point
          <select value={k} onChange={(e) => change(e.target.value)}>
            {['ball', 'racket', ...Object.keys(joints).filter((k) => !isNaN(+k))].map((v) => (
              <option key={v} value={v}>
                {joints[v]}
              </option>
            ))}
          </select>
        </label>
        <p>
          {visible ?? 'Missing'} {p && ' · ' + Math.round(p[0]) + ', ' + Math.round(p[1]) + ' px'}
        </p>
        <div className="two">
          <button className="outline" onClick={() => changeEdit('hide')}>
            Mark hidden
          </button>
          <button
            className="outline"
            disabled={s.edits[i]?.[k] === original[i]?.[k]}
            onClick={() => changeEdit('undo')}
          >
            Undo edit
          </button>
        </div>
        <button
          className="subtle"
          disabled={s.edits[i]?.[k] === undefined}
          onClick={() => changeEdit('reset')}
        >
          Clear manual override
        </button>
        {(k === 'racket' || k === 'ball') && (
          <>
            <button
              className="primary"
              disabled={!p || busy || visible === 'Interpolated'}
              onClick={follow}
            >
              <Crosshair />
              {busy ? 'Following…' : 'Track forward'}
            </button>
            <small>
              Mark the {k === 'racket' ? 'center of the string bed' : 'ball center'} first. Racket rim
              detection or ball optical flow follows up to 35 frames. Check for drift and correct or hide
              bad points. Short gaps between manual marks use dashed interpolation.
            </small>
          </>
        )}
      </section>
      <section>
        <h4>Point sources</h4>
        {Object.keys(joints).map((key) => (
          <button className="point-row" key={key} onClick={() => change(key)}>
            {joints[key]}
            <span>{t.origins[i]?.[key] ?? '—'}</span>
          </button>
        ))}
      </section>
    </div>
  )
}
export function MarkerEditor({
  s,
  c,
  i,
  seek,
  patch,
  custom,
  setCustom,
}: Edit & { custom?: [number, number]; setCustom: (r?: [number, number]) => void }) {
  const [name, setName] = useState(''),
    [error, setError] = useState('')
  const labels =
    s.movement === 'Serve' ? phases : Object.fromEntries(Object.keys(s.markers).map((k) => [k, k]))
  function put(k: string, remove = false) {
    setError('')
    if (!k.trim()) return
    const markers = { ...s.markers, [k]: i }
    if (remove) delete markers[k]
    const sorted = Object.keys(phases).flatMap((v) =>
      markers[v] == null
        ? []
        : v === 'contact' && k !== 'contact'
          ? [markers[v], s.contactEnd ?? markers[v]]
          : [markers[v]],
    )
    if (s.movement === 'Serve' && sorted.some((v, n) => n && sorted[n - 1] > v)) {
      setError('Keep the phases in order. Move or remove the adjacent marker first.')
      return
    }
    patch({ markers, contactEnd: k === 'contact' ? markers.contact : s.contactEnd })
    setName('')
    setCustom()
  }
  return (
    <div className="forms stack">
      <section>
        <p>Seek to a frame, then use Set to move or place a marker. Click a time to jump.</p>
        {Object.entries(labels).map(([k, label]) => (
          <div className="marker-row" key={k}>
            <div className="row spread">
              <b>{label}</b>
              <button
                className="subtle"
                disabled={s.markers[k] == null}
                onClick={() => seek(s.markers[k])}
              >
                {s.markers[k] == null ? '—' : fmt(c.times[s.markers[k]])}
              </button>
              <button className="outline" onClick={() => put(k)}>
                Set
              </button>
              <button className="icon" title={'Clear ' + label} onClick={() => put(k, true)}>
                <X />
              </button>
            </div>
            {s.movement === 'Serve' && <small>{definitions[k]}</small>}
            {k === 'contact' && s.markers.contact != null && (
              <button
                className="subtle"
                disabled={i < s.markers.contact || i > (s.markers.landing ?? s.end)}
                onClick={() => patch({ contactEnd: i })}
              >
                Set window end · {fmt(c.times[s.contactEnd ?? s.markers.contact])}
              </button>
            )}
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
        {s.movement === 'Serve' ? (
          <p>
            Setup → release → loading → cocking → acceleration → contact → deceleration → finish.{' '}
            <Source href={stageSource}>Eight-stage model</Source>
          </p>
        ) : (
          <div className="row">
            <input placeholder="Marker name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="outline" onClick={() => put(name.trim())}>
              Add
            </button>
          </div>
        )}
      </section>
      <section>
        <h4>Loop between markers</h4>
        <div className="two">
          {[0, 1].map((n) => (
            <label key={n}>
              {n ? 'End' : 'Start'}
              <select
                value={custom?.[n] ?? (n ? s.end : s.start)}
                onChange={(e) => {
                  const a = custom?.[0] ?? s.start,
                    b = custom?.[1] ?? s.end,
                    j = +e.target.value
                  if (n ? j > a : j < b) {
                    setCustom(n ? [a, j] : [j, b])
                    setError('')
                  } else setError('Choose an end after the start.')
                }}
              >
                <option value={s.start}>In</option>
                {Object.entries(s.markers).map(([k, v]) => (
                  <option value={v} key={k}>
                    {labels[k] ?? k}
                  </option>
                ))}
                <option value={s.end}>Out</option>
                {custom && <option value={custom[n]}>{fmt(c.times[custom[n]])}</option>}
              </select>
            </label>
          ))}
        </div>
        <button className="subtle" onClick={() => setCustom()}>
          Reset to full segment
        </button>
      </section>
    </div>
  )
}
