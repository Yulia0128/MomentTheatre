import { clone, normalizeState, emptyState } from './model.js';
import { canonicalEqual, digest } from './storage-records.js';
import { packBundle } from './data-bundle.js';
import { LOCAL_SETTINGS } from './library-sync.js';

const privateField = /^(?:.*api[-_]?key|authorization|proxy[-_]?password|cookie|set-cookie|password|token|access[-_]?token|refresh[-_]?token|secret|headers|custom_headers)$/i;
const privateText = /https?:\/\/[^\s/]+:[^\s/]+@|[?&](?:api[-_]?key|token|access_token|auth|signature|x-amz-signature)=\S|\bbearer\s+[a-z0-9._~-]{8,}|(?:authorization|cookie)\s*:\s*\S|\bsk-[a-z0-9_-]{18,}/i;
const genericKey = /[?&]key=(?=\S)/i;

// Only the plain content field of an archived preset prompt can be reviewed.
// Array positions must be actual numeric indices. Never send text to the UI.
function promptPosition(path) {
  const [stories, story, snapshot, preset, prompts, index, content] = path;
  if (path.length !== 7 || stories !== 'stories' || snapshot !== 'snapshot' ||
      preset !== 'preset' || prompts !== 'prompts' || content !== 'content' ||
      !Number.isInteger(story) || !Number.isInteger(index)) return null;
  return { story: story + 1, index: index + 1 };
}
function checkPrivacy(value, secret, groups, path = []) {
  const blocked = (line = '') => {
    const pos = promptPosition(path);
    const location = pos ? '番外第 ' + pos.story + ' 项 · 预设提示词第 ' + pos.index + ' 项' + line :
      path[0] === 'stories' ? '番外第 ' + (path[1] + 1) + ' 项' : path[0] === 'settings' ? '设置' : '资料';
    throw Error(location + '疑似包含密钥、认证信息或带令牌的链接，已停止上传。');
  };
  if (typeof value === 'string') {
    // Scan the entire string for strong signals even after a generic query match.
    const index = secret ? value.indexOf(secret) : -1;
    const hard = index >= 0 ? index : value.search(privateText);
    if (hard >= 0) blocked('第 ' + value.slice(0, hard).split('\n').length + ' 行');
    if (!genericKey.test(value)) return;
    const pos = promptPosition(path);
    if (!pos || !groups) blocked();
    const hash = digest(value);
    if (!groups.has(hash)) {
      const lines = [];
      value.split('\n').forEach((line, i) => { if (genericKey.test(line)) lines.push(i + 1); });
      groups.set(hash, { stories: new Set(), positions: new Set(), lines });
    }
    groups.get(hash).stories.add(pos.story);
    groups.get(hash).positions.add(pos.index);
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => checkPrivacy(item, secret, groups, [...path, i]));
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (privateField.test(key) && item && (typeof item !== 'object' || Object.keys(item).length)) blocked();
      checkPrivacy(key, secret, null, path);
      checkPrivacy(item, secret, groups, [...path, key]);
    }
  }
}

// Keep pending sticker edits, unlike the old cloud sync. Device preferences
// are represented by defaults so the document is still a valid full backup.
export function tavernState(source, secret = '', migration = false, groups = null) {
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
  checkPrivacy(clean, secret, groups);
  return clean;
}

export function prepareTavernSave({ state, secret, known, layout }, session) {
  const groups = new Map();
  const data = tavernState(state, secret, false, groups);
  const packed = packBundle(data, 'tavern-test', layout, session);
  for (const hash of known) packed.blocks.delete(hash);
  return { ...packed, groups };
}
