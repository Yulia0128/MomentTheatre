import { canonicalEqual, digest } from './storage-records.js';
import { normalizeState } from './model.js';
import { DRAFT_LIMIT } from './draft-retention.js';

const copyId = (kind, row) => (kind === 'themes' ? 'custom-' : '') + 'merge-' + digest([kind, row]);
const isDraft = row => !row.saved && row.chapters.length > 0;
const archiveName = '迁入待整理';

// Both inputs have already passed the full library checks. Keep the server's
// order and references intact. Resolve dependencies before comparing children.
export function mergeTavernLibraries(remote, local) {
  const data = { ...remote, settings: { ...remote.settings } };
  const report = { rows: [], archived: 0, left: [], imported: [], converted: false };
  function counter(label) {
    const stats = { label, added: 0, same: 0, copies: 0, details: [] };
    report.rows.push(stats);
    return stats;
  }
  const ambiguous = () => Error('标识重复或迁入副本已修改，无法安全区分。请保留两端备份并核对。');
  let archive = remote.categories.find(c => c.name === archiveName);
  let drafts = remote.stories.filter(isDraft).length;
  if (drafts > DRAFT_LIMIT) throw Error('酒馆未收藏番外已超过上限，请先整理。');
  function matches(kind, actual, row) {
    if (canonicalEqual(actual, row)) return true;
    return kind === 'stories' && isDraft(row) && archive && actual.saved &&
      canonicalEqual(actual, archived(row));
  }
  function archived(row) {
    return { ...row, saved: true, categoryIds: [...new Set([...row.categoryIds, archive.id])] };
  }
  function mergeRows(kind, label, transform = row => row, incoming = local[kind]) {
    const stats = counter(label), out = data[kind] = [...remote[kind]];
    const ids = new Map(out.map(row => [row.id, row])), mapped = new Map();
    if (ids.size !== out.length) throw ambiguous();
    for (const item of incoming) {
      if (mapped.has(item.id)) throw ambiguous();
      let row = transform(item);
      const original = ids.get(row.id);
      const byName = kind === 'categories' && original?.name !== row.name && out.find(c => c.name === row.name);
      if (byName || (original && matches(kind, original, row))) {
        mapped.set(item.id, byName ? byName.id : row.id);
        stats.same++;
        continue;
      }
      if (original) {
        row = { ...row, id: copyId(kind, row) };
        if (kind === 'themes') row.name = row.name.slice(0, 50) + ' · 迁入副本';
        if (kind === 'stories' || kind === 'scripts') row.syncConflict = true;
        if ('title' in row && row.title.length <= 112) row.title += ' · 迁入副本';
        const copy = ids.get(row.id);
        if (copy) {
          if (!matches(kind, copy, row)) throw ambiguous();
          mapped.set(item.id, row.id);
          stats.same++;
          continue;
        }
      }
      if (kind === 'stories' && isDraft(row) && ++drafts > DRAFT_LIMIT) {
        if (!archive) {
          archive = { id: copyId('categories', archiveName), name: archiveName };
          if (data.categories.some(c => c.id === archive.id)) throw ambiguous();
          data.categories.push(archive);
          categoryStats.added++;
        }
        row = archived(row);
        report.archived++;
      }
      out.push(row);
      ids.set(row.id, row);
      mapped.set(item.id, row.id);
      stats[original ? 'copies' : 'added']++;
      if (stats.details.length < 100) stats.details.push((original ? '副本 · ' : '新增 · ') + (row.title || row.name || '未命名'));
    }
    return mapped;
  }

  const categories = mergeRows('categories', '分类');
  const categoryStats = report.rows.at(-1);
  archive = data.categories.find(c => c.name === archiveName);
  const themes = mergeRows('themes', '主题');
  const themeId = key => themes.get(key) ?? key;
  const stories = mergeRows('stories', '番外', row => ({
    ...row, categoryIds: [...new Set(row.categoryIds.map(key => categories.get(key)))],
    themeId: themeId(row.themeId),
    chapters: row.chapters.map(c => ({ ...c, themeId: themeId(c.themeId) })),
  }));
  const scripts = mergeRows('scripts', '剧本');
  const pending = [...local.scriptDrafts];
  if (local.draft.prompt && !canonicalEqual(remote.draft, local.draft)) {
    if (!remote.draft.prompt) {
      data.draft = local.draft;
      report.imported.push('番外设定');
    }
    else {
      pending.push({ id: copyId('prompt', local.draft), title: '迁入的番外设定', content: local.draft.prompt,
        mode: local.draft.mode, scriptId: '', tagsText: '' });
      report.converted = true;
    }
  }
  const occupied = new Map(remote.scriptDrafts.filter(d => d.scriptId).map(d => [d.scriptId, d]));
  mergeRows('scriptDrafts', '剧本草稿', row => {
    const scriptId = scripts.get(row.scriptId) || '';
    const linked = { ...row, scriptId };
    const existing = occupied.get(scriptId);
    if (existing && !canonicalEqual(existing, linked) && existing.id !== copyId('scriptDrafts', linked)) {
      return { ...row, scriptId: '' };
    }
    if (scriptId) occupied.set(scriptId, linked);
    return linked;
  }, pending);

  for (const [key, label] of [['storyTagCatalog', '番外标签'], ['scriptTagCatalog', '剧本标签']]) {
    const stats = counter(label), tags = new Set(remote.settings[key] || []);
    for (const tag of local.settings[key] || []) {
      if (tags.has(tag)) stats.same++;
      else { tags.add(tag); stats.added++; }
    }
    if (stats.added) data.settings[key] = [...tags];
  }
  const stickers = data.settings.stickers = [...remote.settings.stickers];
  const stats = counter('表情');
  const indices = local.settings.stickers.map(item => {
    let row = item;
    const same = stickers.findIndex(s => s.name === item.name && s.url === item.url && s.description === item.description);
    if (same >= 0) { stats.same++; return same; }
    const conflict = stickers.some(s => s.name.trim() === item.name.trim());
    if (conflict) {
      row = { ...item, name: item.name.slice(0, 100) + ' · 副本 ' + digest(item).slice(0, 10) };
      const copy = stickers.findIndex(s => s.name.trim() === row.name.trim());
      if (copy >= 0) {
        if (!canonicalEqual(stickers[copy], row)) throw ambiguous();
        stats.same++;
        return copy;
      }
    }
    stats[conflict ? 'copies' : 'added']++;
    return stickers.push(row) - 1;
  });
  if (stickers.length > 500) throw Error('合并后表情超过 500 个，请先整理。两端资料均未覆盖。');
  function single(target, key, value, label) {
    if (!value || canonicalEqual(target[key] ?? null, value)) return;
    if (target[key]) report.left.push(label);
    else {
      target[key] = value;
      report.imported.push(label);
    }
  }
  const edit = local.editorDraft, sticker = local.settings.stickerDraft;
  if (edit && !stories.has(edit.storyId)) report.left.push('未关联番外的编辑草稿');
  else if (edit) single(data, 'editorDraft', { ...edit, storyId: stories.get(edit.storyId) }, '番外编辑草稿');
  if (sticker) single(data.settings, 'stickerDraft', { ...sticker, index: sticker.index === null ? null : indices[sticker.index] }, '表情编辑草稿');
  single(data.settings, 'stickerBatchDraft', local.settings.stickerBatchDraft, '批量表情草稿');
  if (!canonicalEqual(normalizeState(data), data)) throw Error('合并会截断或改变资料，已停止。请保留两端备份。');
  report.unchanged = canonicalEqual(remote, data);
  return { data, report };
}
