import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtempSync, copyFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'

test('new video discovery, automatic single view and save/delete in an isolated library', async ({
  page: p,
  request,
}) => {
  const base = mkdtempSync(join(tmpdir(), 'tennis-test-'))
  const url = 'http://127.0.0.1:4174'
  const child = spawn('.venv/bin/python', ['-m', 'tests.library_server', base], {
    env: { ...process.env, TENNIS_PORT: '4174' },
    stdio: 'inherit',
  })
  try {
    await expect
      .poll(async () => {
        try {
          return (await request.get(url + '/api/library')).ok()
        } catch {
          return false
        }
      })
      .toBe(true)
    await p.goto(url)
    await expect(p.getByText('Your video library is empty')).toBeVisible()
    const file = join(base, 'videos', 'testA.mp4')
    copyFileSync(join(base, 'sample.mp4'), file)
    await p.getByText('Refresh', { exact: true }).click()
    await expect(p.locator('.filename')).toContainText('testA.mp4')
    await expect(p.getByText('Review this recording')).toBeVisible()
    await p.locator('.actions').getByText('Trim & details').click()
    await p.getByLabel('Recording date').fill('2025-06-12')
    await p.getByRole('button', { name: 'Save date' }).click()
    await expect(p.locator('.status')).toContainText('Recorded June 12, 2025')
    await p.getByRole('combobox', { name: 'Movement' }).selectOption('Forehand')
    await p.getByRole('textbox', { name: 'Notes' }).fill('Forehand review')
    await p.keyboard.press('Tab')
    await p.locator('.actions .outline').click()
    await expect(p.getByText('Session saved locally')).toBeVisible()
    await p.reload()
    await expect(p.getByText('Forehand review')).toBeVisible()
    await expect(p.locator('.status')).toContainText('Recorded June 12, 2025')
    copyFileSync(file, join(base, 'videos', 'testB.MOV'))
    await p.locator('.filename').click()
    await p.getByText('Refresh', { exact: true }).click()
    await expect(p.locator('.recording')).toHaveCount(2)
    await p.getByText('testB.MOV', { exact: true }).click()
    await expect(p.locator('.filename')).toContainText('testB.MOV')
    await expect(p.locator('.status')).not.toContainText('June 12')
    await expect(p.getByText('Forehand review')).toHaveCount(0)
    await p.getByText('History', { exact: true }).click()
    await p.getByTitle('Delete session').click()
    await p.getByRole('button', { name: 'Delete session' }).click()
    await expect(p.getByText('Delete session?')).toHaveCount(0)
    expect(readFileSync(file).equals(readFileSync(join(base, 'sample.mp4')))).toBe(true)
    await p.reload()
    await expect(p.getByText('Forehand review')).toHaveCount(0)
  } finally {
    if (child.exitCode === null) {
      const done = once(child, 'exit')
      child.kill('SIGINT')
      await done
    }
    rmSync(base, { recursive: true, force: true })
  }
})

test('measure a calibrated 120 fps flight in a disposable video, save and revalidate edits', async ({
  page: p,
  request,
}) => {
  const base = mkdtempSync(join(tmpdir(), 'tennis-flight-'))
  const url = 'http://127.0.0.1:4174'
  const child = spawn('.venv/bin/python', ['-m', 'tests.library_server', base, '--flight'], {
    env: { ...process.env, TENNIS_PORT: '4174' },
    stdio: 'inherit',
  })
  try {
    p.setDefaultTimeout(5000)
    await expect
      .poll(async () => {
        try {
          return (await request.get(url + '/api/library')).ok()
        } catch {
          return false
        }
      })
      .toBe(true)
    await p.goto(url)
    const button = (name) => p.getByRole('button', { name, exact: true })
    await expect(p.locator('.filename')).toContainText('synthetic-flight')
    await p.locator('.actions').getByText('Trim & details').click()
    for (const [name, value] of [
      ['Movement', 'Serve'],
      ['Camera', 'Side'],
      ['Recording plays in', 'Real time'],
    ]) {
      await p.getByRole('combobox', { name }).selectOption(value)
    }
    await button('Done').click()
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('m')
    await p
      .locator('.marker-row')
      .filter({ has: p.getByText('Contact', { exact: true }) })
      .getByText('Set', { exact: true })
      .click()
    await button('Done').click()
    await button('Speed').click()
    await expect(p.getByText('1 · Set the scale')).toBeVisible()
    const screen = p.locator('.screen canvas')
    const mark = async (x, y) => {
      await p.waitForFunction(() => {
        const v = document.querySelector('video')
        return v.readyState >= 2 && !v.seeking
      })
      const r = await screen.boundingBox()
      const scale = Math.min(r.width / 960, r.height / 540)
      await screen.click({
        position: { x: r.width / 2 + (x - 480) * scale, y: r.height / 2 + (y - 270) * scale },
      })
    }
    await mark(200, 380)
    await mark(600, 380)
    await p.getByLabel('Measured distance').fill('2')
    await p.getByLabel(/camera was fixed/).check()
    await button('Start after contact').click()
    for (let j = 2; j <= 8; j++) {
      await expect(screen).toHaveAttribute('data-frame', String(j))
      await mark(100 + 60 * j, 240)
      if (j < 8) await p.keyboard.press('ArrowRight')
    }
    await expect(p.locator('.status')).toContainText('Speed unavailable')
    await p.getByLabel(/verified every center/).check()
    await expect(p.locator('.status')).toContainText(/≈ 8[01] mph · Flight average/)
    await expect(p.locator('.speed')).toContainText('50.0 ms')
    await p.screenshot({ path: join(test.info().outputDir, 'flight.png') })
    await p.locator('.actions .outline').click()
    await expect(p.getByText('Session saved locally')).toBeVisible()
    await p.reload()
    await expect(p.locator('.status')).toContainText('Flight average')
    await button('Export lesson').click()
    await expect(p.locator('.printable')).toContainText('Flight average')
    await expect(p.locator('.printable')).toContainText('Film at 120 fps')
    await p.keyboard.press('Escape')
    await button('Speed').click()
    await p.getByLabel('Measured distance').fill('2.1')
    await expect(p.locator('.status')).toContainText('Speed unavailable')
    await expect(p.getByLabel(/verified every center/)).not.toBeChecked()
    await p.setViewportSize({ width: 390, height: 844 })
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  } finally {
    if (child.exitCode === null) {
      const done = once(child, 'exit')
      child.kill('SIGINT')
      await done
    }
    rmSync(base, { recursive: true, force: true })
  }
})
