import { renameSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { SavedItem } from '../shared/types'
import { defaultSettings } from './state'
import { parseSettings } from './validate'

export interface SavedEntry extends SavedItem {
  /** File path or web address */
  source: string
}

const VERSION = 1
const KINDS = ['image', 'video', 'pdf', 'slides', 'website']

/**
 * Keeps added files and websites between launches. The table is named after the queue it used
 * to hold. Queued apps from then are left in it, unused, so an older version still finds them.
 */
export class LibraryDb {
  private constructor(private readonly db: DatabaseSync) {}

  /** Throws if the file is damaged, unreadable, or from a newer version of the app. */
  static open(path: string): LibraryDb {
    const db = new DatabaseSync(path)
    try {
      const version = db.prepare('PRAGMA user_version').get()?.['user_version'] as number
      if (version > VERSION) throw new Error('The saved files and websites are from a newer version of WallControl.')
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
      return new LibraryDb(db)
    } catch (error) {
      db.close()
      throw error
    }
  }

  load(): SavedEntry[] {
    return this.db.prepare('SELECT * FROM queue ORDER BY position').all().flatMap(readRow)
  }

  save(entries: SavedEntry[]): void {
    this.db.exec('BEGIN')
    try {
      this.db.exec("DELETE FROM queue WHERE kind <> 'window'")
      const insert = this.db.prepare('INSERT INTO queue (id, position, kind, title, source, settings) VALUES (?, ?, ?, ?, ?, ?)')
      entries.forEach((e, i) => insert.run(e.id, i, e.kind, e.title, e.source, JSON.stringify(e.settings)))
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
  return [{ id, kind: kind as SavedItem['kind'], title, source, settings: { ...defaultSettings, ...saved }, missing: false }]
}

/** SQLITE_CORRUPT and SQLITE_NOTADB */
const isDamaged = (error: unknown): boolean =>
  [11, 26].includes((error as { errcode?: number } | null)?.errcode ?? 0)

/** Opens the saved items. A damaged file is set aside, never deleted. */
export function openLibrary(path: string): { db: LibraryDb | null; saved: SavedEntry[]; notice: string | null } {
  const attempt = (): { db: LibraryDb; saved: SavedEntry[] } => {
    const db = LibraryDb.open(path)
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
    console.error('Could not open the saved files and websites', error)
    if (isDamaged(error)) {
      try {
        renameSync(path, `${path}.damaged-${Date.now()}`)
        return { ...attempt(), notice: 'Your saved files and websites were damaged, so WallControl started a new list.' }
      } catch (retryError) {
        console.error('Could not start a new list', retryError)
      }
    }
    return { db: null, saved: [], notice: 'Your saved files and websites could not be opened. Changes won’t be kept after you close WallControl.' }
  }
}
