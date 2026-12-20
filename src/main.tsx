import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, useMemo } from 'react'
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardList,
  FileDown,
  FolderOpen,
  Gauge,
  History,
  Keyboard,
  LoaderCircle,
  LockKeyhole,
  MonitorPlay,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  SplitSquareHorizontal,
  Waypoints,
  X,
} from 'lucide-react'
import {
  aligned,
  api,
  baseLayers,
  blank,
  buildTrack,
  clamp,
  fmt,
  frameAt,
  midpoint,
  recordingDay,
  mph,
} from './model.ts'
import { blockers, flightFrames } from './flight.ts'
import { FlightEditor } from './Speed.tsx'
import type { MarkTool } from './Speed.tsx'
import type { Clip, Session, Layer, Track, Point, Region } from './model.ts'
import { lesson, phases } from './serve.ts'
import { lines, nearStage, poseGuide, stages } from './guide.ts'
import type { Guide, Line } from './guide.ts'
import { GuideBoard, GuidePanel } from './Guide.tsx'
import { still } from './canvas.ts'
import { ChartPanel, Timeline, VideoPanel } from './Player.tsx'
import { Coach, Comparison, Evidence, Practice } from './Coaching.tsx'
import { Details, MarkerEditor, Points } from './Editors.tsx'
import { Library, Modal, PrintLesson } from './Library.tsx'
import './style.css'

function Brand() {
  return (
    <div className="brand">
      <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
        <circle fill="currentColor" cx="18" cy="18" r="16" />
        <g fill="none" stroke="#0e1012" strokeWidth="2.3" transform="rotate(38 18 18)">
          <path d="M8 3 C18 12 18 24 8 33 M28 3 C18 12 18 24 28 33" />
        </g>
      </svg>
      tennis-biomechanics
    </div>
  )
}

type Dialog =
  | 'library'
  | 'segments'
  | 'history'
  | 'compare'
  | 'help'
  | 'practice'
  | 'print'
  | 'remove'
  | 'loading'
  | null
type Panel = 'coach' | 'evidence' | 'details' | 'markers' | 'points' | 'compare' | 'speed' | 'guide'
const titles = {
  library: 'Video library',
  segments: 'Segments',
  history: 'Session history',
  compare: 'Choose a reference',
  help: 'Keyboard shortcuts',
  practice: '10-minute court test',
  print: 'Lesson preview',
  remove: 'Delete session?',
  loading: 'Preparing annotated frames…',
}
function App() {
  const [clips, setClips] = useState<Clip[]>([]),
    [sessions, setSessions] = useState<Session[]>([])
  const [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(true),
    [error, setError] = useState('')
  const [editNew, setEditNew] = useState(false)
  const [dirty, setDirty] = useState<string[]>([])
  async function scan(refresh = false) {
    setBusy(true)
    setError('')
    try {
      const rows = await api<Clip[]>(refresh ? 'refresh' : 'library', refresh ? 'POST' : 'GET')
      const lists = await Promise.all(
        rows
          .filter((row) => !row.error)
          .map(async (c) => {
            const saved = await api<Session[]>('sessions/' + c.id)
            return saved.length ? saved : [blank(c)]
          }),
      )
      const list = lists.flat()
      setSessions((old) =>
        list.flatMap((s, j) => {
          const drafts = old.filter((v) => v.clip === s.clip && dirty.includes(v.id))
          const same = drafts.find((v) => v.id === s.id)
          const additional = drafts.filter((v) => !list.some((u) => u.id === v.id))
          return [
            ...(list.findIndex((v) => v.clip === s.clip) === j ? additional : []),
            ...(!s.savedAt && additional.length ? [] : [same ?? s]),
          ]
        }),
      )
      setSelected((id) =>
        list.some((v) => v.id === id) ||
        (dirty.includes(id) && rows.some((r) => r.id === sessions.find((v) => v.id === id)?.clip))
          ? id
          : (list[0]?.id ?? ''),
      )
      setClips(rows)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void scan()
  }, [])
  function patch(id: string, p: Partial<Session>, saved = false) {
    setSessions((prev) => prev.map((u) => (u.id === id ? { ...u, ...p } : u)))
    setDirty((prev) => (saved ? prev.filter((v) => v !== id) : prev.includes(id) ? prev : [...prev, id]))
  }
  function add(c: Clip) {
    const s = blank(c, sessions.filter((v) => v.clip === c.id).length + 1)
    setSessions((prev) => [s, ...prev])
    setDirty((prev) => [...prev, s.id])
    setSelected(s.id)
    setEditNew(true)
  }
  async function remove(s: Session) {
    if (s.savedAt) await api('sessions/' + s.clip + '/' + s.id, 'DELETE')
    const next = sessions.filter((v) => v.id !== s.id)
    if (!next.some((v) => v.clip === s.clip)) next.push(blank(clips.find((c) => c.id === s.clip)!))
    if (selected === s.id) setSelected(next.find((v) => v.clip === s.clip)!.id)
    setDirty((prev) => prev.filter((v) => v !== s.id))
    setSessions(next)
    setEditNew(false)
  }
  useEffect(() => {
    if (!dirty.length) return
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [dirty.length])
  const s = sessions.find((v) => v.id === selected) ?? sessions[0]
  const c = clips.find((row) => row.id === s?.clip)
  return (
    <>
      {error && (
        <button className="toast" onClick={() => setError('')}>
          {error} <X />
        </button>
      )}
      {s && c ? (
        <Workspace
          key={s.id}
          {...{ s, c, sessions, clips, patch, remove, add, busy }}
          dateRecording={async (day) => {
            const result = await api<Pick<Clip, 'recordedOn'>>('library/' + c.id + '/date', 'PUT', {
              recordedOn: day || null,
            })
            setClips((prev) => prev.map((row) => (row.id === c.id ? { ...row, ...result } : row)))
          }}
          refresh={() => scan(true)}
          choose={(v) => {
            setSelected(v.id)
            setEditNew(false)
          }}
          draft={dirty.includes(s.id)}
          initial={editNew}
        />
      ) : (
        <>
          <nav>
            <Brand />
          </nav>
          <div className="empty">
            {busy ? (
              <>
                <LoaderCircle className="spin" />
                <h2>Reading local recordings…</h2>
                <p>Preparing private playback copies for new clips.</p>
              </>
            ) : (
              <>
                <FolderOpen />
                <h2>{clips.length ? 'No playable recordings' : 'Your video library is empty'}</h2>
                {clips.map((c) => (
                  <p key={c.name}>
                    {c.name} · {c.error}
                  </p>
                ))}
                <p>
                  Put MP4 or MOV files in <code>./videos/</code> at the project root, then refresh.
                </p>
                <button className="primary" onClick={() => scan(true)}>
                  <RefreshCw />
                  Refresh
                </button>
              </>
            )}
          </div>
        </>
      )}
    </>
  )
}

function Workspace({
  s,
  c,
  dateRecording,
  clips,
  sessions,
  patch: change,
  choose,
  refresh,
  add,
  remove,
  busy,
  draft,
  initial,
}: {
  s: Session
  c: Clip
  dateRecording: (day: string) => Promise<void>
  clips: Clip[]
  sessions: Session[]
  patch: (id: string, p: Partial<Session>, saved?: boolean) => void
  choose: (v: Session) => void
  refresh: () => void
  add: (c: Clip) => void
  remove: (s: Session) => Promise<void>
  busy: boolean
  draft: boolean
  initial: boolean
}) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const [panel, setPanel] = useState<Panel>(initial ? 'details' : 'coach')
  const [tool, setTool] = useState<MarkTool>('a')
  const [previews, setPreviews] = useState<Record<string, number>>({})
  const [diagrams, setDiagrams] = useState<{ g: Guide; image: string }[]>([])
  const [guideLayers, setGuideLayers] = useState({ ...baseLayers, angles: false })
  const [showGuide, setShowGuide] = useState(true)
  const [guideId, setGuideId] = useState('')
  const [focusLines, setFocusLines] = useState<Record<string, Line>>({})
  const [i, setFrame] = useState(s.markers.trophy ?? s.start)
  const [layers, setLayers] = useState(baseLayers)
  const [fit, setFit] = useState(false),
    [refFit, setRefFit] = useState(false),
    [expanded, setExpanded] = useState(false)
  const [loop, setLoop] = useState(true),
    [custom, setCustom] = useState<[number, number]>()
  const [rate, setRate] = useState(1),
    [playing, setPlaying] = useState(false)
  const [editing, setEditing] = useState('ball'),
    [selecting, setSelecting] = useState(false)
  const [mirror, setMirror] = useState(false),
    [phaseMode, setPhaseMode] = useState(false),
    [phase, setPhase] = useState('')
  const [refId, setRefId] = useState(''),
    [pending, setPending] = useState<Session>()
  const [working, setWorking] = useState(false),
    [message, setMessage] = useState(''),
    [images, setImages] = useState<Record<string, string>>({})
  const video = useRef<HTMLVideoElement>(null),
    reference = useRef<HTMLVideoElement>(null)
  const aside = useRef<HTMLDivElement>(null)
  const patch = (p: Partial<Session>) => change(s.id, p)
  const track = useMemo(() => buildTrack(c, s), [s, c]),
    data = useMemo(() => lesson(c, s, track), [s, c, track])
  const other = sessions.find((v) => v.id === refId && v.id !== s.id)
  const b = clips.find((v) => v.id === other?.clip)
  const paired = useMemo(() => {
    if (!b || !other) return
    const t = buildTrack(b, other)
    return { s: other, c: b, t, data: lesson(b, other, t) }
  }, [b, other])
  const compare = panel === 'compare' && paired
  const guiding = panel === 'guide' && s.movement === 'Serve'
  const guideStage = phase && s.markers[phase] === i && stages[phase] ? phase : nearStage(s, i, c.times)
  const source = sessions.find((v) => v.id === guideId && v.id !== s.id && v.movement === 'Serve')
  const sourceClip = clips.find((v) => v.id === source?.clip)
  const modelRef = useMemo(
    () => (source && sourceClip ? { s: source, t: buildTrack(sourceClip, source) } : undefined),
    [source, sourceClip],
  )
  function makeGuide(key: string) {
    const picked = focusLines[key] ?? stages[key]?.line ?? 'trunk'
    const line = picked === 'rise' && s.leg === 'Rear' ? 'rear' : picked
    const amount =
      previews[key + line] ??
      (key === 'contact' && line === 'hit' ? 0 : line === 'rear' && key === 'trophy' ? 100 : 80)
    return poseGuide(s, track, key, line, amount, modelRef)
  }
  const guide = guiding ? makeGuide(guideStage) : undefined
  const refFrame = compare
    ? aligned(c, s, compare.c, compare.s, i, phaseMode && !playing ? phase : undefined)
    : 0
  const trimming = panel === 'details'
  const measuring = panel === 'speed' && !blockers(c, s).length
  const a = custom?.[0] ?? (trimming ? 0 : s.start),
    end = custom?.[1] ?? (trimming ? c.times.length - 1 : s.end)
  const stop = () => {
    video.current?.pause()
    setPlaying(false)
  }
  function seek(j: number) {
    stop()
    setPhase('')
    setFrame(clamp(j, trimming ? 0 : s.start, trimming ? c.times.length - 1 : s.end))
  }
  function step(d: number) {
    seek(i + d)
  }
  function play(from: number) {
    const v = video.current!
    setPhase('')
    if (from !== i || v.ended || Math.abs(v.currentTime - c.times[from]) > 0.08)
      v.currentTime = midpoint(c, from)
    v.playbackRate = rate
    setFrame(from)
    setPlaying(true)
    v.play().catch((e) => {
      if (e.name !== 'AbortError') {
        setMessage('Playback failed. Try refreshing the library.')
        stop()
      }
    })
  }
  function toggle() {
    if (playing) stop()
    else play(i < a || i >= end ? a : i)
  }
  useEffect(() => {
    if (!playing) return
    const v = video.current!
    v.playbackRate = rate
    let id = 0,
      live = true
    function tick(_: number, meta: VideoFrameCallbackMetadata) {
      if (!live) return
      const j = frameAt(c.times, meta.mediaTime)
      if (j > end) {
        if (!loop) {
          stop()
          setFrame(end)
          return
        }
        v.currentTime = midpoint(c, a)
        setFrame(a)
      } else if (j >= a) setFrame(j)
      id = v.requestVideoFrameCallback(tick)
    }
    function done() {
      if (loop) play(a)
      else {
        stop()
        setFrame(end)
      }
    }
    v.addEventListener('ended', done)
    id = v.requestVideoFrameCallback(tick)
    return () => {
      live = false
      v.cancelVideoFrameCallback(id)
      v.removeEventListener('ended', done)
    }
  }, [playing, a, end, loop, rate, c])
  useEffect(() => {
    if (!message) return
    const timeout = setTimeout(() => setMessage(''), 4400)
    return () => clearTimeout(timeout)
  }, [message])
  useEffect(() => {
    aside.current?.scrollTo(0, 0)
    if (panel !== 'details') setSelecting(false)
    if (panel !== 'coach' && panel !== 'compare' && panel !== 'guide' && window.innerWidth <= 1000) {
      aside.current?.parentElement?.scrollIntoView({ block: 'start' })
    }
  }, [panel])
  function showVideo() {
    if (window.innerWidth <= 1000) video.current?.parentElement?.scrollIntoView({ block: 'start' })
  }
  function openPanel(p: Panel) {
    stop()
    if (p === 'speed') {
      setTool(!s.flight?.a ? 'a' : !s.flight.b ? 'b' : 'ball')
      setCustom(undefined)
      setExpanded(false)
    }
    if (trimming || p === 'details') setCustom(undefined)
    if (p !== 'details') setFrame(clamp(i, s.start, s.end))
    setPanel(p)
    if (p === 'points') changePoint(editing)
  }
  function openGuide(key = guideStage) {
    openPanel('guide')
    setExpanded(false)
    setCustom(undefined)
    setShowGuide(true)
    setGuideLayers({ ...baseLayers, angles: false })
    if (s.markers[key] != null) seek(s.markers[key])
    showVideo()
  }
  function open(d: Dialog) {
    stop()
    setDialog(d)
  }
  function jump(k: string) {
    const f = s.markers[k]
    if (f == null) {
      openPanel('markers')
      return
    }
    seek(f)
    setPhase(k)
    if (custom) setCustom(undefined)
    if (compare && phaseMode && compare.s.markers[k] == null)
      setMessage('Reference phase missing. Showing source alignment.')
  }
  function replay(j: number, key: Layer, start?: number, finish?: number) {
    const first = start ?? frameAt(c.times, c.times[j] - 0.65),
      last = finish ?? j
    const range: [number, number] = [
      Math.max(s.start, first),
      Math.min(s.end, frameAt(c.times, c.times[last] + 0.55)),
    ]
    setCustom(range)
    setLoop(true)
    setFit(false)
    setLayers({ ...baseLayers, [key]: true })
    showVideo()
    play(range[0])
  }
  function changePoint(k: string) {
    setEditing(k)
    setLayers((prev) => ({ ...prev, [k === 'ball' || k === 'racket' ? k : 'skeleton']: true }))
  }
  function mark(x: number, y: number) {
    stop()
    patch({ edits: { ...s.edits, [i]: { ...s.edits[i], [editing]: [x, y, 1] } } })
  }
  function markFlight(x: number, y: number) {
    stop()
    if (playing || video.current?.seeking) {
      setMessage('Wait for the frame to stop, then mark the point.')
      return
    }
    const f = { ...s.flight, checked: undefined }
    if (tool !== 'ball') {
      patch({ flight: { ...f, [tool]: [x, y, 1], plane: false } })
      setTool(tool === 'a' && !f.b ? 'b' : tool === 'b' && !f.a ? 'a' : 'ball')
    } else if (i > (s.contactEnd ?? s.markers.contact)) {
      patch({
        edits: { ...s.edits, [i]: { ...s.edits[i], ball: [x, y, 1] } },
        flight: { ...f, samples: [...new Set([...flightFrames(s), i])] },
      })
    } else setMessage('Select a frame after contact first.')
  }
  function region(r: Region) {
    const objects = (rows: Track) =>
      Object.fromEntries(
        Object.entries(rows).map(([n, row]) => [
          n,
          Object.fromEntries(Object.entries(row).filter(([k]) => k === 'ball' || k === 'racket')),
        ]),
      )
    patch({ region: r, points: objects(s.points), edits: objects(s.edits), blur: [] })
    setSelecting(false)
    setFit(false)
  }
  async function run(follow = false) {
    stop()
    setWorking(true)
    try {
      const url = 'track/' + c.id
      if (follow) {
        const p = track.frames[i][editing]!
        const result = await api<Record<string, Point>>(url, 'POST', {
          start: i,
          end: s.end,
          x: p[0],
          y: p[1],
          object: editing,
        })
        const points = { ...s.points }
        for (const [key, v] of Object.entries(result)) {
          if (s.edits[+key]?.[editing] !== undefined) break
          points[+key] = { ...points[+key], [editing]: v }
        }
        patch({ points })
        setMessage(
          Object.keys(result).length
            ? 'Check the tracked frames for drift.'
            : 'No stable track. Mark the next frame by hand.',
        )
      } else {
        const result = await api<{ points: Track; blur: number[] }>(url, 'POST', {
          start: s.start,
          end: s.end,
          region: s.region,
        })
        const points = { ...s.points }
        for (const [key, row] of Object.entries(result.points)) {
          const racket = s.points[+key]?.racket
          points[+key] = racket ? { ...row, racket } : row
        }
        patch({ points, blur: result.blur })
        setMessage('Local tracking complete. Check the overlay and place markers.')
      }
    } catch (e) {
      setMessage(String(e))
    } finally {
      setWorking(false)
    }
  }
  async function save() {
    const savedAt = new Date().toISOString()
    try {
      await api('sessions/' + c.id, 'PUT', { ...s, savedAt })
      change(s.id, { savedAt }, true)
      setMessage('Session saved locally')
    } catch (e) {
      setMessage(String(e))
    }
  }
  async function print() {
    open('loading')
    try {
      const result: Record<string, string> = {}
      const sheets: { g: Guide; image: string }[] = []
      const captures: Record<string, number | undefined> =
        s.movement === 'Serve'
          ? {
              Trophy: s.markers.trophy,
              ...(data.findings[0]?.overlay === 'racket'
                ? { 'Racket low': s.markers.drop }
                : { 'Toss peak': data.peak }),
              Contact: s.markers.contact,
            }
          : {}
      if (guide && showGuide && guide.phase) {
        const keys = [guide.phase, 'trophy', 'drop', 'contact']
        const available = [...new Set(keys)].filter((k) => s.markers[k] != null).slice(0, 3)
        for (const label of Object.keys(captures)) delete captures[label]
        for (const k of available.sort((a, b) => s.markers[a] - s.markers[b]))
          captures[phases[k]] = s.markers[k]
      }
      if (!Object.values(captures).some((f) => f != null)) captures.Frame = i
      for (const [label, j] of Object.entries(captures)) {
        if (j == null) continue
        const k = Object.keys(stages).find((k) => s.markers[k] === j)
        const diagram = guide && showGuide && k ? makeGuide(k) : undefined
        const overlay = diagram && !diagram.issue ? diagram : undefined
        const caption = overlay
          ? ' · ' + lines[overlay.line] + (overlay.ref ? ' vs ' + overlay.ref : ' preview')
          : ''
        const image = await still({
          c,
          s,
          t: track,
          i: j,
          guide: overlay,
          fit: false,
          layers: {
            ...baseLayers,
            angles: !overlay,
            ball: label === 'Toss peak',
            racket: !overlay && (label === 'Contact' || label === 'Racket low'),
          },
        })
        result[label + ' · ' + fmt(c.times[j]) + caption] = image
        if (overlay) sheets.push({ g: overlay, image })
      }
      setDiagrams(sheets)
      setImages(result)
      setDialog('print')
    } catch (e) {
      setDialog(null)
      setMessage(String(e))
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        dialog ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      switch (e.key.toLowerCase()) {
        case ' ':
          toggle()
          break
        case 'arrowright':
          step(e.shiftKey ? 10 : 1)
          break
        case 'arrowleft':
          step(e.shiftKey ? -10 : -1)
          break
        case 'l':
          setLoop(!loop)
          break
        case 'escape':
          setExpanded(false)
          break
        case 'f':
          setFit(!fit)
          break
        case 'm':
          openPanel('markers')
          break
        case '?':
          open('help')
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const libraryProps = {
    sessions,
    clips,
    current: s,
    refresh,
    busy,
    remove: (v: Session) => {
      setPending(v)
      open('remove')
    },
    choose: (v: Session) => {
      if (dialog === 'compare') {
        setRefId(v.id)
        setMirror(false)
        setPhase('')
        setPhaseMode(false)
        openPanel('compare')
      } else choose(v)
      setDialog(null)
    },
  }
  return (
    <>
      <nav>
        <Brand />
        <div className="navigation">
          <button className={!compare && !guiding ? 'active' : ''} onClick={() => openPanel('coach')}>
            <MonitorPlay />
            Review
          </button>
          {s.movement === 'Serve' && (
            <button
              className={guiding ? 'active' : ''}
              aria-label="Serve guide"
              onClick={() => openGuide()}
            >
              <Waypoints />
              Serve guide
            </button>
          )}
          <button
            className={compare ? 'active' : ''}
            onClick={() => (paired ? openPanel('compare') : open('compare'))}
          >
            <SplitSquareHorizontal />
            Compare
          </button>
          <button onClick={() => open('history')}>
            <History />
            History
          </button>
        </div>
        <div className="row tools">
          <span className="privacy">
            <LockKeyhole />
            Local only
          </span>
          <button className="icon" title="Keyboard shortcuts (?)" onClick={() => open('help')}>
            <Keyboard />
          </button>
          <button className="outline" onClick={print}>
            <FileDown />
            <span>Export lesson</span>
          </button>
        </div>
      </nav>
      <main>
        <div className="context">
          <div className="row filebar">
            <button className="filename" title="Open video library" onClick={() => open('library')}>
              <FolderOpen />
              <span>{c.name}</span>
              <ChevronDown />
            </button>
            <div className="segments row tight">
              <button onClick={() => open('segments')}>
                {s.name || 'Untitled'}
                <ChevronDown />
              </button>
              <button className="icon" title="Add segment" onClick={() => add(c)}>
                <Plus />
              </button>
            </div>
          </div>
          <div className="row actions">
            <button className="plain" onClick={() => openPanel('details')}>
              <Scissors />
              Trim &amp; details
            </button>
            <button className="outline" onClick={save} disabled={working}>
              <Save />
              {draft ? 'Save changes' : 'Save session'}
            </button>
          </div>
        </div>
        <div className={'workspace ' + (expanded ? 'expanded' : '')}>
          <section className="review">
            <div className={'media ' + (compare ? 'paired' : '')}>
              <VideoPanel
                c={c}
                s={s}
                video={video}
                i={i}
                t={track}
                guide={showGuide ? guide : undefined}
                layers={guide ? guideLayers : layers}
                fit={fit || selecting || measuring}
                flightTool={measuring ? tool : undefined}
                {...{ playing, expanded }}
                expand={() => setExpanded(!expanded)}
                onFit={() => setFit(!fit)}
                onToggle={toggle}
                edit={panel === 'points' ? editing : undefined}
                onMark={panel === 'points' ? mark : measuring ? markFlight : undefined}
                onLayer={(k) =>
                  guide
                    ? setGuideLayers({ ...guideLayers, [k]: !guideLayers[k] })
                    : setLayers({ ...layers, [k]: !layers[k] })
                }
                onRegion={selecting ? region : undefined}
              />
              {compare ? (
                <VideoPanel
                  {...compare}
                  i={refFrame}
                  blue
                  mirror={mirror}
                  video={reference}
                  layers={layers}
                  fit={refFit}
                  onFit={() => setRefFit(!refFit)}
                />
              ) : guide ? (
                <GuideBoard g={guide} c={c} i={i} jump={jump} />
              ) : (
                <ChartPanel
                  c={c}
                  s={s}
                  i={i}
                  seek={seek}
                  t={track}
                  info={() => {
                    openPanel('evidence')
                    setExpanded(false)
                  }}
                />
              )}
            </div>
            <Timeline
              {...{ s, c, i, seek, playing, toggle, rate, setRate, loop, step, jump }}
              mode={trimming}
              edit={() => {
                openPanel('points')
                setExpanded(false)
              }}
              mark={() => {
                openPanel('markers')
                setExpanded(false)
              }}
              setLoop={() => setLoop(!loop)}
              customLoop={custom}
              resetLoop={() => setCustom(undefined)}
            />
          </section>
          <aside>
            {panel === 'coach' || panel === 'evidence' ? (
              <div className="tabs">
                <button className={panel === 'coach' ? 'active' : ''} onClick={() => setPanel('coach')}>
                  <ClipboardList />
                  Coaching
                </button>
                <button
                  className={panel === 'evidence' ? 'active' : ''}
                  onClick={() => setPanel('evidence')}
                >
                  <Activity />
                  Evidence
                </button>
                <button onClick={() => openPanel('speed')}>
                  <Gauge />
                  Speed
                </button>
              </div>
            ) : (
              <header className="side-head">
                <button className="icon" title="Back to coaching" onClick={() => openPanel('coach')}>
                  <ArrowLeft />
                </button>
                <h3>
                  {
                    {
                      details: 'Trim & details',
                      markers: 'Markers & loop',
                      points: 'Fix points',
                      compare: 'Comparison',
                      speed: 'Ball speed',
                      guide: 'Serve guide',
                    }[panel]
                  }
                </h3>
                {panel !== 'compare' && (
                  <button className="subtle" onClick={() => openPanel('coach')}>
                    <Check />
                    Done
                  </button>
                )}
              </header>
            )}
            <div className="side-content" ref={aside}>
              {panel === 'coach' && (
                <Coach
                  {...{ s, c, data }}
                  play={replay}
                  guide={() => openGuide(s.markers.trophy != null ? 'trophy' : guideStage)}
                  practice={() => open('practice')}
                  details={() => openPanel('details')}
                  markers={() => openPanel('markers')}
                />
              )}
              {guide && (
                <GuidePanel
                  {...{
                    s,
                    c,
                    i,
                    jump,
                    sessions,
                    clips,
                    amount: guide.amount,
                    setAmount: (v: number) => setPreviews({ ...previews, [guideStage + guide.line]: v }),
                    show: showGuide,
                    setShow: setShowGuide,
                  }}
                  g={guide}
                  reference={modelRef?.s.id ?? ''}
                  setReference={setGuideId}
                  setLine={(l) => {
                    if (l === 'rear' || l === 'rise') {
                      const leg = l === 'rear' ? 'Rear' : 'Front'
                      if (leg !== (s.leg ?? 'Front')) patch({ leg })
                    }
                    setFocusLines({ ...focusLines, [guideStage]: l === 'rear' ? 'rise' : l })
                    jump(guideStage)
                  }}
                  details={() => openPanel('details')}
                  markers={() => openPanel('markers')}
                  fix={() => {
                    seek(guide.at)
                    openPanel('points')
                    changePoint(String(guide.focus >= 50 ? 11 : guide.focus))
                  }}
                />
              )}
              {panel === 'evidence' && (
                <Evidence {...{ s, c, data }} openSpeed={() => openPanel('speed')} />
              )}
              {panel === 'speed' && (
                <FlightEditor
                  {...{ s, c, i, t: track, patch, seek, tool }}
                  speed={data.speed}
                  select={(k) => {
                    stop()
                    setTool(k)
                    showVideo()
                  }}
                  details={() => openPanel('details')}
                  markers={() => openPanel('markers')}
                />
              )}
              {panel === 'details' && (
                <Details
                  {...{ s, c, i, patch, seek, selecting }}
                  dateRecording={dateRecording}
                  busy={working}
                  run={() => run()}
                  select={() => {
                    stop()
                    if (!selecting) showVideo()
                    setSelecting(!selecting)
                  }}
                />
              )}
              {panel === 'points' && (
                <Points
                  {...{ s, c, i, patch, seek }}
                  k={editing}
                  change={changePoint}
                  busy={working}
                  follow={() => run(true)}
                  t={track}
                />
              )}
              {panel === 'markers' && (
                <MarkerEditor
                  {...{ s, c, i, patch, seek, custom }}
                  setCustom={(v) => {
                    setCustom(v)
                    if (v) {
                      seek(v[0])
                      setLoop(true)
                    }
                  }}
                />
              )}
              {compare && (
                <Comparison
                  {...{ s, c, data, mirror, setMirror, phaseMode }}
                  setPhaseMode={(v) => {
                    stop()
                    setPhase('')
                    setPhaseMode(v)
                  }}
                  other={compare}
                  choose={() => open('compare')}
                  open={() => choose(compare.s)}
                />
              )}
            </div>
          </aside>
        </div>
        <div className="status">
          <div className="row">
            <span>
              <i />
              {Object.keys(s.points).length ? 'Local tracking' : 'Manual review'}
            </span>
            <span>
              {c.width} × {c.height} · {c.fps} fps
            </span>
            <span>{s.timing || 'Timing unverified'}</span>
            {c.recordedOn && <span>Recorded {recordingDay(c)}</span>}
            <span>
              Frame {i + 1} / {c.times.length}
            </span>
          </div>
          <button onClick={() => openPanel('speed')}>
            <Gauge />
            {data.speed.label}
            {mph(s) != null && ' · Radar ' + s.radar + ' ' + s.unit}
          </button>
        </div>
      </main>
      {dialog && (
        <Modal title={titles[dialog]} close={() => setDialog(null)} wide={dialog === 'print'}>
          {['library', 'history', 'compare', 'segments'].includes(dialog) && (
            <Library
              {...libraryProps}
              compare={dialog === 'compare'}
              history={dialog === 'history'}
              segment={dialog === 'segments'}
              {...(dialog === 'segments' ? { clips: [c], add } : {})}
            />
          )}
          {dialog === 'remove' && pending && (
            <>
              <p>
                Delete “{pending.name}” and all of its analysis and annotations? The recording stays in
                your library.
              </p>
              <button
                className="danger"
                onClick={async () => {
                  try {
                    await remove(pending)
                    setDialog(null)
                    openPanel('coach')
                  } catch (e) {
                    setMessage(String(e))
                  }
                }}
              >
                Delete session
              </button>
            </>
          )}
          {dialog === 'practice' && data.findings[0] && (
            <>
              <Practice f={data.findings[0]} {...{ s, patch }} />
              <button
                className="primary"
                onClick={() => {
                  void save()
                  setDialog(null)
                }}
              >
                <Save />
                Save test with session
              </button>
            </>
          )}
          {dialog === 'loading' && <LoaderCircle className="spin" />}
          {dialog === 'print' && <PrintLesson {...{ c, s, data, images, diagrams }} />}
          {dialog === 'help' && (
            <dl>
              {[
                'Space|Play or pause',
                '← / →|Step one frame',
                'Shift + ← / →|Step ten frames',
                'L|Toggle loop',
                'F|Focus / full frame',
                'M|Edit markers',
                'Esc|Close dialog or expanded view',
                '?|Shortcuts',
              ].map((row) => (
                <div key={row}>
                  <dt>{row.split('|')[0]}</dt>
                  <dd>{row.split('|')[1]}</dd>
                </div>
              ))}
            </dl>
          )}
        </Modal>
      )}
      {message && (
        <button className="toast" onClick={() => setMessage('')}>
          {message}
          <X />
        </button>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
