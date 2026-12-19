import { id, clone, normalizeState, emptyState } from './model.js';
import { canonicalEqual, digest, seal, unseal } from './storage-records.js';
import { packBundle, unpackBundle, validateBundle, validatePart } from './data-bundle.js';
import { mergeTavernLibraries } from './tavern-merge.js';
import { LOCAL_SETTINGS } from './library-sync.js';

// This trial owns only this namespace. Never pass a filename from a manifest to fetch.
const prefix = 'momenttheatre-store-test1-';
export const HEAD = prefix + 'head.json';
const hashPattern = /^[0-9a-f]{64}$/;
function file(kind, hash) {
  if (typeof hash !== 'string' || !hashPattern.test(hash)) throw Error('酒馆资料引用无效。');
  return prefix + kind + '-' + hash + '.json';
}
const conflict = () => Error('酒馆资料或编辑设备已变化。请下载本页备份后重新打开，勿同时编辑。');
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

export class TavernStore {
  constructor(remote, { account, key, confirmPrompts, progress = () => {} }) {
    this.remote = remote;
    this.account = account;
    this.key = key;
    this.progress = progress;
    this.confirmPrompts = confirmPrompts;
    this.confirmedPrompts = new Set();
    this.tavern = true;
    this.writer = id();
    this.health = { kind: 'reader', writable: false };
    this.queue = Promise.resolve();
    this.head = null;
    this.sequence = 0;
    this.persistedSequence = 0;
  }
  async guard() {
    if (this.closed) throw Error('酒馆资料库已关闭。');
    await this.account();
  }
  async read(name, optional = false) {
    const response = await this.remote.request('/user/files/' + name);
    if (optional && response.status === 404) {
      const path = 'user/files/' + name;
      const verify = await this.remote.request('/api/files/verify', { urls: [path] });
      if (verify.ok && (await this.remote.readJSON(verify, 10000))?.[path] === false) return null;
    }
    if (!response.ok || response.redirected) throw Error('无法读取酒馆资料，请检查登录状态和文件权限。');
    const data = await this.remote.readJSON(response, 4000000);
    if (!data || typeof data !== 'object') throw Error('酒馆文件格式异常。');
    return data;
  }
  async index() {
    await this.guard();
    const record = await this.read(HEAD, true);
    if (record === null) return null;
    const head = unseal(record);
    if (head.version !== 1 || typeof head.writer !== 'string' || !Number.isSafeInteger(head.revision) || head.revision < 1) throw Error('酒馆入口无效。');
    file('version', head.current);
    if (head.previous !== null) file('version', head.previous);
    return head;
  }
  async revision(hash) {
    const record = await this.read(file('version', hash));
    if (digest(record) !== hash) throw Error('酒馆版本清单校验失败。');
    const data = await unpackBundle(record.bundle, 'tavern-test', h => this.read(file('part', h)));
    const groups = new Map();
    if (!canonicalEqual(data, tavernState(data, '', false, groups))) throw Error('酒馆资料字段校验失败。');
    return { record, data, prompts: new Set(groups.keys()) };
  }
  async open() {
    const head = await this.index();
    if (!head) throw Error('未找到已使用的酒馆资料库，请核对账号和服务器后重试。');
    const { record, data, prompts } = await this.revision(head.current);
    if (record.parent !== head.previous || record.revision !== head.revision || !canonicalEqual(await this.index(), head)) throw conflict();
    this.head = head;
    this.bundle = record.bundle;
    this.confirmedPrompts = prompts;
    return data;
  }
  async load() {
    await this.assertCurrent();
    return (await this.revision(this.head.current)).data;
  }
  async assertCurrent() {
    if (!canonicalEqual(await this.index(), this.head)) throw conflict();
  }
  async publish(next, beforeWrite = async () => {}) {
    await this.assertCurrent();
    await beforeWrite();
    await this.assertCurrent();
    await this.guard();
    try { await this.remote.write(HEAD, seal(next)); }
    catch (error) {
      // A lost HTTP response can still mean the atomic replacement succeeded.
      if (!canonicalEqual(await this.index(), next)) throw error;
    }
    if (!canonicalEqual(await this.index(), next)) throw conflict();
    this.head = next;
  }
  enableEditing() {
    if (!this.head || this.closed || this.health.kind !== 'reader') throw conflict();
    // Opening another tab must not claim the writer slot. commit() checks the
    // exact head before saving and publishes the new writer with the edit.
    this.health = { kind: 'healthy', writable: true };
  }
  async takeOver() {
    if (!this.head || this.health.kind !== 'reader') throw conflict();
    await this.publish({ ...this.head, writer: this.writer });
    this.health = { kind: 'healthy', writable: true };
  }
  async prepare(source, migration = false) {
    const groups = new Map(), secret = this.key();
    const clean = tavernState(source, secret, migration, groups);
    const pending = [];
    for (const [hash, group] of groups) {
      if (!this.confirmedPrompts.has(hash)) pending.push({
        stories: [...group.stories], positions: [...group.positions], lines: group.lines,
      });
    }
    if (pending.length) {
      if (await this.confirmPrompts?.(pending) !== true) {
        throw Object.assign(Error('未同意上传预设参数，本次资料未上传。'), { code: 'PROMPT_NOT_CONFIRMED' });
      }
      if (secret !== this.key()) throw Error('本机密钥已变化，请重新检查。');
    }
    return clean;
  }
  async migrate(source, checkSource, beforeUpload, confirmMerge, expectedHead) {
    const existing = await this.index();
    if (expectedHead !== undefined && !canonicalEqual(existing, expectedHead)) throw conflict();
    if (this.head || (existing && !confirmMerge)) throw Error('已有酒馆测试库，已阻止重复迁移。请打开现有副本核对。');
    let candidate = source;
    if (existing) {
      const remote = await this.open();
      if (!canonicalEqual(existing, this.head)) throw conflict();
      const local = tavernState(source, this.key(), true, new Map());
      const { data, report } = mergeTavernLibraries(remote, local);
      if (await confirmMerge(report, remote, data, existing.revision) !== true) {
        throw Object.assign(Error('已取消合并。'), { code: 'MERGE_CANCELLED' });
      }
      await checkSource?.();
      await this.assertCurrent();
      if (report.unchanged) return { data: remote, unchanged: true };
      candidate = data;
    }
    const clean = await this.prepare(candidate, true);
    await checkSource?.();
    await this.assertCurrent();
    await beforeUpload?.();
    await checkSource?.();
    await this.commit(clean, checkSource);
    const published = this.head, data = await this.open();
    if (!canonicalEqual(published, this.head) || !canonicalEqual(data, clean)) throw conflict();
    return { data, merged: !!existing };
  }
  async commit(data, checkSource) {
    await this.assertCurrent();
    const { manifest, blocks } = packBundle(data, 'tavern-test');
    if (this.bundle?.checksum === manifest.checksum) return;
    const previous = this.head?.current ?? null;
    const revision = (this.head?.revision || 0) + 1;
    const record = { revision, parent: previous, operation: id(), bundle: manifest };
    const hash = digest(record);
    const known = new Set(this.bundle ? validateBundle(this.bundle, 'tavern-test') : []);
    // The immutable manifest doubles as the candidate list. No deletion in trial.
    await this.guard();
    await this.remote.write(file('version', hash), record);
    let done = 0;
    for (const [partHash, part] of blocks) {
      this.progress('正在核对分块 ' + (++done) + ' / ' + blocks.size);
      if (known.has(partHash)) continue;
      const name = file('part', partHash);
      if (!await this.read(name, true)) {
        await this.guard();
        await this.remote.write(name, part);
      }
      validatePart(await this.read(name), partHash);
    }
    this.progress('正在回读并校验全部资料…');
    const verified = await this.revision(hash);
    if (!canonicalEqual(verified.data, data)) throw Error('酒馆回读结果不同，未发布。');
    await this.publish({ version: 1, revision, previous, current: hash, writer: this.writer }, checkSource);
    this.bundle = manifest;
    this.confirmedPrompts = verified.prompts;
  }
  checkpoint() { this.sequence++; }
  save(state) {
    if (!this.health.writable) return Promise.reject(conflict());
    const snapshot = clone(state), sequence = this.sequence;
    const result = this.queue.then(async () => {
      if (!this.head) throw conflict();
      await this.commit(await this.prepare(snapshot));
      this.persistedSequence = sequence;
    });
    this.pending = (this.pending || 0) + 1;
    this.onStatus?.();
    const observed = result.then(() => { this.failed = false; }, error => {
      this.failed = true;
      throw error;
    }).finally(() => { this.pending--; this.onStatus?.(); });
    this.queue = observed.catch(() => {});
    return observed;
  }
  diagnostic() {
    return { storage: 'tavern-test', revision: this.head?.revision, bytes: this.bundle?.bytes, writable: this.health.writable, pending: this.sequence !== this.persistedSequence };
  }
  journalDiagnostic() { return this.diagnostic(); }
  async close() { this.closed = true; await this.queue; }
}
