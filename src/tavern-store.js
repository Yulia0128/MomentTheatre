import { id, clone } from './model.js';
import { canonicalEqual, digest, seal, unseal } from './storage-records.js';
import { packBundle, unpackBundle, validateBundle, validatePart } from './data-bundle.js';
import { mergeTavernLibraries } from './tavern-merge.js';
import { StorageCompute } from './storage-compute.js';
import { tavernState } from './tavern-calculation.js';
export { tavernState };

// This trial owns only this namespace. Never pass a filename from a manifest to fetch.
const prefix = 'momenttheatre-store-test1-';
export const HEAD = prefix + 'head.json';
const hashPattern = /^[0-9a-f]{64}$/;
function file(kind, hash) {
  if (typeof hash !== 'string' || !hashPattern.test(hash)) throw Error('酒馆资料引用无效。');
  return prefix + kind + '-' + hash + '.json';
}
const conflict = () => Error('酒馆资料或编辑设备已变化。请下载本页备份后重新打开，勿同时编辑。');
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
    this.compute = new StorageCompute();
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
    let layout;
    const data = await unpackBundle(record.bundle, 'tavern-test', h => this.read(file('part', h)), hint => { layout = hint; });
    const groups = new Map();
    if (!canonicalEqual(data, tavernState(data, '', false, groups))) throw Error('酒馆资料字段校验失败。');
    return { record, data, layout, prompts: new Set(groups.keys()) };
  }
  async open() {
    const head = await this.index();
    if (!head) throw Error('未找到已使用的酒馆资料库，请核对账号和服务器后重试。');
    const { record, data, prompts, layout } = await this.revision(head.current);
    this.layout = layout;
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
  async assertCurrent({ allowPendingSave = false } = {}) {
    const before = this.head;
    if (canonicalEqual(await this.index(), this.head)) return;
    // A generator may read HEAD between our own upload and its confirmation.
    // Only an external caller can wait here, never a save inside this.queue.
    if (allowPendingSave && (this.pending || before !== this.head)) {
      await this.queue;
      return this.assertCurrent();
    }
    throw conflict();
  }
  async publish(next, beforeWrite) {
    if (beforeWrite) {
      await this.assertCurrent();
      await beforeWrite();
    }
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
    await this.approve(groups, secret);
    return clean;
  }
  async approve(groups, secret) {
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
    await beforeUpload?.(clean);
    await checkSource?.();
    await this.commit(clean, checkSource);
    const published = this.head, data = await this.open();
    if (!canonicalEqual(published, this.head) || !canonicalEqual(data, clean)) throw conflict();
    return { data, merged: !!existing };
  }
  async existingParts(hashes) {
    const existing = new Set();
    for (let i = 0; i < hashes.length; i += 100) {
      const urls = hashes.slice(i, i + 100).map(hash => 'user/files/' + file('part', hash));
      const response = await this.remote.request('/api/files/verify', { urls });
      const verified = response.ok && !response.redirected && await this.remote.readJSON(response, 32000);
      for (const [j, url] of urls.entries()) {
        if (typeof verified?.[url] !== 'boolean') throw Error('酒馆已有分块无法确认，未发布。请检查服务器文件。');
        if (verified[url]) existing.add(hashes[i+j]);
      }
    }
    return existing;
  }
  async commit(data, checkSource, prepared = null) {
    await this.assertCurrent();
    const { manifest, blocks, layout } = prepared ?? packBundle(data, 'tavern-test');
    if (this.bundle?.checksum === manifest.checksum) return;
    const previous = this.head?.current ?? null;
    const revision = (this.head?.revision || 0) + 1;
    const record = { revision, parent: previous, operation: id(), bundle: manifest };
    const hash = digest(record);
    const known = new Set(this.bundle ? validateBundle(this.bundle, 'tavern-test') : []);
    const hashes = validateBundle(manifest, 'tavern-test');
    // Probe new and reused filenames in the same batch. Never replace an
    // existing immutable part without validating its contents.
    const existing = await this.existingParts(hashes);
    if (prepared) {
      // Reuse only immutable blocks verified in this session's exact base version.
      const reused = hashes.filter(key => known.has(key));
      if (hashes.some(key => !known.has(key) && !blocks.has(key))) throw Error('新资料分块不完整，未发布。');
      if (reused.some(key => !existing.has(key))) throw Error('酒馆已有分块缺失，未发布。请检查服务器文件。');
      this.lastSave = { total: hashes.length, reused: reused.length, changed: blocks.size };
    }
    // The immutable manifest doubles as the candidate list. No deletion in trial.
    await this.guard();
    await this.remote.write(file('version', hash), record);
    const changes = [...blocks].filter(([key]) => !known.has(key));
    for (let i = 0; i < changes.length; i += 4) {
      const batch = changes.slice(i, i + 4);
      this.progress('正在核对分块 ' + (i + batch.length) + ' / ' + changes.length);
      if (batch.some(([key]) => !existing.has(key))) await this.guard();
      // Drain in-flight requests before a failed commit can be retried.
      const results = await Promise.allSettled(batch.map(async ([key, part]) => {
        const name = file('part', key);
        if (!existing.has(key)) await this.remote.write(name, part);
        validatePart(await this.read(name), key);
      }));
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
    this.progress('正在回读并校验全部资料…');
    let prompts;
    if (prepared) {
      const received = await this.read(file('version', hash));
      if (digest(received) !== hash || !canonicalEqual(received, record)) throw Error('版本清单回读失败，未发布。');
      prompts = new Set(prepared.groups.keys());
    } else {
      const verified = await this.revision(hash);
      if (!canonicalEqual(verified.data, data)) throw Error('酒馆回读结果不同，未发布。');
      prompts = verified.prompts;
    }
    await this.publish({ version: 1, revision, previous, current: hash, writer: this.writer }, checkSource);
    this.bundle = manifest;
    this.layout = layout;
    this.confirmedPrompts = prompts;
  }
  checkpoint() { this.sequence++; }
  save(state) {
    if (!this.health.writable) return Promise.reject(conflict());
    const snapshot = clone(state), sequence = this.sequence;
    this.capturedSequence = sequence;
    const result = this.queue.then(async () => {
      if (!this.head) throw conflict();
      const started = performance.now(), secret = this.key();
      const known = validateBundle(this.bundle, 'tavern-test');
      const prepared = await this.compute.run('tavern', { state: snapshot, secret, known, layout: this.layout });
      const computed = performance.now();
      if (secret !== this.key()) throw Error('本机密钥已变化，请重新检查。');
      await this.approve(prepared.groups, secret);
      this.lastSave = { changed: 0 };
      await this.commit(null, undefined, prepared);
      Object.assign(this.lastSave, { computeMs: Math.round(computed - started), commitMs: Math.round(performance.now() - computed), mode: this.compute.mode });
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
    return { storage: 'tavern-test', revision: this.head?.revision, bytes: this.bundle?.bytes, lastSave: this.lastSave, writable: this.health.writable, pending: this.sequence !== this.persistedSequence };
  }
  journalDiagnostic() { return this.diagnostic(); }
  async close() { this.closed = true; this.compute.close(); await this.queue; }
}
