import { clone, normalizeState, emptyState } from './model.js';
import { canonicalEqual } from './storage-records.js';
import { packBundle } from './data-bundle.js';
import { LOCAL_SETTINGS } from './library-sync.js';

// Compare JSON trees without building two full canonical strings. Object key
// order and undefined object fields are immaterial, array order is significant.
export function equalLibrary(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!equalLibrary(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a).filter(k => a[k] !== undefined);
  if (keys.length !== Object.keys(b).filter(k => b[k] !== undefined).length) return false;
  return keys.every(k => Object.hasOwn(b, k) && equalLibrary(a[k], b[k]));
}

// Keep pending sticker edits, unlike the old cloud sync. Device preferences
// are represented by defaults so the document is still a valid full backup.
export function tavernState(source, { migration = false, lowMemory = false } = {}) {
  const clean = normalizeState(source);
  const defaults = emptyState().settings;
  for (const key of LOCAL_SETTINGS) {
    if (key === 'stickerDraft' || key === 'stickerBatchDraft') continue;
    if (Object.hasOwn(defaults, key)) clean.settings[key] = defaults[key];
    else delete clean.settings[key];
  }
  clean.errors = [];
  if (migration) {
    // Existing in-memory entities can lack the optional sync flag.
    const raw = lowMemory ? { ...source, settings: { ...source.settings } } : clone(source);
    if (lowMemory) {
      for (const key of ['stories', 'scripts']) {
        raw[key] = source[key].map(row => row.syncConflict == null ? { ...row, syncConflict: false } : row);
      }
    } else {
      for (const row of [...raw.stories, ...raw.scripts]) row.syncConflict ??= false;
    }
    for (const key of LOCAL_SETTINGS) {
      if (key !== 'stickerDraft' && key !== 'stickerBatchDraft') raw.settings[key] = clean.settings[key];
    }
    raw.errors = [];
    if (!(lowMemory ? equalLibrary : canonicalEqual)(raw, clean)) throw Error('旧资料转换后有字段变化，已停止迁移。请保留原库和备份。');
  }
  return clean;
}

export function prepareTavernSave({ state, known, layout }, session) {
  const data = tavernState(state);
  const packed = packBundle(data, 'tavern-test', layout, session);
  for (const hash of known) packed.blocks.delete(hash);
  return packed;
}
