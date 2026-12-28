import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openSavedQueue, type SavedEntry } from '../src/main/queue-db'
import { defaultSettings } from '../src/main/state'

let dir: string
let path: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wallcontrol-'))
  path = join(dir, 'queue.db')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const entry = (id: string): SavedEntry => ({
  id, kind: 'video', title: `Clip “${id}”`, source: `C:\\Shows\\${id}.mp4`, settings: { ...defaultSettings, loop: true }, missing: false
})

it('keeps order, settings and place across reopening', () => {
  const first = openSavedQueue(path)
  expect(first.saved).toEqual({ entries: [], lastShownId: null })
  first.db!.save({ entries: [entry('a'), entry('b')], lastShownId: 'a' })
  first.db!.save({ entries: [entry('b'), entry('a'), entry('c')], lastShownId: 'b' })
  first.db!.close()

  const second = openSavedQueue(path)
  expect(second.saved).toEqual({ entries: [entry('b'), entry('a'), entry('c')], lastShownId: 'b' })
  expect(second.notice).toBeNull()
  second.db!.close()
})

it('keeps the previous save if a new one fails', () => {
  const { db } = openSavedQueue(path)
  db!.save({ entries: [entry('a')], lastShownId: null })
  expect(() => db!.save({ entries: [entry('b'), entry('b')], lastShownId: null })).toThrow()
  expect(db!.load().entries).toEqual([entry('a')])
  db!.close()
})

it('sets a damaged file aside and starts again', () => {
  writeFileSync(path, 'this is not a database, just text that is long enough to be read as a header')
  const { db, saved, notice } = openSavedQueue(path)
  expect(db).not.toBeNull()
  expect(saved.entries).toEqual([])
  expect(notice).toMatch(/damaged/)
  db!.close()
  const aside = readdirSync(dir).find((name) => name.includes('.damaged-'))!
  expect(readFileSync(join(dir, aside), 'utf8')).toMatch(/^this is not a database/)
})

it('leaves a file from a newer version untouched and runs without saving', () => {
  const newer = new DatabaseSync(path)
  newer.exec('PRAGMA user_version = 99')
  newer.close()
  const { db, notice } = openSavedQueue(path)
  expect(db).toBeNull()
  expect(notice).toBeTruthy()
  expect(readdirSync(dir)).toEqual(['queue.db'])
})

it('uses default settings when saved ones are unreadable', () => {
  const { db } = openSavedQueue(path)
  db!.save({ entries: [entry('a')], lastShownId: null })
  db!.close()
  const raw = new DatabaseSync(path)
  raw.exec("UPDATE queue SET settings = '{\"volume\":\"loud\"}'")
  raw.close()
  const again = openSavedQueue(path)
  expect(again.saved.entries[0]!.settings).toEqual(defaultSettings)
  again.db!.close()
})
