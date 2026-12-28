import { renameSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { QueueEntry } from '../shared/types'
import { defaultSettings } from './state'
import { parseSettings } from './validate'

export interface SavedEntry extends QueueEntry {
  /** File path, web address, or a SavedWindow as JSON */
  source: string
}

export interface SavedQueue {
  entries: SavedEntry[]
  lastShownId: string | null
}

const VERSION = 1
const KINDS = ['image', 'video', 'pdf', 'slides', 'website', 'window']

/** Keeps the queue between launches. */
export class QueueDb {
  private constructor(private readonly db: DatabaseSync) {}

  /** Throws if the file is damaged, unreadable, or from a newer version of the app. */
  static open(path: string): QueueDb {
    const db = new DatabaseSync(path)
    try {
      const version = db.prepare('PRAGMA user_version').get()?.['user_version'] as number
      if (version > VERSION) throw new Error('The saved queue is from a newer version of WallControl.')
      if (version < 1) {
        db.exec(`
          BEGIN;
          CREATE TABLE queue (
            id TEXT PRIMARY KEY, position INTEGER NOT NULL, kind TEXT NOT NULL,
            title TEXT NOT NULL, source TEXT NOT NULL, settings TEXT NOT NULL
          ) STRICT;
          CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT) STRICT;
          PRAGMA user_version = 1;
          COMMIT;
        `)
      }
      return new QueueDb(db)
    } catch (error) {
      db.close()
      throw error
    }
  }

  load(): SavedQueue {
    const entries = this.db.prepare('SELECT * FROM queue ORDER BY position').all().flatMap(readRow)
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'lastShownId'").get()
    return { entries, lastShownId: typeof row?.['value'] === 'string' ? row['value'] : null }
  }

  save({ entries, lastShownId }: SavedQueue): void {
    this.db.exec('BEGIN')
    try {
      this.db.exec('DELETE FROM queue')
      const insert = this.db.prepare('INSERT INTO queue (id, position, kind, title, source, settings) VALUES (?, ?, ?, ?, ?, ?)')
      entries.forEach((e, i) => insert.run(e.id, i, e.kind, e.title, e.source, JSON.stringify(e.settings)))
      this.db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('lastShownId', ?)").run(lastShownId)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  close(): void {
    this.db.close()
  }
}

function readRow(row: Record<string, unknown>): SavedEntry[] {
  const { id, kind, title, source, settings } = row as Record<string, string>
  if (!id || !source || title === undefined || !KINDS.includes(kind!)) return []
  let saved = {}
  try {
    saved = parseSettings(JSON.parse(settings!))
  } catch {
    // Keep the item and fall back to default settings.
  }
  return [{ id, kind: kind as QueueEntry['kind'], title, source, settings: { ...defaultSettings, ...saved }, missing: false }]
}

/** SQLITE_CORRUPT and SQLITE_NOTADB */
const isDamaged = (error: unknown): boolean =>
  [11, 26].includes((error as { errcode?: number } | null)?.errcode ?? 0)

/** Opens the saved queue. A damaged file is set aside, never deleted. */
export function openSavedQueue(path: string): { db: QueueDb | null; saved: SavedQueue; notice: string | null } {
  const empty: SavedQueue = { entries: [], lastShownId: null }
  const attempt = (): { db: QueueDb; saved: SavedQueue } => {
    const db = QueueDb.open(path)
    try {
      return { db, saved: db.load() }
    } catch (error) {
      db.close()
      throw error
    }
  }
  try {
    return { ...attempt(), notice: null }
  } catch (error) {
    console.error('Could not open the saved queue', error)
    if (isDamaged(error)) {
      try {
        renameSync(path, `${path}.damaged-${Date.now()}`)
        return { ...attempt(), notice: 'The saved queue was damaged, so WallControl started a new one.' }
      } catch (retryError) {
        console.error('Could not start a new saved queue', retryError)
      }
    }
    return { db: null, saved: empty, notice: 'The saved queue could not be opened. Changes to the queue won’t be kept after you close WallControl.' }
  }
}
