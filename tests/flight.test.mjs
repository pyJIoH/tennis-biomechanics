import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, buildTrack, mph } from '../src/model.ts'
import { ballSpeed } from '../src/flight.ts'

const c = {
  id: 'test',
  width: 960,
  height: 540,
  fps: 120,
  times: Array.from({ length: 14 }, (_, i) => i / 120),
  repeated: [],
  accurate: true,
  vfr: false,
}
const samples = [2, 3, 4, 5, 6, 7, 8]
function fixture() {
  return {
    ...blank(c),
    timing: 'Real time',
    movement: 'Serve',
    view: 'Side',
    markers: { contact: 1 },
    flight: { a: [100, 400, 1], b: [500, 400, 1], metres: '2', plane: true, samples },
    edits: Object.fromEntries(samples.map((i) => [i, { ball: [100 + 60 * i, 125, 1] }])),
  }
}
const get = (clip, s) => ballSpeed(clip, s, buildTrack(clip, s))
function checked(clip, s) {
  const pending = get(clip, s)
  assert.ok(!pending.estimate)
  assert.ok(pending.review, pending.reason)
  s.flight.checked = pending.review
  return get(clip, s)
}
test('known 120 fps flight yields 36 m/s with conditional bounds and separate radar', () => {
  const s = fixture()
  s.radar = '90'
  const result = checked(c, s)
  assert.equal(result.label, '≈ 81 mph · Flight average')
  assert.ok(Math.abs(result.estimate.mps - 36) < 1e-6)
  assert.ok(result.estimate.low < 36 && result.estimate.high > 36)
  assert.equal(mph(s), 90)
  s.unit = 'km/h'
  assert.match(get(c, s).label, /130 km\/h/)
  s.edits[4].ball[0]++
  assert.equal(get(c, s).estimate, undefined)
  checked(c, s)
  s.flight.metres = '2.1'
  assert.equal(get(c, s).estimate, undefined)
})
test('VFR uses source time. Only uniform slow motion with verified capture rate is supported', () => {
  const s = fixture()
  const vfr = { ...c, times: c.times.map((v, i) => (i < 4 ? v : v + 1 / 120)), vfr: true }
  for (const i of samples.filter((i) => i >= 4)) s.edits[i].ball[0] += 60
  assert.ok(Math.abs(checked(vfr, s).estimate.mps - 36) < 1e-6)
  const slow = { ...c, times: c.times.map((v) => v * 4), fps: 30 }
  const r = { ...fixture(), timing: 'Slow motion' }
  assert.equal(get(slow, r).review, undefined)
  r.flight.captureFps = '120'
  assert.ok(Math.abs(checked(slow, r).estimate.mps - 36) < 1e-6)
  assert.equal(get({ ...slow, vfr: true }, r).estimate, undefined)
  assert.equal(get({ ...slow, repeated: [4] }, r).estimate, undefined)
})
test('no video speed from a rear view, failed track, absent scale, unverified clock or repeated frames', () => {
  const s = fixture()
  checked(c, s)
  for (const change of [
    { view: 'Rear' },
    { movement: 'Forehand' },
    { flags: ['Contact hidden'] },
    { timing: '' },
    { timing: 'Variable speed' },
    { contactEnd: 2 },
    { markers: {} },
    { end: 5 },
    { flight: { ...s.flight, plane: false } },
    { flight: { ...s.flight, samples: [3, 4, 4, 5] } },
    { flight: { ...s.flight, metres: '' } },
    { flight: { ...s.flight, b: [116, 400, 1] } },
    { edits: { ...s.edits, 4: { ball: null } } },
    { edits: { ...s.edits, 4: {} } },
    { edits: { ...s.edits, 4: { ball: [100, 400, 1] } } },
  ])
    assert.equal(get(c, { ...s, ...change }).review, undefined)
  assert.equal(get({ ...c, repeated: [5] }, s).review, undefined)
  assert.equal(get({ ...c, accurate: false }, s).review, undefined)
})
