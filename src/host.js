import { ServerLibrary } from './sync-remote.js';
import { clone, id } from './model.js';
import { mountExtensionPanel } from './extension-panel.js';
import { mountWandEntry } from './wand-entry.js';
import { normalizeRegexRules } from './preset-regex.js';
import { readBaiBaiMemory } from './baibai-memory.js';
import { readHoraeMemory } from './horae-memory.js';

export function normalizeEndpoint(value) {
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('请输入完整 API 地址，例如 https://example.com/v1。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('API 地址只支持不含账号、查询参数和片段的 HTTP(S) 地址。');
  url.pathname = url.pathname.replace(/\/chat\/completions\/?$/, '').replace(/\/$/, '');
  return url.toString().replace(/\/$/, '');
}
// TT v2.3.0: request-local proxy credentials avoid secret-store lookup entirely.
// Only TT uses this branch; see docs/API-COMPATIBILITY.md (1.0.17).
function independentConnection(endpoint, key) {
  const url = normalizeEndpoint(endpoint);
  if (globalThis.window?.__TAURITAVERN__) {
    return { custom_url: '', reverse_proxy: url, proxy_password: key };
  }
  return { custom_url: url, secret_id: 'shunxi-use-explicit-header',
    custom_include_headers: JSON.stringify({ Authorization: key ? `Bearer ${key}` : '' }) };
}
// Chat Completion preset keys and defaults from SillyTavern 1.18.0 openai.js.
// A saved preset may predate these fields. Use the defaults at request time
// so the active native preset cannot supply its reasoning or sampling values.
const presetRequestDefaults = {
  temperature: 1,
  top_p: 1,
  frequency_penalty: 0,
  presence_penalty: 0,
  top_k: 0,
  top_a: 0,
  min_p: 0,
  repetition_penalty: 1,
  show_thoughts: true,
  reasoning_effort: 'auto',
  verbosity: 'auto',
  seed: -1,
};

function presetSnapshot(preset) {
  if (!preset) return null;
  const output = {};
  const keys = ['prompts', 'prompt_order', 'openai_max_tokens', ...Object.keys(presetRequestDefaults)];
  for (const key of keys) if (preset[key] !== undefined) output[key] = clone(preset[key]);
  return output;
}
export function presetOrder(preset, characterIndex) {
  return preset?.prompt_order?.find(o => String(o.character_id) === String(characterIndex))?.order
    || preset?.prompt_order?.find(o => Number(o.character_id) === 100001)?.order
    || preset?.prompt_order?.find(o => Number(o.character_id) === 100000)?.order
    || preset?.prompt_order?.[0]?.order
    || (preset?.prompts || []).map(p => ({ identifier: p.identifier, enabled: p.enabled !== false }));
}
export function applyPresetOverrides(preset, overrides, characterIndex) {
  const result = presetSnapshot(preset);
  if (!result) return null;
  const order = clone(presetOrder(result, characterIndex));
  for (const p of result.prompts || []) {
    const change = overrides?.[p.identifier];
    if (!change) continue;
    if (typeof change.content === 'string' && !p.marker) p.content = change.content;
    if (typeof change.enabled === 'boolean') {
      const item = order.find(o => o.identifier === p.identifier);
      if (item) item.enabled = change.enabled;
      else order.push({ identifier: p.identifier, enabled: change.enabled });
    }
  }
  result.prompt_order = [{ character_id: characterIndex, order }];
  return result;
}
export class TavernHost {
  constructor(context, extensionUrl) {
    this.getContext = context; this.extensionUrl = extensionUrl; this.preview = false; this.mainBusy = false; this.disposers = [];
    const c = context();
    if (!c?.accountStorage || !c?.eventSource) throw new Error('需要 SillyTavern 1.15.0 起提供的原生扩展接口。');
    const scopeKey = 'shunxi.library.scope.v1';
    let scope = c.accountStorage.getItem(scopeKey);
    if (!scope) { scope = id(); c.accountStorage.setItem(scopeKey, scope); }
    this.scope = `tavern:${scope}`;
    this.sessionKey = `shunxi:${scope}:api-key`;
    const on = (name, callback) => { if (!name) return; c.eventSource.on(name, callback); this.disposers.push(() => c.eventSource.removeListener(name, callback)); };
    // SillyTavern 1.15–1.18 emits GENERATION_STARTED during prompt-only dry runs too.
    on(c.eventTypes.GENERATION_STARTED, (_type, _options, dryRun) => { if (!dryRun) this.mainBusy = true; });
    on(c.eventTypes.GENERATION_ENDED, () => { this.mainBusy = false; });
    on(c.eventTypes.GENERATION_STOPPED, () => { this.mainBusy = false; });
  }
  async initialize() {
    const core = await import(new URL('../../../../script.js', this.extensionUrl).href);
    if (typeof core.isGenerating !== 'function') throw new Error('酒馆缺少 isGenerating 状态接口，请使用 SillyTavern 1.15.0～1.18.x。');
    this.isGenerating = core.isGenerating;
    this.worldInfo = await import(new URL('../../../world-info.js', this.extensionUrl).href);
    this.characterUtils = await import(new URL('../../../utils.js', this.extensionUrl).href);
  }
  worldInfoNames(context = this.getContext()) {
    // 1.18 keeps the public accessor; 1.15–1.17 export the live world_names binding.
    // Read on every call: imports/additions can replace the array after initialization.
    // Provenance and runtime limits: docs/API-COMPATIBILITY.md, 1.0.15.
    const names = typeof context.getWorldInfoNames === 'function'
      ? context.getWorldInfoNames()
      : this.worldInfo?.world_names;
    if (!Array.isArray(names)) throw new Error('酒馆世界书列表尚未就绪，请稍后刷新资料。');
    return [...names];
  }
  // SillyTavern 1.18.0 public/scripts/user.js and src/endpoints/users-private.js.
  async tavernFiles() {
    const user = await import(new URL('../../../user.js', this.extensionUrl).href);
    // setUserControls(false) leaves currentUser null on single-user servers.
    const handle = () => user.accountsEnabled ? user.currentUser?.handle : user.getCurrentUserHandle?.();
    const expected = handle();
    const remote = this.libraryRemote();
    const sameScope = () => this.scope === 'tavern:' + this.getContext().accountStorage.getItem('shunxi.library.scope.v1');
    // TT v2.5.1 has a local default user and no /api/users/me. Never infer TT from a failed request.
    const localTT = () => globalThis.window?.__TAURI_RUNNING__ === true && globalThis.window.__TAURITAVERN__ &&
      user.accountsEnabled === false && handle() === 'default-user';
    if (localTT()) {
      const account = async () => {
        if (!localTT() || !sameScope()) throw Error('TT 本机资料库已变化，请重新打开瞬息。');
      };
      return { remote, account, lowMemory: globalThis.window.__TAURITAVERN_HOST__?.platform === 'ios' };
    }
    const account = async () => {
      const response = await remote.request('/api/users/me');
      if (!expected || handle() !== expected || !response.ok || response.redirected ||
          (await remote.readJSON(response)).handle !== expected || !sameScope()) {
        throw Error('无法确认当前酒馆账号，请重新登录并刷新。');
      }
    };
    return { remote, account };
  }
  libraryRemote() { return new ServerLibrary(() => this.getContext().getRequestHeaders()); }
  getKey() { if (this.memoryKey !== undefined) return this.memoryKey; try { const saved = localStorage.getItem(this.sessionKey); if (saved) return saved; const previous = sessionStorage.getItem(this.sessionKey) || ''; if (previous) this.setKey(previous); return previous; } catch { return ''; } }
  setKey(key) { try { if (key) localStorage.setItem(this.sessionKey, key); else localStorage.removeItem(this.sessionKey); sessionStorage.removeItem(this.sessionKey); this.memoryKey = undefined; } catch {
    this.memoryKey = key;
    throw new Error('浏览器无法更新密钥，仅本页使用新值。刷新后请检查原密钥或重新输入。');
  } }
  mountSettingsPanel(controller) { return mountExtensionPanel(controller); }
  mountWandEntry(controller) { return mountWandEntry(controller); }
  async listModels(endpoint, { signal } = {}) {
    const key = this.getKey();
    // Native backend requests /models on the supplied custom endpoint; no browser CORS proxy.
    const response = await fetch('/api/backends/chat-completions/status', {
      method: 'POST', headers: this.getContext().getRequestHeaders(), signal,
      body: JSON.stringify({ chat_completion_source: 'custom', ...independentConnection(endpoint, key) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.error) throw Object.assign(new Error(data?.error?.message || data?.message || (response.ok ? '服务商模型列表读取失败，请检查 API 地址、密钥及酒馆服务端日志。' : `拉取模型失败：HTTP ${response.status}`)), { status: response.ok ? undefined : response.status });
    const models = [...new Set((Array.isArray(data?.data) ? data.data : []).map(item => item?.id).filter(id => typeof id === 'string' && id.trim()))].sort();
    if (!models.length) throw new Error('API 未返回可选模型，服务商需要支持 OpenAI 兼容的 /models 接口。');
    return models;
  }
  async catalog() {
    const c = this.getContext(), p = c.powerUserSettings;
    if (!Array.isArray(c.characters) || !p) throw new Error('酒馆资料接口尚未就绪，请稍后刷新资料。');
    const manager = c.getPresetManager?.('openai');
    const characterSources = await this.characterSources();
    return { characterSources, currentCharacter: characterSources.name || '未打开角色聊天', currentPersona: c.name1 || '我',
      characters: c.characters.map((ch, i) => ({ value: ch.avatar, label: ch.name || `角色 ${i + 1}` })),
      personas: Object.entries(p.personas || {}).map(([value, label]) => ({ value, label })),
      books: this.worldInfoNames(c).map(name => ({ value: name, label: name })),
      presets: (manager?.getAllPresets() || []).map(name => ({ value: name, label: name })), mainApi: c.mainApi };
  }
  async presetDetail(name) {
    if (name === '__none__') return { name: '', prompts: [] };
    const c = this.getContext(), manager = c.getPresetManager?.('openai');
    const actual = name || manager?.getSelectedPresetName();
    const preset = actual && manager?.getCompletionPresetByName(actual);
    if (!preset) throw new Error('当前预设不存在或无法读取。');
    const order = presetOrder(preset, c.characterId);
    const prompts = (preset.prompts || []).map(p => ({ id: p.identifier, name: p.name || p.identifier, content: p.content || '', marker: Boolean(p.marker), enabled: order.some(o => o.identifier === p.identifier && o.enabled) }));
    prompts.sort((a,b) => {
      const ai = order.findIndex(o => o.identifier === a.id), bi = order.findIndex(o => o.identifier === b.id);
      return (ai < 0 ? Infinity : ai) - (bi < 0 ? Infinity : bi);
    });
    return { name: actual, prompts };
  }
  async personaDetail() {
    // SillyTavern 1.18.0: st-context.js name1 / powerUserSettings; personas.js setPersonaDescription.
    const c = this.getContext();
    if (!c.powerUserSettings) throw new Error('当前面具资料尚未就绪，请稍后重试。');
    return { name: c.name1 || '我', description: String(c.powerUserSettings.persona_description || '') };
  }
  async presetRegexDetail(name) {
    if (name === '__none__') return { name: '', rules: [] };
    const manager = this.getContext().getPresetManager?.('openai');
    const actual = name || manager?.getSelectedPresetName();
    if (!actual || !manager) throw new Error('当前预设不存在或无法读取正则。');
    // SillyTavern 1.18.0 preset-manager.js: explicit name avoids switching host presets.
    const rules = typeof manager.readPresetExtensionField === 'function'
      ? await manager.readPresetExtensionField({ name: actual, path: 'regex_scripts' })
      : manager.getCompletionPresetByName?.(actual)?.extensions?.regex_scripts;
    return { name: actual, rules: normalizeRegexRules(rules) };
  }
  async characterSources() {
    const c = this.getContext(), index = c.characterId;
    const initial = index == null ? null : c.characters?.[index];
    if (!initial) return { key:'', name:'', books:[], rules:[] };
    const key = initial.avatar;
    if (typeof c.unshallowCharacter !== 'function') throw new Error('当前酒馆不支持完整角色资料读取。');
    await c.unshallowCharacter(String(index));
    const latest = this.getContext();
    if (latest.characters?.[latest.characterId]?.avatar !== key) throw Object.assign(new Error('角色已切换，正在重新读取。'), { code:'CHARACTER_CHANGED' });
    const character = latest.characters[latest.characterId];
    const filename = this.characterUtils?.getCharaFilename?.(latest.characterId);
    const additional = this.worldInfo?.world_info?.charLore?.find(item => item.name === filename)?.extraBooks || [];
    const available = new Set(this.worldInfoNames(latest));
    const books = [...new Set([character.data?.extensions?.world, ...additional].filter(name => typeof name === 'string' && available.has(name)))];
    return { key, name:character.name || '', books, rules:normalizeRegexRules(character.data?.extensions?.regex_scripts) };
  }
  onCharacterChange(callback) {
    const c = this.getContext();
    const names = ['CHAT_CHANGED','CHARACTER_EDITED','WORLDINFO_SETTINGS_UPDATED'].map(key => c.eventTypes[key]).filter(Boolean);
    for (const name of names) c.eventSource.on(name, callback);
    const off = () => { for (const name of names) c.eventSource.removeListener(name, callback); };
    this.disposers.push(off); return off;
  }
  async bookDetail(name) {
    const data = await this.getContext().loadWorldInfo(name);
    if (!data?.entries) throw new Error(`世界书「${name}」读取失败。`);
    return { name, entries: Object.entries(data.entries).map(([key,e]) => ({ id: key, name: e.comment || `条目 ${e.uid ?? key}`, content: e.content || '', enabled: !e.disable })) };
  }
  presetForOperation(settings, characterIndex = this.getContext().characterId) {
    const manager = this.getContext().getPresetManager?.('openai');
    const presetName = settings.preset === '__none__' ? '' : settings.preset || manager?.getSelectedPresetName() || '';
    const preset = presetName ? manager?.getCompletionPresetByName(presetName) : null;
    if (presetName && !preset) throw new Error('无法读取所选 Chat Completion 预设。请刷新资料或选择不采用预设。');
    return { presetName, preset: applyPresetOverrides(preset, settings.presetOverrides?.[presetName], characterIndex) };
  }
  async snapshot(settings, operationPreset = this.presetForOperation(settings)) {
    const c = this.getContext();
    const characterIndex = c.characterId == null ? NaN : Number(c.characterId);
    if (!Number.isInteger(characterIndex) || characterIndex < 0 || !c.characters[characterIndex]) throw new Error('酒馆当前没有打开角色聊天。');
    if (typeof c.unshallowCharacter !== 'function') throw new Error('当前酒馆不支持完整角色资料读取。');
    const avatar = c.characters[characterIndex].avatar;
    await c.unshallowCharacter(String(characterIndex));
    const latest = this.getContext();
    const selected = latest.characters.find(ch => ch.avatar === avatar);
    if (!selected) throw new Error('所选角色已变化，请刷新资料后重试。');
    if (settings.bookCharacter && settings.bookCharacter !== avatar || latest.characters[latest.characterId]?.avatar !== avatar) throw new Error('读取期间角色已切换，请重新生成。');
    const d = selected.data || selected, character = { name: selected.name };
    for (const key of ['description', 'personality', 'scenario', 'mes_example', 'system_prompt']) character[key] = String(d[key] || selected[key] || '');
    const powers = latest.powerUserSettings;
    let persona;
    if (settings.personaMode === 'custom') {
      persona = { name: settings.customPersonaName?.trim() || latest.name1 || '我', description: settings.customPersonaDescription || '' };
    } else persona = { name: latest.name1 || '我', description: powers.persona_description || '' };
    const books = [];
    for (const name of settings.books) {
      const book = await latest.loadWorldInfo(name);
      if (!book?.entries) throw new Error(`无法读取世界书「${name}」。`);
      const entries = clone(book.entries);
      for (const [key, entry] of Object.entries(entries)) {
        const change = settings.bookOverrides?.[name]?.[key];
        if (typeof change?.enabled === 'boolean') entry.disable = !change.enabled;
        if (typeof change?.content === 'string') entry.content = change.content;
      }
      books.push({ name, entries });
    }
    if (settings.readContext && this.isMainBusy()) throw new Error('正文正在生成。请关闭读取正文上下文，或等待这一条正文完成后再取材。');
    const context = settings.readContext ? (latest.chat || []).filter(m => !m.is_system && typeof m.mes === 'string').slice(-settings.contextCount)
      .map(m => ({ role: m.is_user ? 'user' : 'assistant', content: m.mes })) : [];
    return { character, characterKey:avatar, characterRegex:normalizeRegexRules(d.extensions?.regex_scripts), characterIndex, persona, books, ...operationPreset, context, capturedAt: Date.now() };
  }
  isMainBusy() {
    // Core truth also clears stale start events from commands / aborted preparation.
    if (this.isGenerating) return Boolean(this.isGenerating());
    return this.mainBusy;
  }
  async generate({ messages, settings, snapshot, signal, onChunk }) {
    const c = this.getContext(), Service = c.ChatCompletionService;
    if (!Service?.sendRequest || !Service?.presetToGeneratePayload) throw new Error('当前酒馆缺少 ChatCompletionService，请使用 SillyTavern 1.15.0～1.18.x。');
    const inject = settings.autoInjectMemory !== false && this.canInjectMemory?.() !== false;
    const memories = inject ? [readBaiBaiMemory(), readHoraeMemory()].filter(Boolean) : [];
    if (memories.length) {
      messages = [...memories, ...messages];
      if (messages.reduce((size, message) => size + message.content.length, 0) > 1000000) throw new Error('请求输入超过一百万字符的保护上限。');
    }
    let payload;
    if (settings.apiMode === 'independent') {
      if (!settings.model.trim()) throw new Error('请先在独立 API 设置中拉取并选择模型。');
      const key = this.getKey();
      payload = { chat_completion_source: 'custom', ...independentConnection(settings.endpoint, key), model: settings.model.trim(),
        max_tokens: settings.maxTokens, messages, stream: settings.stream !== false, custom_prompt_post_processing: '' };
      for (const k of ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty']) if (typeof snapshot?.preset?.[k] === 'number') payload[k] = snapshot.preset[k];
    } else {
      if (this.isMainBusy()) throw new Error('正文正在生成。跟随主 API 模式需等待正文结束，或改用独立 API。');
      if (c.mainApi !== 'openai') throw new Error('基础版跟随模式目前支持酒馆 Chat Completion 连接。其他连接类型请先使用独立 OpenAI 兼容 API。');
      const requestPreset = snapshot?.preset ? { ...presetRequestDefaults, ...snapshot.preset } : {};
      payload = await Service.presetToGeneratePayload(requestPreset, {}, {
        messages, model: c.getChatCompletionModel(c.chatCompletionSettings), max_tokens: settings.maxTokens, stream: settings.stream !== false,
      });
    }
    const conflictController = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, conflictController.signal]) : conflictController.signal;
    const stopIfMainStarts = (_type, _options, dryRun) => { if (!dryRun && settings.apiMode === 'main') { conflictController.abort(); this.onMainConflict?.(); } };
    if (settings.apiMode === 'main') c.eventSource.on(c.eventTypes.GENERATION_STARTED, stopIfMainStarts);
    try {
      if (settings.apiMode === 'main' && this.isMainBusy()) throw new Error('正文已开始生成，请等待正文结束后重试。');
      // 1.18.0 custom-request.js: payload.stream chooses transport; the second argument extracts response data.
      const response = await Service.sendRequest(payload, true, requestSignal);
      requestSignal.throwIfAborted();
      let result = '';
      if (typeof response === 'function') {
        for await (const chunk of response()) { requestSignal.throwIfAborted(); result = chunk.text; onChunk?.(result); }
      } else {
        result = typeof response?.content === 'string' ? response.content : response?.content && typeof response.content === 'object' ? JSON.stringify(response.content) : '';
        onChunk?.(result);
      }
      if (!result.trim()) throw Object.assign(new Error('API 返回空内容。'), { code: 'EMPTY_RESPONSE' });
      return result;
    } finally { if (settings.apiMode === 'main') c.eventSource.removeListener(c.eventTypes.GENERATION_STARTED, stopIfMainStarts); }
  }
  // Run independently of opening the library. The built-in updater only
  // lists display names, and auto_update also opts into automatic installs.
  async notifyOnStartup(needsMigration, open) {
    if (this.startupNotified || this.disposed || !globalThis.toastr?.info) return;
    this.startupNotified = true;
    try {
      const options = { positionClass: 'toast-top-right', closeButton: true, timeOut: 12000, escapeHtml: true };
      if (needsMigration) {
        const key = 'shunxi:' + this.scope + ':notice-130';
        try { if (globalThis.localStorage?.getItem(key) === 'shown') return; } catch { /* Optional hint only. */ }
        globalThis.toastr.info('本次为存储重构升级，请打开瞬息，按照提示进行备份和迁移。', '瞬息 · 1.3.0',
          { ...options, onclick: open });
        try { globalThis.localStorage?.setItem(key, 'shown'); } catch { /* Keep the guide available. */ }
        return;
      }
      const context = this.getContext();
      if (!context.extensionSettings?.notifyUpdates) return;
      const key = 'shunxi.update-check.v1';
      const today = new Date().toDateString();
      if (context.accountStorage.getItem(key) === today) return;
      context.accountStorage.setItem(key, today);
      const data = await this.updateStatus(AbortSignal.timeout(12000));
      if (this.disposed || !data.remoteUrl || data.isUpToDate !== false ||
          !this.getContext().extensionSettings?.notifyUpdates ||
          'tavern:' + this.getContext().accountStorage.getItem('shunxi.library.scope.v1') !== this.scope) return;
      globalThis.toastr.info('请先备份全部资料，再到「扩展管理」更新瞬息并刷新。', '瞬息有可用更新', options);
    } catch { /* A failed background check must never interrupt startup. */ }
  }
  async updateStatus(signal) {
    const match = new URL(this.extensionUrl).pathname.match(/\/scripts\/extensions\/third-party\/([^/]+)\//);
    if (!match) throw new Error('只有通过酒馆扩展安装的 Git 仓库才能检查更新。');
    for (const global of [false, true]) {
      const response = await fetch('/api/extensions/version', { method: 'POST', signal, headers: this.getContext().getRequestHeaders(), body: JSON.stringify({ extensionName: decodeURIComponent(match[1]), global }) });
      if (response.status === 404) continue;
      if (!response.ok) throw new Error('检查更新失败，请到酒馆扩展管理重试。');
      return response.json();
    }
    throw new Error('未找到扩展安装目录，请到酒馆扩展管理检查。');
  }
  async checkUpdate() {
    const data = await this.updateStatus();
    return !data.remoteUrl ? '当前是本地安装包。发布后请通过 GitHub 仓库地址安装，才能原位更新。'
      : data.isUpToDate ? '当前仓库已是最新版本。' : '发现新版本。请在酒馆「扩展管理」中更新瞬息，然后刷新页面；不需要卸载。';
  }
  dispose() { this.disposed = true; this.memoryKey = undefined; this.disposers.forEach(off => off()); }
}
