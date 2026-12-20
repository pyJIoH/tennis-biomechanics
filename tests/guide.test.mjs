import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, buildTrack } from '../src/model.ts'
import { poseGuide, nearStage } from '../src/guide.ts'
import { measure } from '../src/serve.ts'
const c = { id: 'one', width: 800, height: 800, times: [0, 0.01, 0.04, 0.1, 0.2, 0.3] }
const row = {
  11: [310, 200, 1],
  12: [395, 211, 1],
  13: [338, 139, 1],
  14: [438, 149, 1],
  15: [360, 82, 1],
  16: [456, 84, 1],
  23: [325, 340, 1],
  24: [379, 340, 1],
  25: [367, 430, 1],
  26: [418, 435, 1],
  27: [321, 510, 1],
  28: [380, 515, 1],
}
const s = {
  ...blank(c),
  movement: 'Serve',
  view: 'Rear',
  hand: 'Right',
  markers: { trophy: 1, drop: 3, contact: 5 },
  points: { 1: row, 3: row, 5: row },
}
const t = buildTrack(c, s)
const length = (r, a, b) => Math.hypot(r[a][0] - r[b][0], r[a][1] - r[b][1])
test('rehearsal lifts the hips around a fixed ankle without stretching bones or mutating observations', () => {
  const original = structuredClone(t)
  const g = poseGuide(s, t, 'trophy', 'rise', 80)
  assert.equal(g.issue, '')
  assert.deepEqual(g.target[27], row[27])
  assert.ok(g.target[23][1] < row[23][1])
  assert.ok(measure(s, g.target).values[0] < measure(s, row).values[0])
  for (const [a, b] of [
    [23, 25],
    [25, 27],
    [24, 26],
    [26, 28],
    [11, 23],
  ])
    assert.ok(Math.abs(length(g.target, a, b) - length(row, a, b)) < 1e-6)
  assert.deepEqual(t, original)
  assert.equal(nearStage(s, 2, c.times), 'trophy')
  assert.equal(poseGuide({ ...s, hand: 'Left' }, t, 'trophy', 'rise', 80).focus, 26)
})
test('arm previews retain projected bend, leave missing joints blank and refuse untagged or hidden contact', () => {
  const g = poseGuide(s, t, 'contact', 'hit', 80)
  assert.equal(measure(s, g.target).values[2], measure(s, row).values[2])
  assert.deepEqual(poseGuide(s, t, 'contact', 'hit', 0).target[16], row[16])
  for (const changed of [
    { movement: 'Volley' },
    { view: '' },
    { hand: '' },
    { flags: ['Contact hidden'] },
    { markers: {} },
  ]) {
    assert.ok(poseGuide({ ...s, ...changed }, t, 'contact', 'hit', 70).issue)
  }
  const missing = buildTrack(c, { ...s, edits: { 1: { 13: null, 25: null } } })
  assert.ok(poseGuide(s, missing, 'trophy', 'rise', 80).issue)
  const toss = poseGuide(s, missing, 'trophy', 'toss', 80)
  assert.deepEqual(toss.ids, [11, 15])
  assert.equal(toss.target[13], undefined)
})
test('a genuine comparison is matched by phase, size and selected anchor, with hand and view guards', () => {
  const r = {
    ...s,
    id: 'two',
    markers: { trophy: 4 },
    points: {
      4: Object.fromEntries(Object.entries(row).map(([k, [x, y]]) => [k, [x / 2 + 100, y / 2 + 30, 1]])),
    },
  }
  const ref = { s: r, t: buildTrack(c, r) }
  assert.deepEqual(poseGuide(s, t, 'trophy', 'rise', 80, ref).target[25], row[25])
  for (const change of [{ hand: 'Left' }, { view: 'Side' }, { markers: {} }]) {
    assert.ok(poseGuide(s, t, 'trophy', 'rise', 80, { ...ref, s: { ...r, ...change } }).issue)
  }
})

test('rear knee follows the hitting side without borrowing a hidden front joint or changing the toss arm', () => {
  const rear = { ...s, leg: 'Rear', edits: { 1: { 25: null }, 3: { 26: [382, 426, 1] } } }
  const track = buildTrack(c, rear)
  const g = poseGuide(rear, track, 'trophy', 'rear', 100)
  assert.deepEqual(g.ids, [28, 26, 24])
  assert.equal(g.focus, 26)
  assert.equal(g.issue, '')
  assert.equal(g.bend.you, measure(rear, track.frames[1]).values[0])
  assert.equal(g.bend.blue, measure(rear, track.frames[3]).values[0])
  assert.ok(g.bend.change < 0)
  assert.equal(g.bend.matchedDrop, true)
  assert.equal(g.target[25], undefined)
  assert.deepEqual(g.measured[28], g.target[28])
  assert.equal(measure(s, track.frames[1]).values[0], null)
  assert.deepEqual(
    measure(s, track.frames[1]).values.slice(1),
    measure(rear, track.frames[1]).values.slice(1),
  )
  for (const [a, b] of [
    [24, 26],
    [26, 28],
  ])
    assert.ok(Math.abs(length(g.measured, a, b) - length(g.target, a, b)) < 1e-6)
  assert.ok(poseGuide(rear, track, 'trophy', 'rise', 80).issue)
  assert.equal(poseGuide(rear, track, 'trophy', 'rear', 0).bend.change, 0)
  assert.equal(poseGuide({ ...s, hand: 'Left' }, t, 'trophy', 'rear', 80).focus, 25)
  const lost = buildTrack(c, { ...rear, edits: { 3: { 26: null } } })
  assert.equal(poseGuide(rear, lost, 'trophy', 'rear', 100).bend.matchedDrop, false)
})
