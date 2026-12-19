import test from 'node:test'
import assert from 'node:assert/strict'
import {
  blank,
  buildTrack,
  aligned,
  frameAt,
  isRealtime,
  mph,
  speedStatus,
  relative,
} from '../src/model.ts'
import { angle, lesson, measure } from '../src/serve.ts'
const c = {
  id: 'test',
  width: 400,
  height: 500,
  times: [0, 0.02, 0.04, 0.08, 0.12, 0.16, 0.2],
  repeated: [],
  accurate: true,
}
const pose = {
  11: [90, 80, 1],
  12: [155, 70, 1],
  14: [155, 50, 1],
  16: [155, 30, 1],
  23: [120, 140, 1],
  25: [120, 200, 1],
  27: [120, 240, 1],
}
const s = {
  ...blank(c),
  movement: 'Serve',
  hand: 'Right',
  markers: { release: 0, trophy: 2, drop: 3, contact: 5 },
  points: Object.fromEntries(
    [150, 100, 50, 65, 91, 123].map((y, j) => [j, { ...pose, ball: [150, y, 1] }]),
  ),
}
test('untagged footage never generates serve results', () => {
  const fresh = blank(c)
  assert.equal(fresh.movement, 'Untagged')
  assert.equal(lesson(c, fresh, buildTrack(c, fresh)).findings.length, 0)
  assert.equal(lesson(c, { ...s, movement: 'Volley' }, buildTrack(c, s)).strength, undefined)
})
test('corrections override detections, missing joints create gaps', () => {
  const t = buildTrack(c, s)
  assert.equal(measure(s, t.frames[2]).values[0], 0)
  const edit = { ...s, edits: { 2: { 25: [150, 200, 1], 14: null }, 5: { ball: [160, 166, 1] } } }
  const u = buildTrack(c, edit)
  assert.ok(measure(s, u.frames[2]).values[0] > 0)
  assert.equal(measure(s, u.frames[2]).values[2], null)
  assert.equal(lesson(c, s, t).fall, 73)
  assert.equal(lesson(c, edit, u).fall, 116)
  assert.equal(lesson(c, { ...edit, markers: { ...edit.markers, contact: 4 } }, u).fall, 41)
  assert.equal(u.frames[2].racket, undefined)
  assert.equal(buildTrack(c, { ...s, points: { 0: { 11: [12, 15, 0.2] } } }).frames[0][11], undefined)
  assert.equal(angle([1, 2, 1], [1, 2, 1], [1, 8, 1]), null)
})
test('object interpolation uses video time and never fills hidden points', () => {
  const edits = { 1: { racket: [100, 100, 1] }, 4: { racket: [200, 200, 1] } }
  const t = buildTrack(c, { ...s, edits })
  assert.equal(t.origins[2].racket, 'Interpolated')
  assert.equal(t.frames[2].racket[0], 120)
  assert.equal(t.frames[5].racket, undefined)
  const hidden = buildTrack(c, { ...s, edits: { ...edits, 2: { racket: null } } })
  assert.equal(hidden.frames[2].racket, undefined)
  assert.equal(hidden.frames[3].racket, undefined)
})
test('time sync, corresponding phases, repeated frame suppression and radar separation', () => {
  const r = { ...s, markers: { contact: 4, trophy: 1 } }
  assert.equal(aligned(c, s, c, r, 5), 4)
  assert.equal(aligned(c, s, c, r, 4), 3)
  assert.equal(aligned(c, s, c, r, 5, 'trophy'), 1)
  assert.equal(aligned(c, s, c, { ...r, markers: {} }, 4), 4)
  assert.equal(frameAt(c.times, 0.079), 2)
  assert.equal(relative(c, s, 2), '−0.12 s video')
  assert.equal(isRealtime(c, s), false)
  assert.equal(isRealtime({ ...c, repeated: [1, 2, 3, 4] }, { ...s, timing: 'Real time' }), false)
  assert.equal(isRealtime(c, { ...s, timing: 'Real time' }), true)
  assert.equal(mph(s), null)
  assert.equal(mph({ ...s, radar: '160.9344', unit: 'km/h' }), 100)
  assert.equal(speedStatus, 'Speed unavailable')
})

test('a descending toss alone is no reason to lower it or coach the leg drive', () => {
  const result = lesson(c, s, buildTrack(c, s))
  assert.equal(result.fall, 73)
  assert.equal(result.belowHighest, null)
  assert.ok(!result.findings.some((f) => f.overlay === 'ball' || f.overlay === 'racket'))
  function key(y, head) {
    return { 23: [120, y, 1], 24: [150, y, 1], racket: [155, head, 1] }
  }
  const edits = { 2: key(140, 80), 3: key(125, 110), 4: key(120, 43), 5: key(110, 45) }
  const withHead = { ...s, edits }
  const review = lesson(c, withHead, buildTrack(c, withHead))
  assert.equal(review.raised, 15)
  assert.equal(review.belowHighest, 2)
  assert.equal(review.findings[0].overlay, 'racket')
  assert.equal(lesson({ ...c, repeated: [4] }, withHead, buildTrack(c, withHead)).belowHighest, null)
  edits[5].racket = [155, 41, 1]
  const atTop = lesson(c, withHead, buildTrack(c, withHead))
  assert.equal(atTop.belowHighest, 0)
  assert.match(atTop.strength.description, /highest marked point/)
  edits[3].racket = null
  assert.equal(
    lesson(c, withHead, buildTrack(c, withHead)).findings.some((f) => f.overlay === 'racket'),
    false,
  )
})
