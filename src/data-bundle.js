import { canonical, sha256 } from './sync-integrity.js';
import { packAvatars, unpackAvatars, avatarReferences, avatarHash } from './avatar-assets.js';

export const BUNDLE_LIMIT = 512 * 1024 * 1024;
export const PART_CHARS = 512 * 1024;
const hashPattern = /^[a-f0-9]{64}$/;
export const partName = hash => `momenttheatre-part-${hash}.json`;
const fail = () => { throw new Error('备份或同步分块缺失、过大或校验失败，原资料未覆盖。'); };
const bytes = text => new TextEncoder().encode(text).length;

// Still a v2 JSON document. Anchor cuts to story IDs, never array indices.
// The layout is an in-memory hint only, rebuilt even for test.7 documents.
function storyDocument(data, match = null) {
  const pieces = [], starts = new Map(), preferred = new Set();
  let matches = true;
  let size = 0, group = 0;
  const add = (key, text, separate) => {
    if (separate || size - group >= 65536) { preferred.add(size); group = size; }
    starts.set(key, size);
    if (match === null) pieces.push(text);
    else if (!match.startsWith(text, size)) matches = false;
    size += text.length;
  };
  const fields = Object.keys(data);
  for (const [i, field] of fields.entries()) {
    const prefix = (i ? ',' : '{') + JSON.stringify(field) + ':';
    if (field === 'stories') {
      add(field, prefix + '[', false);
      data.stories.forEach((story, n) => {
        const value = JSON.stringify(story) + (n + 1 === data.stories.length ? '' : ',');
        add('story/' + story.id, value, n === 0 || value.length >= 32768);
      });
      add('endStories', ']', true);
    } else add(field, prefix + JSON.stringify(data[field]), false);
  }
  if (match === null) pieces.push('}');
  else if (!matches || match.length !== size + 1 || !match.endsWith('}')) return null;
  const text = match ?? pieces.join('');
  const positions = [...starts];
  const limits = new Map(positions.map(([key], i) => [key, positions[i+1]?.[1] ?? text.length]));
  function layout(lengths) {
    let n = 0, offset = 0;
    return lengths.map(length => {
      while (positions[n + 1]?.[1] <= offset) n++;
      const [key, start] = positions[n];
      const entry = [key, offset - start, length];
      offset += length;
      return entry;
    });
  }
  // Keep the old cuts in unaffected regions, including legacy cuts inside
  // stories. Only regions that shifted need new story-aligned boundaries.
  function cuts(previous) {
    const anchors = new Map([[0, 0], [text.length, 0]]);
    for (const [key, within, length] of previous || []) {
      const pos = starts.get(key) + within;
      if (pos >= 0 && pos < limits.get(key) && !/[\uDC00-\uDFFF]/.test(text[pos])) anchors.set(pos, length);
    }
    const ends = [...anchors.keys()].sort((a, b) => a - b);
    const firstStory = starts.get('story/' + data.stories[0]?.id);
    let n = 0, lastCut = 0;
    for (const pos of preferred) {
      while (ends[n + 1] <= pos) n++;
      const length = ends[n + 1] - ends[n];
      if (length === anchors.get(ends[n])) continue;
      // When a legacy block straddles several stories, avoid turning one
      // small edit into dozens of uploads. Separate the mutable edges first.
      const overflow = ends[n + 1] - Math.max(lastCut, ends[n]) > PART_CHARS;
      if (!previous || pos === starts.get('endStories') || pos === firstStory || overflow) {
        anchors.set(pos, 0);
        lastCut = pos;
      }
    }
    return [...anchors.keys()].sort((a, b) => a - b).slice(1);
  }
  return { text, layout, cuts };
}

// Cache only exact document strings in the current computation session.
// A new map replaces the previous one each save. Never trust an ID, length
// or timestamp as evidence that a chunk has not changed.
const recentParts = new WeakMap();
export function packBundle(value, kind, previousLayout = null, session = null, lowMemory = false) {
  const { data, assets } = packAvatars(value), blocks = new Map(); let total = 0;
  const story = kind === 'tavern-test' ? storyDocument(data) : null;
  const cache = session && story?.text.length <= 8 * 1024 * 1024 ? new Map() : null;
  const previous = cache && recentParts.get(session);
  if (session) recentParts.delete(session);
  const split = (text, cuts = [text.length], memo = null) => {
    if (!lowMemory) total += bytes(text);
    if (total > BUNDLE_LIMIT) throw new Error('本次资料超过 512 MB，请先按分类分批导出并整理资料。');
    const parts = [];
    let at = 0;
    for (let start = 0; start < text.length;) {
      if (start === cuts[at]) at++;
      let end = Math.min(start + PART_CHARS, cuts[at]);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      const content = text.slice(start, end);
      // Avoid allocating an additional UTF-8 buffer the size of the whole library.
      if (lowMemory) {
        total += bytes(content);
        if (total > BUNDLE_LIMIT) throw new Error('本次资料超过 512 MB，请先按分类分批导出并整理资料。');
      }
      const hash = (memo && previous?.get(content)) || sha256(content);
      memo?.set(content, hash);
      parts.push(hash); blocks.set(hash, { format: 'momenttheatre-part', version: 1, content }); start = end;
    }
    return parts;
  };
  const images = Object.fromEntries([...assets].map(([hash, url]) => [hash, split(url)]));
  const budget = 10000 - Object.values(images).reduce((count, parts) => count + parts.length, 0);
  const cuts = story?.cuts(previousLayout);
  // Near the format's part limit, keep the original dense representation.
  const dense = story && cuts.length + Math.ceil(story.text.length / (PART_CHARS - 1)) > budget;
  const document = story ? split(story.text, dense ? undefined : cuts, cache) : split(JSON.stringify(data));
  const layout = story?.layout(document.map(hash => blocks.get(hash).content.length));
  const manifest = { format: 'momenttheatre-bundle', version: 2, kind, document, images, bytes: total };
  manifest.checksum = sha256(canonical(manifest));
  validateBundle(manifest, kind);
  if (cache) recentParts.set(session, cache);
  return { manifest, blocks, layout };
}
export function validateBundle(manifest, kind) {
  if (!manifest || typeof manifest !== 'object') fail();
  const { checksum, ...body } = manifest;
  if (manifest.format !== 'momenttheatre-bundle' || manifest.version !== 2 || manifest.kind !== kind || sha256(canonical(body)) !== checksum ||
      !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 1 || manifest.bytes > BUNDLE_LIMIT ||
      !manifest.images || typeof manifest.images !== 'object' || Array.isArray(manifest.images) || Object.keys(manifest.images).length > 10000) fail();
  const lists = [manifest.document, ...Object.entries(manifest.images).map(([hash, list]) => { if (!hashPattern.test(hash)) fail(); return list; })];
  let count = 0;
  for (const list of lists) {
    if (!Array.isArray(list) || !list.length || !list.every(hash => typeof hash === 'string' && hashPattern.test(hash))) fail();
    count += list.length; if (count > 10000) fail();
  }
  return [...new Set(lists.flat())];
}
export function validatePart(part, hash) {
  if (part?.format !== 'momenttheatre-part' || part.version !== 1 || typeof part.content !== 'string' || part.content.length > PART_CHARS || sha256(part.content) !== hash) fail();
  return part.content;
}
export async function unpackBundle(manifest, kind, readPart, onLayout, lowMemory = false) {
  const hashes = validateBundle(manifest, kind), blocks = new Map(); let actual = 0;
  const lengths = lowMemory ? new Map() : null;
  let loaded = 0;
  const batch = kind === 'tavern-test' && !lowMemory ? 4 : 1;
  for (let i = 0; i < hashes.length; i += batch) {
    await Promise.all(hashes.slice(i, i + batch).map(async hash => {
      const part = validatePart(await readPart(hash), hash);
      const length = bytes(part);
      lengths?.set(hash, length);
      loaded += length; if (loaded > manifest.bytes) fail(); blocks.set(hash, part);
    }));
  }
  const join = list => {
    const parts = list.map(hash => {
      const part = blocks.get(hash); actual += lengths?.get(hash) ?? bytes(part);
      if (actual > manifest.bytes || actual > BUNDLE_LIMIT) fail(); return part;
    });
    return parts.join('');
  };
  let data;
  let document = join(manifest.document);
  const sizes = onLayout && kind === 'tavern-test' ? manifest.document.map(hash => blocks.get(hash).length) : null;
  if (lowMemory) {
    // Some content hashes can occur in both lists. Keep all image blocks until hydration.
    const imageParts = new Set(Object.values(manifest.images).flat());
    for (const hash of manifest.document) if (!imageParts.has(hash)) blocks.delete(hash);
  }
  try { data = JSON.parse(document); } catch { fail(); }
  if (sizes) {
    const story = storyDocument(data, lowMemory ? document : null);
    onLayout(document === story?.text ? story.layout(sizes) : null);
  }
  document = null;
  const refs = avatarReferences(data), assets = new Map();
  if (refs.size !== Object.keys(manifest.images).length) fail();
  for (const [hash, list] of Object.entries(manifest.images)) {
    const url = join(list); if (!refs.has(hash) || avatarHash(url) !== hash) fail(); assets.set(hash, url);
  }
  if (actual !== manifest.bytes) fail();
  return unpackAvatars(data, assets);
}
