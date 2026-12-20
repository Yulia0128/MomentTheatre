import { clone, normalizeState, emptyState } from './model.js';
import { canonicalEqual } from './storage-records.js';
import { packBundle } from './data-bundle.js';
import { LOCAL_SETTINGS } from './library-sync.js';

// Keep pending sticker edits, unlike the old cloud sync. Device preferences
// are represented by defaults so the document is still a valid full backup.
export function tavernState(source, { migration = false } = {}) {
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
    const raw = clone(source);
    for (const row of [...raw.stories, ...raw.scripts]) row.syncConflict ??= false;
    for (const key of LOCAL_SETTINGS) {
      if (key !== 'stickerDraft' && key !== 'stickerBatchDraft') raw.settings[key] = clean.settings[key];
    }
    raw.errors = [];
    if (!canonicalEqual(raw, clean)) throw Error('旧资料转换后有字段变化，已停止迁移。请保留原库和备份。');
  }
  return clean;
}

export function prepareTavernSave({ state, known, layout }, session) {
  const data = tavernState(state);
  const packed = packBundle(data, 'tavern-test', layout, session);
  for (const hash of known) packed.blocks.delete(hash);
  return packed;
}
