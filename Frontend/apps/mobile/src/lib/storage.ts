import type { KeyValueStore } from '@intyoza/shared/storage'

type SyncStore = {
  getItemSync(key: string): string | null
  setItemSync(key: string, value: string): void
  removeItemSync(key: string): void
  getAllKeysSync(): string[]
}

/**
 * A JSON file in the app's documents folder, used when the phone's app has no SQLite module (Expo Go
 * on some emulators). Everything is read once at start and the file is rewritten on each change.
 */
function fileStore(): SyncStore {
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system')
  const file = new File(Paths.document, 'intyoza-data.json')
  const items = new Map<string, string>(file.exists ? Object.entries(JSON.parse(file.textSync() || '{}') as Record<string, string>) : [])
  const save = () => {
    if (!file.exists) file.create()
    file.writeSync(JSON.stringify(Object.fromEntries(items)))
  }
  return {
    getItemSync: (key) => items.get(key) ?? null,
    setItemSync: (key, value) => {
      items.set(key, value)
      save()
    },
    removeItemSync: (key) => {
      items.delete(key)
      save()
    },
    getAllKeysSync: () => [...items.keys()],
  }
}

/** Last resort: kept in memory until the app closes. */
function memoryStore(): SyncStore {
  const items = new Map<string, string>()
  return {
    getItemSync: (key) => items.get(key) ?? null,
    setItemSync: (key, value) => void items.set(key, value),
    removeItemSync: (key) => void items.delete(key),
    getAllKeysSync: () => [...items.keys()],
  }
}

// expo-sqlite throws on import when its native module is missing, so the stores are loaded here,
// not at the top: SQLite first, then a file, then memory.
function deviceStore(): SyncStore {
  try {
    return (require('expo-sqlite/kv-store') as { default: SyncStore }).default
  } catch {
    try {
      return fileStore()
    } catch {
      console.warn('No storage available on this phone: data is kept in memory until the app closes.')
      return memoryStore()
    }
  }
}

const Storage = deviceStore()

// Device storage for the shared code, which reads and writes synchronously. expo-sqlite's
// key-value store has sync calls; a failed read or write is ignored so the app keeps working.
export const storage: KeyValueStore = {
  get<T>(key: string): T | null {
    try {
      const raw = Storage.getItemSync(key)
      return raw ? (JSON.parse(raw) as T) : null
    } catch {
      return null
    }
  },
  set(key: string, value: unknown) {
    try {
      Storage.setItemSync(key, JSON.stringify(value))
    } catch {
      /* ignore */
    }
  },
  remove(key: string) {
    try {
      Storage.removeItemSync(key)
    } catch {
      /* ignore */
    }
  },
}

/** Removes everything Intyoza keeps on this phone (chats, login, language, profile). */
export function clearAllData() {
  try {
    for (const key of Storage.getAllKeysSync()) if (key.startsWith('intyoza.')) Storage.removeItemSync(key)
  } catch {
    /* ignore */
  }
}
