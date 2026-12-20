import { useLayoutEffect, useRef, useState, useMemo } from 'react'
import {
  Activity,
  ChevronDown,
  CircleDot,
  Crop,
  Info,
  Maximize,
  Minimize,
  MousePointer2,
  Pause,
  PencilLine,
  Play,
  Repeat,
  ScanLine,
  SkipBack,
  SkipForward,
  Spline,
  TriangleRight,
  X,
  Waypoints,
} from 'lucide-react'
import { active, clamp, fmt, frameAt, mediaURL, midpoint, relative } from './model.ts'
import type { Clip, Session, Tracking, Region, Layer } from './model.ts'
import { measure, phases, series } from './serve.ts'
import { render, view } from './canvas.ts'
import type { Scene } from './canvas.ts'

type PanelProps = Scene & {
  video: React.RefObject<HTMLVideoElement | null>
  onMark?: (x: number, y: number) => void
  onRegion?: (r: Region) => void
  onFit: () => void
  playing?: boolean
  onToggle?: () => void
  onLayer?: (k: Layer) => void
  expanded?: boolean
  expand?: () => void
}
export function VideoPanel(props: PanelProps) {
  const { c, s, t, i, layers, blue, mirror, edit, video, onRegion, onMark, fit, playing } = props
  const ref = useRef<HTMLCanvasElement>(null)
  const anchor = useRef<number[]>([])
  const [box, setBox] = useState<Region | null>(null)
  const [size, setSize] = useState(0)
  useLayoutEffect(() => {
    const o = new ResizeObserver(() => setSize((prev) => prev + 1))
    o.observe(ref.current!)
    return () => o.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = video.current!,
      canvas = ref.current!
    const paint = () => {
      if (el.seeking) return
      render(
        canvas,
        el,
        props,
        canvas.clientWidth,
        canvas.clientHeight,
        window.devicePixelRatio,
        onRegion ? (box ?? s.region) : null,
      )
    }
    const seek = () => {
      if (!playing && Math.abs(el.currentTime - midpoint(c, i)) > 0.0001) el.currentTime = midpoint(c, i)
      else paint()
    }
    if (el.readyState >= 1) seek()
    el.addEventListener('loadedmetadata', seek)
    el.addEventListener('seeked', paint)
    el.addEventListener('loadeddata', paint)
    return () => {
      el.removeEventListener('loadedmetadata', seek)
      el.removeEventListener('seeked', paint)
      el.removeEventListener('loadeddata', paint)
    }
  }, [props, size, box])
  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect(),
      { left, top, z } = view(props, r.width, r.height)
    return [
      clamp(Math.round((e.clientX - r.x - left) / z), 0, c.width - 1),
      clamp(Math.round((e.clientY - r.y - top) / z), 0, c.height - 1),
    ]
  }
  function rectangle(e: React.PointerEvent<HTMLCanvasElement>): Region {
    const [x, y] = pos(e),
      [a, b] = anchor.current
    return [Math.min(a, x), Math.min(b, y), Math.abs(a - x), Math.abs(b - y)]
  }
  const near = Object.entries(s.markers)
    .filter(([, f]) => f <= i)
    .sort((a, b) => b[1] - a[1])[0]
  const label = near && active(s, i) ? phases[near[0]] || near[0] : s.movement
  const manual = Object.values(t.origins[i] ?? {}).includes('Manual')
  return (
    <div className={'screen ' + (blue ? 'blue' : '')}>
      <video ref={video} src={mediaURL(c)} muted playsInline preload="auto" hidden />
      <canvas
        ref={ref}
        aria-label={blue ? 'Comparison recording' : 'Video and tracking overlay'}
        data-frame={i}
        className={onMark || onRegion ? 'mark' : ''}
        onPointerDown={(e) => {
          if (onRegion) {
            anchor.current = pos(e)
            e.currentTarget.setPointerCapture(e.pointerId)
          } else if (onMark) {
            if (props.flightTool) {
              const r = e.currentTarget.getBoundingClientRect()
              const { left, top, z } = view(props, r.width, r.height)
              const u = e.clientX - r.left - left,
                v = e.clientY - r.top - top
              if (u < 0 || u >= c.width * z || v < 0 || v >= c.height * z) return
            }
            const [x, y] = pos(e)
            onMark(x, y)
          } else props.onToggle?.()
        }}
        onPointerMove={(e) => {
          if (onRegion && anchor.current.length) setBox(rectangle(e))
        }}
        onPointerUp={(e) => {
          if (onRegion && anchor.current.length) {
            const r = rectangle(e)
            if (r[2] > 32 && r[3] > 32) onRegion(r)
            anchor.current = []
            setBox(null)
          }
        }}
      />
      <div className="onscreen">
        <span className="video-label">
          <i />
          {blue
            ? s.player + (mirror ? ' · Mirrored' : '')
            : label === 'Trophy'
              ? 'Trophy position'
              : label}
        </span>
        <div className="row tight">
          {s.region && !onRegion && !props.flightTool && (
            <button title={fit ? 'Focus on player' : 'Fit full frame'} onClick={props.onFit}>
              {fit ? <Crop /> : <ScanLine />}
            </button>
          )}
          {props.expand && (
            <button
              title={props.expanded ? 'Exit expanded view' : 'Expand player'}
              onClick={props.expand}
            >
              {props.expanded ? <Minimize /> : <Maximize />}
            </button>
          )}
        </div>
      </div>
      {blue ? (
        <span className="stamp">
          {fmt(c.times[i])} · {label}
        </span>
      ) : (
        <>
          {props.flightTool ? (
            <span className="manual">
              {props.flightTool === 'ball'
                ? 'Mark ball center'
                : 'Mark scale ' + props.flightTool.toUpperCase()}
            </span>
          ) : (
            (manual || edit) && (
              <span className="manual">{edit ? 'Mark on frame' : 'Includes manual points'}</span>
            )
          )}
          {props.onLayer && (
            <div className="layers">
              {(
                [
                  ['skeleton', 'Skeleton', Waypoints],
                  ['angles', 'Angles', TriangleRight],
                  ['ball', 'Toss', CircleDot],
                  ['racket', 'Racket', Spline],
                ] as const
              ).map(([key, name, Icon]) => (
                <button
                  key={key}
                  aria-pressed={layers[key]}
                  title={'Toggle ' + name.toLowerCase()}
                  onClick={() => props.onLayer!(key)}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

type Temporal = { c: Clip; s: Session; i: number; seek: (i: number) => void }
export function ChartPanel({ c, s, t, i, seek, info }: Temporal & { t: Tracking; info: () => void }) {
  const idx = useMemo(
    () => Array.from({ length: s.end - s.start + 1 }, (_, j) => s.start + j),
    [s.start, s.end],
  )
  const start = c.times[s.start],
    span = c.times[s.end] - start || 1
  const x = (j: number) => (100 * (c.times[j] - start)) / span
  const graphs = useMemo(() => {
    const rows = idx.map((j) => measure(s, t.frames[j]).values)
    return series.map((line, k) => {
      const a = rows.map((v) => v[k])
      const known = a.filter((v) => v != null)
      const min = k === 3 ? Math.min(0, ...known) : 0
      const max = k === 0 ? Math.max(70, ...known) : k === 3 ? Math.max(1, ...known) : 180
      const y = (v: number) => 95 - (90 * (v - min)) / (max - min || 1)
      const paths: string[] = []
      let draw = false
      idx.forEach((j, n) => {
        const v = a[n]
        if (v == null) {
          draw = false
          return
        }
        if (!draw || c.times[j] - c.times[j - 1] > 0.15) paths.push('')
        paths[paths.length - 1] +=
          (paths[paths.length - 1] ? ' L' : 'M') + (x(j) * 5).toFixed(2) + ' ' + y(v).toFixed(2)
        draw = true
      })
      return {
        ...line,
        name: k === 0 && s.movement === 'Serve' ? (s.leg ?? 'Front') + ' knee bend' : line.name,
        a,
        paths,
        y,
      }
    })
  }, [t, s.hand, s.leg, s.movement, idx, c])
  const [hover, setHover] = useState<number>()
  function position(e: React.PointerEvent<HTMLDivElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    return frameAt(c.times, start + clamp((e.clientX - b.left) / b.width, 0, 1) * span)
  }
  const cursor = clamp(x(i), 0, 100) + '%'
  return (
    <section className="graphs">
      <header className="section-title">
        <span>
          <Activity />
          Motion graphs
        </span>
        <button className="subtle" title="Projected 2D definitions" onClick={info}>
          2D <Info />
        </button>
      </header>
      <div
        className="plots"
        onPointerDown={(e) => {
          seek(position(e))
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const j = position(e)
          setHover(j)
          if (e.buttons) seek(j)
        }}
        onPointerLeave={() => setHover(undefined)}
      >
        {graphs.map(({ name, color, paths, a, y, unit, desc }, k) => {
          const val = a[i - s.start],
            v = hover == null ? null : a[hover - s.start]
          return (
            <div className="metric" key={name} title={desc}>
              <div className="metric-label">
                <span>
                  <i style={{ background: color }} />
                  {name}
                </span>
                <b style={{ color }}>
                  {hover != null && <small>{v == null ? '—' : v + unit}</small>}
                  {val == null ? '—' : val + unit}
                </b>
              </div>
              <div className="plot">
                <svg viewBox="0 0 500 100" preserveAspectRatio="none" role="img" aria-label={name}>
                  <defs>
                    <linearGradient id={'shade' + k} x1="0" x2="0" y1="0" y2="1">
                      <stop stopColor={color} stopOpacity=".18" />
                      <stop offset="1" stopColor={color} stopOpacity=".01" />
                    </linearGradient>
                  </defs>
                  {paths.map((d, j) => {
                    const parts = d.split(' ')
                    return (
                      <g key={j}>
                        <path
                          fill={'url(#shade' + k + ')'}
                          d={d + ' L' + parts.at(-2)!.slice(1) + ' 100 L' + parts[0].slice(1) + ' 100Z'}
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={color}
                          strokeWidth="1.7"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    )
                  })}
                </svg>
                {paths.length === 0 && (
                  <small className="empty-line">
                    {!s.hand ? 'Set hand in details' : 'No reliable points'}
                  </small>
                )}
                {active(s, i) && (
                  <>
                    <div className="hair" style={{ left: cursor }} />
                    {val != null && (
                      <i
                        className="bead"
                        style={{ left: cursor, top: y(val) + '%', background: color }}
                      />
                    )}
                  </>
                )}
                {hover != null && <div className="hair hover" style={{ left: x(hover) + '%' }} />}
              </div>
            </div>
          )
        })}
        <div className="axis">
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <span key={v}>{(start + span * v).toFixed(1)}s</span>
          ))}
        </div>
      </div>
      <footer>
        <span>
          <i /> {hover != null ? fmt(c.times[hover]) : fmt(c.times[i])}
        </span>
        <span>
          {relative(c, s, hover ?? i)}
          {s.markers.contact != null &&
          (hover ?? i) !== s.markers.contact &&
          relative(c, s, hover ?? i) !== 'Contact'
            ? ' to contact'
            : ''}
        </span>
      </footer>
    </section>
  )
}

export function Timeline({
  c,
  s,
  i,
  seek,
  playing,
  toggle,
  rate,
  setRate,
  loop,
  setLoop,
  edit,
  mark,
  step,
  jump,
  mode,
  resetLoop,
  customLoop,
}: Temporal & {
  playing: boolean
  toggle: () => void
  rate: number
  setRate: (r: number) => void
  loop: boolean
  setLoop: () => void
  edit: () => void
  mark: () => void
  step: (n: number) => void
  jump: (k: string) => void
  mode: boolean
  resetLoop: () => void
  customLoop?: [number, number]
}) {
  const a = mode ? 0 : s.start,
    b = mode ? c.times.length - 1 : s.end
  const span = c.times[b] - c.times[a] || 1
  const x = (j: number) => clamp((c.times[j] - c.times[a]) / span, 0, 1) * 100 + '%'
  const near = Object.entries(s.markers)
    .filter(([, v]) => v <= i)
    .sort((a, b) => b[1] - a[1])[0]?.[0]
  const cells = useMemo(
    () =>
      Array.from({ length: 22 }, (_, j) => {
        const at = frameAt(c.times, c.times[a] + (span * (j + 0.5)) / 22)
        return c.samples.reduce(
          (best, v, n) => (Math.abs(at - v) < Math.abs(at - c.samples[best]) ? n : best),
          0,
        )
      }),
    [c, a, span],
  )
  return (
    <div className="timeline">
      <div className="phasebar">
        <div className="phaseitems">
          {Object.entries(
            s.movement === 'Serve'
              ? phases
              : Object.fromEntries(Object.keys(s.markers).map((k) => [k, k])),
          ).map(([key, name]) => (
            <button
              className={near === key ? 'selected' : ''}
              key={key}
              title={s.markers[key] == null ? 'Place marker' : fmt(c.times[s.markers[key]])}
              onClick={() => jump(key)}
            >
              <i className={s.markers[key] == null ? 'unset' : ''} />
              {name}
            </button>
          ))}
          {s.movement !== 'Serve' && !Object.keys(s.markers).length && (
            <small>Review the recording or add a marker</small>
          )}
        </div>
        <button className="icon" title="Edit markers and loop" onClick={mark}>
          <PencilLine />
        </button>
      </div>
      <div className="film">
        {cells.map((v, j) => (
          <div
            key={j}
            style={{
              backgroundImage: 'url(' + mediaURL(c, 'strip.jpg') + ')',
              backgroundSize: c.samples.length * 100 + '% 100%',
              backgroundPosition: (100 * v) / (c.samples.length - 1 || 1) + '% 50%',
            }}
          />
        ))}
        {Object.entries(s.markers).map(([key, v]) => (
          <i className="marker" key={key} style={{ left: x(v) }} />
        ))}
        <div className="shade" style={{ width: x(customLoop?.[0] ?? s.start) }} />
        <div className="shade right" style={{ left: x(customLoop?.[1] ?? s.end) }} />
        <div className="needle" style={{ left: x(i) }} />
        <input
          type="range"
          min={c.times[a]}
          max={c.times[b]}
          step="any"
          value={c.times[i]}
          aria-label="Timeline"
          onChange={(e) => seek(frameAt(c.times, +e.target.value))}
        />
      </div>
      <div className="transport">
        <div className="row">
          <button className="icon" title="Previous frame (←)" onClick={() => step(-1)}>
            <SkipBack fill="currentColor" />
          </button>
          <button className="play" title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={toggle}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </button>
          <button className="icon" title="Next frame (→)" onClick={() => step(1)}>
            <SkipForward fill="currentColor" />
          </button>
          <span className="timer">
            {fmt(c.times[i])} <em>/ {fmt(c.duration)}</em>
          </span>
        </div>
        <div className="row">
          {customLoop && (
            <button className="subtle" onClick={resetLoop}>
              Clear loop <X />
            </button>
          )}
          <button className="icon" title="Loop (L)" aria-pressed={loop} onClick={setLoop}>
            <Repeat />
          </button>
          <label className="rate">
            <select aria-label="Playback speed" value={rate} onChange={(e) => setRate(+e.target.value)}>
              {[0.25, 0.5, 0.75, 1].map((v) => (
                <option key={v} value={v}>
                  {v}×
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
          <button className="correct" aria-label="Fix points" onClick={edit}>
            <MousePointer2 /> <span>Fix points</span>
          </button>
        </div>
      </div>
    </div>
  )
}
