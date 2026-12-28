import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openLibrary, type SavedEntry } from '../src/main/library-db'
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

it('keeps order and settings across reopening', () => {
  const first = openLibrary(path)
  expect(first.saved).toEqual([])
  first.db!.save([entry('a'), entry('b')])
  first.db!.save([entry('b'), entry('a'), entry('c')])
  first.db!.close()

  const second = openLibrary(path)
  expect(second.saved).toEqual([entry('b'), entry('a'), entry('c')])
  expect(second.notice).toBeNull()
  second.db!.close()
})

it('keeps the previous save if a new one fails', () => {
  const { db } = openLibrary(path)
  db!.save([entry('a')])
  expect(() => db!.save([entry('b'), entry('b')])).toThrow()
  expect(db!.load()).toEqual([entry('a')])
  db!.close()
})

it('sets a damaged file aside and starts again', () => {
  writeFileSync(path, 'this is not a database, just text that is long enough to be read as a header')
  const { db, saved, notice } = openLibrary(path)
  expect(db).not.toBeNull()
  expect(saved).toEqual([])
  expect(notice).toMatch(/damaged/)
  db!.close()
  const aside = readdirSync(dir).find((name) => name.includes('.damaged-'))!
  expect(readFileSync(join(dir, aside), 'utf8')).toMatch(/^this is not a database/)
})

it('leaves a file from a newer version untouched and runs without saving', () => {
  const newer = new DatabaseSync(path)
  newer.exec('PRAGMA user_version = 99')
  newer.close()
  const { db, notice } = openLibrary(path)
  expect(db).toBeNull()
  expect(notice).toBeTruthy()
  expect(readdirSync(dir)).toEqual(['queue.db'])
})

it('uses default settings when saved ones are unreadable', () => {
  const { db } = openLibrary(path)
  db!.save([entry('a')])
  db!.close()
  const raw = new DatabaseSync(path)
  raw.exec("UPDATE queue SET settings = '{\"volume\":\"loud\"}'")
  raw.close()
  const again = openLibrary(path)
  expect(again.saved[0]!.settings).toEqual(defaultSettings)
  again.db!.close()
})

it('leaves apps queued by an older version where they are', () => {
  const { db } = openLibrary(path)
  db!.close()
  const raw = new DatabaseSync(path)
  raw.exec("INSERT INTO queue VALUES ('w', 0, 'window', 'App', '{}', '{}')")
  raw.close()
  const again = openLibrary(path)
  expect(again.saved).toEqual([])
  again.db!.save([entry('a')])
  expect(again.db!.load()).toEqual([entry('a')])
  again.db!.close()
  const after = new DatabaseSync(path)
  expect(after.prepare("SELECT id FROM queue WHERE kind = 'window'").all()).toHaveLength(1)
  after.close()
})
