import { readStickerFiles, localStickerUrl } from './sticker-files.js';
import { readStickerLinks } from './sticker-links.js';
import { tagNames, catalogSettings } from './tag-catalog.js';
import { tagPatch, categoryPatch, deleteCollectionPatch } from './library-collections.js';
import { phoneAppearance, avatarUrl, avatarFile, checkAvatarImage } from './phone-appearance.js';
import { libraryBackup, restoreLibraryBackup } from './library-backup.js';
import { branchesOf, branchTitle, forkStory } from './story-branches.js';
import { limitDraftStories } from './draft-retention.js';
import { readerFullscreen, readingIcon } from './reader-fullscreen.js';
import { USER_AVATAR, CHAR_AVATAR } from './avatar-data.js';
import { installLauncherStyle } from './launcher.js';
import { completionSound } from './completion-sound.js';
import { filterScripts, newScriptDraft, saveScriptDraft, scriptModeLabel, scriptToPrompt, parseTags, parseScriptImport, prepareScriptImport } from './scripts.js';
import { migrateStickerCatalogue } from './default-stickers.js';
import { htmlFilterRules } from './html-filters.js';
import { probeConnection } from './connection-test.js';
import { LibrarySync, sharedState, applyShared, equalSync } from './library-sync.js';
import { AutoSync } from './auto-sync.js';
import { readerToken } from './regex-card.js';
import { syncCharacterBooks } from './character-sources.js';
import { ReaderAssets } from './reader-assets.js';
import { defaultRegexSelection, selectedRegexRules, transformProse } from './preset-regex.js';
import { generateTitle } from './story-title.js';
import { parsePhoneReport, serializePhone, safeStickerUrl, editablePhoneText, savePhoneEdit, phoneSourceBlock, captureStickerSnapshot } from './phone-format.js';
import { PROSE_PREVIEW_TITLE, PROSE_PREVIEW_CONTENT } from './theme-preview.js';
import { VERSION, emptyState, modeLabel, clone, id, newStory, singleChapterStory, appendChapter, invalidateSummaries, filterStories, normalizeState } from './model.js';
import { openLegacy, tavernPreference } from './legacy-library.js';
import { mergeTavernLibraries } from './tavern-merge.js';
import { TavernStore, tavernState } from './tavern-store.js';
import { LibraryStore } from './storage.js';
import { LibraryLocation } from './library-location.js';
import { BUILTIN_THEMES, validateTheme, resolveTheme, captureReadingTheme, resolveChapterTheme, removeImportedTheme } from './themes.js';
import { renderReader } from './reader.js';
import { proseDiagnosticText, originalProse } from './prose-diagnostics.js';
import { cleanHtml, htmlIssue, htmlDocument, HTML_SANDBOX } from './html-work.js';
import { PHONE_EXAMPLES } from './phone-examples.js';
import { phoneIcon } from './phone-assets.js';
import { generateChapter, contentLength } from './generation.js';
import { splitSummaryReply } from './summary-protocol.js';
import { errorRecord } from './errors.js';
import { categoryFiles, makeZip, download } from './archive.js';
import { canExportText, storyHtmlFile, storyTextFile } from './story-export.js';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false && !key.startsWith('aria-')) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') node.className = value;
    else if (key === 'value' || key === 'checked' || key === 'disabled') node[key] = value;
    else node.setAttribute(key, value === true && !key.startsWith('aria-') ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) if (child != null && child !== false) node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return node;
}
const button = (label, action, attrs = {}) => el('button', { type: 'button', onClick: action, ...attrs }, label);
const label = (title, control, hint) => {
  control.setAttribute('aria-label', title);
  return el('label', { class: 'field' }, el('span', { class: 'field-label' }, title), control, hint ? el('small', {}, hint) : null);
};
function chevron(kind = 'down') {
  const node = el('span', { class: 'chevron', 'aria-hidden': true });
  node.innerHTML = phoneIcon(kind); return node;
}
function sourceRow(title, control) { return el('div', { class: 'source-row' }, el('span', { class: 'source-label' }, title), control); }
function choiceRow(input, text, trailing = null) {
  const activate = () => { input.focus({ preventScroll: true }); input.click(); };
  // Explicit forwarding works throughout a shadow root, including padded label space.
  // Cancel the label's default forwarding so a checkbox only toggles once.
  const choice = el('label', { class: 'source-option-choice', onPointerdown: e => {
    if (e.target !== input) e.preventDefault();
  }, onClick: e => {
    if (e.target === input) return;
    e.preventDefault(); activate();
  } }, input, el('span', {}, text));
  const row = el('div', { class: 'source-option', onClick: e => { if (e.target === row) activate(); } }, choice, trailing);
  return row;
}
function mobius() {
  const wrapper = el('span', { class: 'mark', 'aria-hidden': 'true' });
  // Authored vector icon; a single twisted ribbon, no external font/icon dependency.
  const ribbon = 'M13 5C3 5-2 16 3 25c5 9 15 7 25-2l9-8c5-4 10-3 12 1 2 4 0 8-4 8-3 0-6-2-9-5l-6 6c6 6 12 8 18 5 9-4 10-17 3-23-8-6-17-2-26 6l-9 8c-4 4-8 4-10 0-2-4 0-8 4-8 3 0 6 2 9 5l6-6C21 7 17 5 13 5Z';
  const track = 'M28 18C20 11 17 8 12 9C1 9 1 27 12 27C19 27 24 21 28 18C34 12 39 7 45 9C55 12 52 27 44 27C38 27 32 22 28 18Z';
  const clipId = `shunxi-ring-${id()}`;
  wrapper.innerHTML = `<svg viewBox="0 0 56 36" fill="none" xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="${clipId}"><path d="${ribbon}"/></clipPath></defs><path fill="currentColor" d="${ribbon}"/><g clip-path="url(#${clipId})"><path class="mobius-trail" pathLength="100" d="${track}"/><path class="mobius-spark" pathLength="100" d="${track}"/></g></svg>`;
  return wrapper;
}
function windowIcon(kind) {
  const node = el('span', { class: 'window-icon', 'aria-hidden': 'true' });
  const paths = kind === 'night'
    ? '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>'
    : kind === 'minimize'
      ? '<path d="M5 12h14"/>'
      : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';
  node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
  return node;
}
export async function mount(host, { preview = false, stylesheet = null } = {}) {
  const previous = document.getElementById('shunxi-extension-root');
  if (previous) return;
  let store = null, state = null, ready = false, loading = null, startupError = null, startupDiagnostic = null;
  let libraryAttempted = false;
  const libraryLocation = new LibraryLocation(host.scope);
  const preference = host.tavernFiles && !preview ? tavernPreference(host.scope, libraryLocation.storage) : null;
  let catalog = { characters: [], personas: [], books: [], presets: [] };
  let tab = 'generate', storyId = null, chapterIndex = 0, continuationOpen = false;
  let category = 'all', tag = '', query = '', skinPreview = 'prose', task = null, editing = false, editText = '';
  let scriptTag = '', scriptQuery = '';
  const selections = { stories: { active: false, ids: new Set() }, scripts: { active: false, ids: new Set() } };
  const filterExpanded = { 分类: false, 标签: false }, filterLayouts = new Map();
  const filterObserver = new ResizeObserver(entries => {
    for (const entry of entries) filterLayouts.get(entry.target)?.(entry.contentRect.width);
  });
  let sync = null, autoSync = null;
  let saveTimer, noticeTimer, imageCommit = null, unread = false, disposed = false, busyAction = false;
  let backgroundSave = null, saveAgain = false;
  let inputDirty = false, inputVersion = 0, restoringBackup = false;
  let generationError = null, nativePanel = null, wandEntry = null, refreshRegexOptions = () => {}, catalogRequest = 0;
  const finishedSound = completionSound();
  const readingWarnings = new Set(), readerTokens = new WeakMap();
  const onReaderMessage = event => {
    const data = event.data;
    if (!data || data.type !== 'shunxi-reader-error' || typeof data.error !== 'string') return;
    const frame = [...shadow.querySelectorAll('iframe.prose-frame')].find(frame => frame.contentWindow === event.source);
    if (!frame || !readerTokens.get(frame) || readerTokens.get(frame) !== data.token) return;
    const warning = data.error.slice(0, 1000);
    if (!readingWarnings.has(warning)) { readingWarnings.add(warning); report(new Error(warning), '正文正则'); }
  };
  const readerAssets = new ReaderAssets(), panes = new Map();
  const root = el('div', { id: 'shunxi-extension-root', 'data-theme': 'day' });
  const shadow = root.attachShadow({ mode: 'open' });
  // This small shell must work even when the main stylesheet or library cannot load.
  const startupStyle = el('style', {}, ':host{font:14px/1.7 system-ui;color:#282724}.shell{box-sizing:border-box;position:fixed;inset:0;width:min(960px,96vw);height:min(820px,94dvh);margin:auto;padding:calc(18px + env(safe-area-inset-top,0px)) 20px calc(18px + env(safe-area-inset-bottom,0px));border:0;background:#faf9f6;color:#282724;overflow:auto}.shell::backdrop{background:#0005}.topbar,.window-actions{display:flex;align-items:center;justify-content:space-between;gap:12px}.brand{display:flex;align-items:center;gap:8px}.mark,.window-icon{display:inline-block;width:24px}.workspace{padding-top:24px}.startup-message{white-space:pre-wrap;overflow-wrap:anywhere}.startup-page button{padding:8px 20px}button{cursor:pointer}.tabs:empty{display:none}');
  shadow.append(startupStyle);
  window.addEventListener('message', onReaderMessage);
  const launcher = button('', () => open(), { id: 'shunxi-floating-launcher', class: 'launcher shunxi-floating-ball', slot: 'launcher', 'data-theme': 'day', 'aria-label': '打开瞬息番外小剧场', title: '瞬息 · 拖动可移动，点击打开' });
  launcher.append(mobius(), el('span', { class: 'unread', hidden: true }));
  const dialog = el('dialog', { class: 'shell', 'aria-label': '瞬息番外小剧场' });
  const content = el('div', { class: 'workspace' });
  const fullscreen = readerFullscreen(dialog, content);
  const status = el('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const protection = el('p', { class:'status library-protection', role:'status', hidden:true });
  const nav = el('nav', { class: 'tabs', 'aria-label': '页面' });
  const themeButton = button(windowIcon('day'), toggleTheme, { disabled: true, class: 'icon-button', 'aria-label': '切换日夜模式' });
  const header = el('header', { class: 'topbar' }, el('div', { class: 'brand' }, mobius(), el('span', {}, '瞬息')), nav,
    el('div', { class: 'window-actions' }, themeButton, button(windowIcon('minimize'), () => dialog.close(), { class: 'icon-button', 'aria-label': '收起瞬息，生成继续' })));
  dialog.append(header);
  const trialStatus = el('div', { class: 'status', role: 'status' });
  dialog.append(status, protection, trialStatus, content);
  // A slotted light-DOM button is discoverable by document selectors/hit testing.
  // Collectors may move this one node; they never move the actual dialog or its styles.
  const removeLauncherStyle = installLauncherStyle(document);
  shadow.append(el('slot', { name: 'launcher' }), dialog); root.append(launcher); document.body.append(root);
  const openDropdowns = new Set();
  function setDropdownOpen(menu, open) {
    if (!open && menu.sourceSaving) return;
    menu.dataset.open = String(open);
    menu.querySelector('.dropdown-trigger').setAttribute('aria-expanded', String(open));
    menu.querySelector('.dropdown-panel').hidden = !open;
    if (open) openDropdowns.add(menu); else { openDropdowns.delete(menu); menu.onSourceClose?.(); }
  }
  // Close on an actual outside interaction, never during a label's focus transfer.
  // Hiding a native details/label while its click is being forwarded can hang Chromium.
  const closeOutsideDropdowns = e => {
    for (const menu of [...openDropdowns]) if (!e.composedPath().includes(menu)) setDropdownOpen(menu, false);
  };
  shadow.addEventListener('pointerdown', closeOutsideDropdowns);
  const syncActivity = () => autoSync?.activity();
  for (const type of ['pointerdown', 'keydown', 'input']) shadow.addEventListener(type, syncActivity);
  shadow.addEventListener('focusin', e => {
    // A real outside control can close menus; transient label/body blur cannot.
    if (e.composedPath()[0]?.matches?.('input,button,textarea,select,a[href],[tabindex]')) closeOutsideDropdowns(e);
  });
  function dropdown(title, initial, className = '') {
    const caption = el('span', { class: 'source-selection' }, initial);
    const panel = el('div', { class: 'dropdown-panel source-menu', hidden: true, role: 'group', 'aria-label': `${title}选项` });
    let menu;
    const trigger = button('', () => {
      const next = menu.dataset.open !== 'true';
      for (const other of [...openDropdowns]) if (other !== menu) setDropdownOpen(other, false);
      setDropdownOpen(menu, next);
    }, { class: 'dropdown-trigger', 'aria-label': title, 'aria-expanded': false });
    trigger.append(caption, chevron());
    menu = el('div', { class: `source-dropdown ${className}`, 'data-open': 'false', onKeydown: e => {
      if (e.key === 'Escape' && menu.dataset.open === 'true') { e.preventDefault(); e.stopPropagation(); setDropdownOpen(menu, false); trigger.focus(); }
      if (e.key === 'Tab') setTimeout(() => { if (!menu.contains(shadow.activeElement)) setDropdownOpen(menu, false); }, 0);
    } }, trigger, panel);
    return { menu, caption, panel };
  }
  function singleChoice(title, options, value, onChange) {
    const choice = dropdown(title, options.find(o => o.value === value)?.label || value);
    const groupName = id();
    choice.panel.setAttribute('role', 'radiogroup');
    choice.panel.append(...options.map(option => {
      const input = el('input', { type: 'radio', name: groupName, value: option.value, checked: option.value === value, 'aria-label': `${title}：${option.label}`, onChange: () => {
        choice.caption.textContent = option.label; choice.caption.title = option.label;
        onChange(option.value);
      } });
      return choiceRow(input, option.label);
    }));
    return choice.menu;
  }
  const dropdownField = (title, menu) => el('div', { class: 'field' }, el('span', { class: 'field-label' }, title), menu);
  // Flush actual edits on close. A clean collapse must never queue a save.
  dialog.addEventListener('close', () => { autoSync?.pause(); flushTavernInputs(); if (!launcher.hidden) launcher.focus({ preventScroll: true }); });
  dialog.addEventListener('cancel', () => { if (task) notify('已收起，番外仍在生成。'); });
  const current = () => state.stories.find(s => s.id === storyId);
  function notify(message, error = false) {
    if (disposed) return;
    if (error) { report(new Error(message)); return; }
    clearTimeout(noticeTimer); status.textContent = message; status.dataset.error = error ? 'true' : 'false';
    if (!error) noticeTimer = setTimeout(() => { if (!task) status.textContent = ''; }, 8000);
  }
  function report(error, stage = task?.stage || '操作') {
    if (!ready) { startupError = error; renderStartup(); return; }
    const entry = errorRecord(error, stage, host.getKey());
    state.errors.unshift(entry); state.errors = state.errors.slice(0, 50);
    if (task) generationError = entry;
    clearTimeout(noticeTimer); status.textContent = ''; status.dataset.error = 'false';
    if(store.tavern) { status.textContent = entry.message; refreshTrialStatus(); }
    else if(store.health.writable && !restoringBackup)Promise.resolve(imageCommit).catch(() => {}).then(() => store.save(state)).catch(() => {});
    const list = shadow.querySelector('.error-list'); if (list) list.replaceChildren(...errorRows());
  }
  async function persist(overrides = null) {
    if (!ready) return;
    if(restoringBackup)return;
    if(!store.health.writable)throw new Error('资料正在保护性只读，未保存或同步。');
    while (imageCommit) await imageCommit;
    clearTimeout(saveTimer); saveTimer = null; saveAgain = false;
    inputDirty=true;const savingVersion=inputVersion;
    try { store.checkpoint(state); }
    catch (error) { if (!store.lastJournalFailure || !store.health.writable) throw error; }
    const retained = limitDraftStories(overrides ? { ...state, ...overrides } : state);
    const keep = new Set(retained.stories.map(story => story.id));
    const removed = new Set(state.stories.filter(story => !keep.has(story.id)).map(story => story.id));
    // A slow request may outlive the draft timer. Never publish its empty shell.
    const snapshot = store.tavern && task?.story?.chapters.length === 0
      ? { ...retained, stories: retained.stories.filter(item => item !== task.story) } : retained;
    const saving = store.save(snapshot);
    if (overrides) {
      imageCommit = saving.then(() => { Object.assign(state, overrides); });
      try { await imageCommit; } finally { imageCommit = null; }
    } else await saving;
    // Pruning becomes visible only once the replacement is committed.
    if (retained !== state) {
      state.stories = state.stories.filter(story => !removed.has(story.id));
    }
    if(inputVersion===savingVersion)inputDirty=false;
    store.onStatus?.();
  }
  function scheduleSave() { queueInputs(2500); }
  function scheduleDraft() { queueInputs(15000); }
  function queueInputs(delay) {
    if (!ready || disposed || restoringBackup || !store.health.writable) return;
    inputDirty=true;inputVersion++;
    store.onStatus?.();
    autoSync?.changed();
    try { if (store.tavern || !imageCommit) store.checkpoint(state); } catch (error) { report(error, '保存'); }
    // Numeric settings are flushed when leaving the page. Preserve a pending
    // draft deadline if text was edited before this setting changed.
    if (store.tavern && delay === null) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWhenIdle().catch(report), store.tavern ? delay : 1000);
  }
  function flushTavernInputs() {
    if (!ready || disposed || restoringBackup || !store.tavern || !inputDirty || !store.health.writable) return;
    if (store.pending && store.capturedSequence === store.sequence) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWhenIdle().catch(report), 0);
  }
  async function saveWhenIdle() {
    if (!inputDirty || disposed || restoringBackup) return;
    if (store.tavern && store.pending && store.capturedSequence === store.sequence) return;
    if (backgroundSave) { saveAgain = true; return; }
    backgroundSave = (async () => {
      do { saveAgain = false; await persist(); }
      while (saveAgain && inputDirty && !disposed && store.health.writable);
    })();
    try { await backgroundSave; } finally { backgroundSave = null; }
  }
  function setSoundEnabled(value) {
    if (!ready || restoringBackup || !store.health.writable) {
      nativePanel?.sync(!launcher.hidden, !ready || !store.health.writable, state?.settings.generationSound !== false);
      return;
    }
    state.settings.generationSound = value;
    scheduleSave();
  }
  function setLauncherEnabled(value) { if (!ready) { nativePanel?.sync(!launcher.hidden, true); return; } state.settings.launcherEnabled = value; launcher.hidden = !value; nativePanel?.sync(value); if (!store.tavern) scheduleSave(); }
  async function action(fn) { if (busyAction||store?.health.writable===false) return; busyAction = true; try { await fn(); } catch (e) { report(e); } finally { busyAction = false; } }
  async function open() {
    unread = false;
    launcher.querySelector('.unread').hidden = true;
    launcher.classList.remove('complete');
    const reopening = !dialog.open;
    if (reopening) dialog.showModal();
    autoSync?.wake();
    if (!ready) {
      if (preference && !loading && !busyAction && reopening) await initialize();
      return;
    }
    const currentStore = store;
    const idle = () => ready && !disposed && currentStore === store && !editing && !task && !busyAction &&
      !inputDirty && !store.pending && !store.failed && !imageCommit && !restoringBackup && !backgroundSave;
    if (reopening && store.tavern && idle()) {
      dialog.inert = true;
      try {
        await currentStore.assertCurrent();
      } catch {
        if (idle()) await initialize(false, false, 'tavern');
        return;
      } finally { dialog.inert = false; }
    }
    if (ready) refreshCatalog(false);
  }
  function toggleTheme() { if (!ready) return; state.settings.theme = state.settings.theme === 'night' ? 'day' : 'night'; root.dataset.theme = launcher.dataset.theme = state.settings.theme; themeButton.replaceChildren(windowIcon(state.settings.theme)); scheduleSave(); }
  function changeTab(value) {
    if (editing) return notify('请先保存或取消章节编辑。');
    if (tab === 'settings' && value !== tab) flushTavernInputs();
    tab = value; render(true); content.scrollTop = 0;
  }
  function renderNav() { nav.replaceChildren(...[['generate', '番外'], ['scripts', '剧本'], ['library', '故事'], ['themes', '美化'], ['settings', '设置']].map(([value, title]) => button(title, () => changeTab(value), { 'aria-current': value === tab ? 'page' : null, class: value === tab ? 'active' : '' }))); }
  function render(switching = false) {
    if (!ready) { renderStartup(); return; }
    fullscreen.exit(false);
    filterObserver.disconnect(); filterLayouts.clear();
    for (const menu of [...openDropdowns]) setDropdownOpen(menu, false);
    renderNav();
    const story = current();
    const signature = tab === 'generate' ? JSON.stringify([storyId, story?.updatedAt, story?.title, story?.chapters.length, chapterIndex, editing, Boolean(task), generationError, state.draft.mode]) : tab === 'themes' ? JSON.stringify([state.settings.proseTheme, state.settings.phoneTheme, state.settings.proseFontSize, state.settings.phoneFontSize, state.themes, state.settings.phoneAppearance, catalog.currentCharacter]) : '';
    let entry = panes.get(tab);
    if (!switching || !entry || entry.signature !== signature || !['generate','themes'].includes(tab)) {
      const page = tab === 'generate' ? generationPage() : tab === 'scripts' ? scriptsPage() : tab === 'library' ? libraryPage() : tab === 'themes' ? themesPage() : settingsPage();
      if (entry) entry.page.replaceWith(page); else content.append(page);
      entry = { page, signature }; panes.set(tab, entry);
    } else if (tab === 'generate') {
      const mode = state.draft.mode;
      entry.page.querySelector('.composer .properties')?.replaceWith(summary(mode, state.settings.words, state.settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme']));
    }
    for (const [name, item] of panes) item.page.hidden = name !== tab;
    applyReadOnly();
  }
  function applyReadOnly(){
    const locked=ready&&store.health.writable===false;
    protection.hidden=!locked;
    if(locked && store.tavern && !protection.children.length) protection.append('酒馆资料暂时只读 ',
      button('下载当前备份', () => {
        try { download(libraryBackup(state), '瞬息-酒馆资料.zip', 'application/zip'); }
        catch (error) { report(error); }
      }, {class:'text-button'}),
      button('重新读取', () => initialize(false, false, 'tavern'), {class:'text-button'}));
    if(locked&&!protection.children.length)protection.append(el('span',{},'资料完整性检查未通过，当前仅供阅读；保存、同步和完整备份已暂停。'),
      button('复制诊断',()=>copyLibraryDiagnostic(store.diagnostic()),{class:'text-button'}),
      button('重新检查',()=>initialize(),{class:'text-button'}),
      store.health.kind==='pending'||store.diagnostic?.().stages?.pending?button('恢复已保存资料',requestInterruptedRecovery,{class:'text-button'}):null,
      button('继续使用瞬息',()=>initialize(true),{class:'text-button'}));
    if(!locked)protection.replaceChildren();
    if(!locked)return;
    for(const control of shadow.querySelectorAll('input,textarea,select,button')){
      if(control.matches('.tabs button,.story-title,.chapter-buttons button,.reading-toggle,.library-protection button,.storage-diagnostic,textarea[readonly]')||['收起瞬息，生成继续','关闭'].includes(control.getAttribute('aria-label'))||['关闭','取消','复制'].includes(control.textContent.trim()))continue;
      control.disabled=true;
    }
  }
  function requestInterruptedRecovery(){
    let pop;
    const proceed=button('已关闭其他页面，恢复资料',async()=>{pop.close();await initialize(false,true);},{class:'primary'});
    pop=popup('恢复已保存资料',el('p',{},'请先关闭其他酒馆页面，再继续。将使用最近确认保存的资料，上次未完成的内容会另行保留；它可能尚未保存成功。'),[button('取消',()=>pop.close()),proceed]);
    // This action changes protection metadata, never edits a readonly story.
    proceed.disabled=false;
  }
  async function copyLibraryDiagnostic(diagnostic){
    const value=JSON.stringify({appVersion:VERSION,...diagnostic},null,2);
    try{await navigator.clipboard.writeText(value);notify('诊断信息已复制。');}
    catch{popup('手动复制诊断信息',el('textarea',{rows:10,value,readonly:true}));}
  }
  async function captureLegacyHtmlFilters(story) {
    if (story.snapshot?.htmlFiltersCaptured) return;
    // Old HTML did not save regex snapshots. An explicit edit/save captures only
    // its original named preset, never a different currently selected preset.
    const name = story.snapshot?.presetName;
    if (!name) return;
    const detail = await host.presetRegexDetail(name);
    const rules = htmlFilterRules(selectedRegexRules(detail, state.settings));
    for (const chapter of story.chapters) chapter.readingRegex = clone(rules);
    story.snapshot.htmlFiltersCaptured = true;
  }
  function makeReader(story, index = null, previewThemeId = null) {
    const mode = story.chapters[index]?.mode || story.mode;
    if (mode === 'html') {
      const chapter = story.chapters[index ?? 0], issue = htmlIssue(chapter?.content);
      if ((!chapter?.complete && cleanHtml(chapter?.content) === chapter?.content?.trim()) || issue) return el('div', { class: 'html-diagnostic' }, el('p', {}, issue || 'HTML 代码尚未标记完成，请编辑后保存。'), el('pre', { class: 'stream-output' }, chapter?.content || ''));
      return el('iframe', { class: 'reader-frame html-frame', title: `${story.title} HTML 作品`, sandbox: HTML_SANDBOX, referrerpolicy: 'no-referrer', allow: 'fullscreen', srcdoc: htmlDocument(chapter.content, chapter.readingRegex, story.snapshot, warnings => { for(const warning of warnings) if(!readingWarnings.has(warning)) { readingWarnings.add(warning); report(new Error(warning), 'HTML 过滤'); } }) });
    }
    const themeForChapter = ch => previewThemeId ? resolveTheme(state, ch.mode || story.mode, previewThemeId) : resolveChapterTheme(state, story, ch);
    const issues = [];
    const html = renderReader(story, themeForChapter(story.chapters[index ?? 0] || {}), index, themeForChapter, warnings => {
      for (const warning of warnings) if (!readingWarnings.has(warning)) { readingWarnings.add(warning); report(new Error(warning), '正文正则'); }
    }, { emptyNotice: false, onEmpty: (issue, number) => issues.push({ ...issue, chapter: number }) });
    const token = readerToken(html);
    const frame = el('iframe', { class: mode === 'phone' ? 'reader-frame phone-frame' : 'reader-frame prose-frame', title: story.title + '阅读区', sandbox: token ? 'allow-scripts allow-same-origin' : '', referrerpolicy: 'no-referrer' });
    if (token) readerTokens.set(frame, token);
    // This outer document contains only sanitized markup and our nonce-protected
    // bridge. Keeping its origin avoids Chromium nested opaque-frame blanking.
    // Every rule script remains in a separate allow-scripts-only opaque card.
    if (host.prepareReaderHtml) frame.srcdoc = host.prepareReaderHtml(html);
    else readerAssets.prepare(html).then(doc => { if (!disposed) frame.srcdoc = doc; });
    if (issues.length) {
      let raw = false;
      const rawText = issues.map(issue => originalProse(story.chapters[issue.chapter - 1])).join('\n\n');
      const rawView = el('pre', { class: 'raw-prose-view', hidden: true, tabindex: 0, role: 'region', 'aria-label': '原文阅读' }, rawText);
      const message = el('p', { role: 'status' }, issues[0].message);
      const toggle = button('直接阅读原文', () => {
        raw = !raw;
        rawView.hidden = !raw; frame.hidden = raw;
        message.textContent = raw ? '正在临时阅读原文，可能包含思考或标签；作品和规则未修改。' : issues[0].message;
        toggle.textContent = raw ? '返回原显示' : '直接阅读原文';
      }, { class: 'text-button' });
      const diagnostic = button('复制诊断信息', async () => {
        const value = proseDiagnosticText(issues, VERSION);
        try { await navigator.clipboard.writeText(value); notify('诊断信息已复制，不含故事正文和 API 密钥。'); }
        catch { popup('手动复制诊断信息', el('textarea', { rows: 12, value, readonly: true })); }
      }, { class: 'text-button' });
      return el('div', { class: 'reader-recovery' }, el('div', { class: 'prose-recovery' }, message, el('div', { class: 'actions' }, toggle, diagnostic)), frame, rawView);
    }
    return frame;
  }
  function summary(mode, words, themeId) {
    const s = state.settings;
    if (mode === 'html') return el('div', { class: 'properties html-properties' }, `最大回复 ${s.maxTokens} token`, el('span', {}, s.apiMode === 'main' ? '跟随主 API' : `独立 API${s.model ? ` · ${s.model}` : ''}`), el('span', {}, '作品自带样式'));
    return el('div', { class: 'properties' }, mode === 'phone' ? `目标 ${s.targetMessages} 条消息` : `目标 ${words} 字`, el('span', {}, s.apiMode === 'main' ? '跟随主 API' : `独立 API${s.model ? ` · ${s.model}` : ''}`), el('span', {}, `${mode === 'phone' ? '小手机' : '正文'} · ${resolveTheme(state, mode, themeId).name}`));
  }
  function chapterCount(story, chapter) {
    const mode = chapter.mode || story.mode;
    if (mode === 'html') return !htmlIssue(chapter.content) && (chapter.complete || cleanHtml(chapter.content)!==chapter.content.trim()) ? 'HTML · 代码已保存' : 'HTML · 代码未完整';
    let actual = '—'; try { actual = contentLength(chapter.content, mode, { character: story.snapshot?.character?.name, persona: story.snapshot?.persona?.name }); } catch { /* Keep malformed partial JSON editable. */ }
    const target = mode === 'phone' ? chapter.targetMessages : chapter.targetWords;
    const unit = mode === 'phone' ? '条' : '字';
    return Number.isFinite(Number(target)) && Number(target) > 0 ? `${actual}/${target}${unit}` : `${actual}${unit}`;
  }
  function generationPage() {
    const story = current(), page = el('section', { class: 'page generation-page' });
    const hasChapters = Boolean(story?.chapters.length), mode = state.draft.mode;
    if (preview && host.proseCases) page.append(el('details', { class: 'prose-recovery', open: true },
      el('summary', {}, '仅预览 · 空白正文模拟'), el('div', { class: 'actions' }, host.proseCases.map(item => button(item.label, () => {
        if (task || editing) return notify('请先结束生成或保存编辑。');
        const sample = item.create();
        state.stories = [sample, ...state.stories.filter(s => s.id !== sample.id)];
        storyId = sample.id; chapterIndex = 0; generationError = null; continuationOpen = false;
        scheduleSave(); render();
      }, { class: 'text-button' })))));
    const drafts = state.stories.filter(item => !item.saved && item.chapters.length && item.id !== story?.id);
    const resume = item => { storyId=item.id;chapterIndex=Math.max(0,item.chapters.length-1);continuationOpen=false;render(); };
    page.append(el('div', { class: 'page-heading' }, el('h1', {}, '番外'), el('div', { class: 'heading-actions' }, drafts.length ? button('返回草稿', () => {
      if(drafts.length===1)return resume(drafts[0]);
      let pop;pop=popup('返回草稿',el('div',{class:'choice-list'},drafts.map(item=>button(item.title,()=>{pop.close();resume(item);}))));
    }, {class:'text-button',disabled:Boolean(task)||editing}) : null, button('保存剧本', saveComposerScript, { class: 'text-button', disabled: editing }))));
    const promptInput = el('textarea', { rows: 3, value: state.draft.prompt, 'aria-label': '番外设定', placeholder: '想看看另一个世界的你们？写下这篇番外的设定与要求。', disabled: Boolean(task) || editing, onInput: e => { state.draft.prompt = e.target.value; scheduleDraft(); } });
    const modes = el('fieldset', { class: 'mode-choice', disabled: Boolean(task) || editing }, el('legend', {}, '生成模式'), ['prose', 'phone', 'html'].map(value => el('label', {}, el('input', { type: 'radio', name: 'story-mode', value, checked: mode === value, onChange: () => { state.draft.mode = value; scheduleDraft(); render(); } }), modeLabel(value))));
    const themeId = state.settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme'];
    page.append(el('div', { class: 'composer' }, promptInput, el('div', { class: 'composer-options' }, modes, summary(mode, state.settings.words, themeId), button(task ? '生成中…' : '生成番外', () => run(false), { class: 'primary', disabled: Boolean(task) || editing }))));
    page.append(el('div', { class: 'generation-feedback', 'aria-live': 'polite' }, generationError ? el('div', { class: 'generation-error', role: 'alert' }, el('strong', {}, `${generationError.stage} · ${generationError.code}`), el('p', {}, generationError.message), button('查看报错记录', () => changeTab('settings'), { class: 'text-button' })) : null));
    if (task) {
      page.append(el('div', { class: 'task-bar', role: 'status' }, task.stopping ? '正在停止并保存已收到的内容…' : '生成中 · 收起后继续', button(task.stopping ? '正在停止…' : '停止', stop, { class: 'outline', disabled: Boolean(task.stopping) })), el('pre', { class: 'stream-output', 'data-stream': true }, task.stream ? task.visiblePartial || '正在准备资料…' : '正在等待完整回复…'));
    }
    if (hasChapters) {
      chapterIndex = Math.min(chapterIndex, story.chapters.length - 1);
      let readingSurface;
      const expand = button('', () => fullscreen.enter(readingSurface, expand, story.chapters[chapterIndex].mode || story.mode), { class: 'reading-toggle reader-expand', 'aria-label': '全屏阅读', 'aria-expanded': 'false', title: '全屏阅读', disabled: Boolean(task) || editing, hidden: editing });
      expand.innerHTML = readingIcon();
      const chapter = story.chapters[chapterIndex], chapterMode = chapter.mode || story.mode;
      const chapterTarget = chapterMode === 'phone' ? chapter.targetMessages || state.settings.targetMessages : chapter.targetWords || state.settings.words;
      let canTopUp = false;
      if (chapterMode !== 'html' && chapterIndex === story.chapters.length - 1) {
        try { canTopUp = contentLength(chapter.content, chapterMode) < chapterTarget; } catch { /* Keep malformed partial content editable. */ }
      }
      if (story.branch) page.append(el('div', { class: 'branch-current' }, el('small', {}, branchLabel(story)), el('strong', {}, story.title)));
      page.append(el('div', { class: 'chapter-bar' }, el('div', { class: 'chapter-progress' }, el('span', { class: 'chapter-count muted', 'aria-live': 'polite' }, chapterCount(story, chapter)), canTopUp && !editing ? button('继续补足', () => run(false, true), { class: 'text-button', disabled: Boolean(task) }) : null), el('div', { class: 'chapter-tools' }, story.mode === 'html' ? null : el('div', { class: 'chapter-buttons', 'aria-label': '章节' }, story.chapters.map((ch, i) => button(String(i + 1), () => { if (editing) return notify('请先保存编辑。'); chapterIndex = i; render(); }, { 'aria-pressed': chapterIndex === i, class: chapterIndex === i ? 'selected' : '' }))), expand)));
      if (editing) {
        const phoneChapter = (story.chapters[chapterIndex].mode || story.mode) === 'phone';
        const titleInput = el('input', { value: state.editorDraft?.title ?? story.title, maxlength: 120, onInput: e => { state.editorDraft.title = e.target.value; scheduleDraft(); } });
        const editor = el('textarea', { rows: 14, value: editText, onInput: e => { editText = e.target.value; state.editorDraft.content = editText; scheduleDraft(); } });
        const complete = el('input', { type: 'checkbox', checked: state.editorDraft?.complete ?? story.chapters[chapterIndex].complete, onChange: e => { state.editorDraft.complete = e.target.checked; scheduleDraft(); } });
        const cancelEdit = button('取消', () => { editing = false; state.editorDraft = null; scheduleSave(); render(); });
        const saveEdit = button('保存编辑', () => action(async () => {
          for (const control of [titleInput, editor, complete, saveEdit, cancelEdit]) control.disabled = true;
          saveEdit.textContent = '保存中…';
          try {
          if (!editText.trim()) throw new Error('章节内容不能为空。');
          const editedBody = story.mode === 'html' ? editText : splitSummaryReply(editText).body;
          if (!editedBody.trim()) throw new Error('章节正文不能为空；摘要不能代替正文。');
          if (story.mode === 'html') { await captureLegacyHtmlFilters(story); if (complete.checked && htmlIssue(editText)) throw new Error(htmlIssue(editText)); story.chapters[chapterIndex].sourceContent=editText; }
          const phoneEdit = phoneChapter ? savePhoneEdit(story.chapters[chapterIndex], editText, state.settings.stickers, { character: story.snapshot?.character?.name, persona: story.snapshot?.persona?.name }) : null;
          if (!phoneChapter && story.mode !== 'html') story.chapters[chapterIndex].sourceContent = editedBody !== editText ? editText : '';
          const size = complete.checked ? phoneEdit ? phoneEdit.messages.length : contentLength(editedBody, story.chapters[chapterIndex].mode || story.mode) : 0;
          if (!phoneChapter) story.title = titleInput.value.trim() || story.title; story.chapters[chapterIndex].content = story.mode==='html' ? cleanHtml(editText)||editText : editedBody; story.chapters[chapterIndex].complete = complete.checked;
          story.chapters[chapterIndex][(story.chapters[chapterIndex].mode || story.mode) === 'phone' ? 'messageCount' : 'wordCount'] = size;
          invalidateSummaries(story, chapterIndex);
          story.updatedAt = Date.now(); await persist({ editorDraft: null }); editing = false; render(); notify(story.mode === 'html' ? 'HTML 编辑已保存。' : '编辑已保存，后续续写会使用修改后的内容。');
          } finally {
            for (const control of [titleInput, editor, complete, saveEdit, cancelEdit]) control.disabled = false;
            saveEdit.textContent = '保存编辑'; if (!store.health.writable) applyReadOnly();
          }
        }), { class: 'primary' });
        page.append(phoneChapter ? null : label('标题', titleInput), label(story.mode === 'html' ? 'HTML 源代码' : (story.chapters[chapterIndex].mode || story.mode) === 'phone' ? '小手机消息' : '章节内容', editor, phoneChapter ? '每行一条，如 [char|23:48|你好]；特殊消息保留类型与对应字段。' : ''), el('label', { class: 'check-row' }, complete, story.mode === 'html' ? '页面代码完整' : '这一节已完成'), el('div', { class: 'actions' }, saveEdit, cancelEdit));
      } else {
        const collapse = button('', () => fullscreen.exit(), { class: 'reading-toggle reader-collapse', 'aria-label': '退出全屏阅读', title: '退出全屏阅读' });
        collapse.innerHTML = readingIcon(true);
        readingSurface = el('div', { class: 'reading-surface' }, makeReader(story, chapterIndex), collapse);
        page.append(readingSurface, el('div', { class: 'actions reader-actions' },
          button('编辑', () => { editing = true; const chapter = story.chapters[chapterIndex]; editText = editablePhoneText(chapter); state.editorDraft = { storyId: story.id, chapterId: chapter.id, content: editText, title: story.title, complete: chapter.complete }; scheduleSave(); render(); }, { disabled: Boolean(task) }),
          button('复制', () => copyStory(story)), button('保存', () => organize(story), { disabled: Boolean(task) }),
          button('删除', () => deleteStory(story), { disabled: Boolean(task) })));
      }
      if (!editing && story.mode !== 'html') {
        let continuation;
        const toggle = button('续写本篇', () => {
          continuationOpen = !continuationOpen;
          toggle.setAttribute('aria-expanded', String(continuationOpen)); continuation.hidden = !continuationOpen;
        }, { class: 'section-toggle', 'aria-expanded': continuationOpen });
        toggle.append(chevron());
        page.append(el('div', { class: 'continuation-tools' }, toggle,
          button('剧情分支', () => showBranches(story, chapterIndex), { class: 'outline', disabled: Boolean(task) })));
        {
          const input = el('textarea', { rows: 3, value: story.continuationDraft || '', placeholder: '想让接下来发生什么？也可以填写台词、动作或文风要求。', disabled: Boolean(task), onInput: e => { story.continuationDraft = e.target.value; scheduleDraft(); } });
          continuation = el('div', { class: 'continuation', hidden: !continuationOpen }, el('p', { class: 'muted' }, `${story.branch ? story.title + ' · ' : ''}接续第 ${story.chapters.length} 节，生成第 ${story.chapters.length + 1} 节`),
            label('续写要求（选填）', input, '留空则根据上文自然续写'),
            el('div', { class: 'submit-row' }, el('fieldset', { class: 'mode-choice', disabled: Boolean(task) }, el('legend', {}, '续写模式'), ['prose','phone'].map(value => el('label', {}, el('input', { type: 'radio', name: 'continuation-mode', value, checked: (story.continuationMode || story.mode) === value, onChange: () => { story.continuationMode = value; scheduleDraft(); } }), value === 'prose' ? '正文' : '小手机'))), button(task ? '生成中…' : '开始续写', () => run(true), { class: 'primary', disabled: Boolean(task) })));
          page.append(continuation);
        }
      }
    } else if (!task && story) page.append(el('div', { class: 'empty-state' }, el('h2', {}, story.title || '番外'), el('p', {}, '这篇番外暂无章节。'), button('删除整篇', () => deleteStory(story))));
    else if (!task) page.append(el('div', { class: 'empty-state' }, el('h2', {}, '故事从这里开始'), el('p', {}, '写下另一种相遇。正文、小手机与 HTML，由你选择。')));
    return page;
  }
  const branchLabel = story => story.branch?.through ? `从第 ${story.branch.through} 节分出` : '原线';
  function showBranches(source, index) {
    if (task || editing || busyAction) return;
    const family = branchesOf(state.stories, source);
    const name = el('input', { maxlength: 120, value: branchTitle(family, source) });
    const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
    let pop, saving = false;
    function openRoute(story) {
      pop.close();
      storyId = story.id; chapterIndex = Math.max(0, story.chapters.length - 1);
      generationError = null; continuationOpen = true; render();
      panes.get('generate')?.page.querySelector('.continuation')?.scrollIntoView({ block: 'nearest' });
    }
    const create = button('创建并续写', () => action(async () => {
      saving = true; pop.inert = true; error.hidden = true; create.textContent = '保存中…';
      try {
        if (backgroundSave) await backgroundSave;
        while (imageCommit) await imageCommit;
        if (disposed || !ready || task || editing || restoringBackup || sync?.running || current() !== source) throw Error('资料正在变化，请稍后重新打开分支。');
        const stories = forkStory(state.stories, source, index, name.value);
        await persist({ stories });
        if (!disposed) openRoute(stories[0]);
      } catch (failure) {
        error.textContent = failure.message; error.hidden = false;
      } finally {
        saving = false; pop.inert = false; create.textContent = '创建并续写';
      }
    }), { class: 'primary', disabled: !source.chapters[index].complete });
    pop = popup('剧情分支', el('div', { class: 'branch-body' },
      el('div', { class: 'choice-list' }, family.map(item => button([
        el('strong', {}, item.title),
        el('small', {}, `${item === source ? '当前 · ' : ''}${branchLabel(item)} · 共 ${item.chapters.length} 节`),
      ], () => openRoute(item), { disabled: item === source, 'aria-current': item === source }))),
      el('strong', {}, `从第 ${index + 1} 节末尾分出`),
      source.chapters[index].complete ? [
        label('分支标题', name),
        el('small', {}, '两条路线都会收藏到「故事」。新分支保留前文、本节和对应总结，之后独立保存。点「开始续写」才会生成。'),
      ] : el('small', {}, '本节还未完成，请先完成本节或选择前面的章节。'), error),
      [button('取消', () => pop.close()), create], 'branch-popup');
    pop.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  }
  async function run(continuing, toppingUp = false) {
    if (!ready || disposed || !store.health.writable || task || editing) return;
    const settings = clone(state.settings), previousStory = continuing || toppingUp ? current() : null;
    const unfinished = toppingUp ? previousStory?.chapters.at(-1) : null;
    if (toppingUp && !unfinished) return;
    if (unfinished) { settings.stickers = [...new Map([...settings.stickers, ...(unfinished.stickerSnapshot || [])].map(item => [item.name, item])).values()]; settings.words = unfinished.targetWords || settings.words; settings.targetMessages = unfinished.targetMessages || settings.targetMessages; }
    const mode = unfinished ? unfinished.mode || previousStory.mode : continuing ? previousStory?.continuationMode || previousStory?.mode : state.draft.mode;
    const prompt = previousStory ? previousStory.prompt : state.draft.prompt;
    if (!prompt.trim()) return notify('请先填写番外内容。', true);
    if (continuing && (!previousStory?.chapters.length || previousStory.mode === 'html' || mode === 'html')) return;
    if (continuing && previousStory.chapters.at(-1).complete === false) return notify('请先编辑并标记最后一节完成，或删除未完成章节，再继续续写。', true);
    const controller = new AbortController();
    if (settings.generationSound !== false) finishedSound.prepare();
    let readingTheme = null;
    generationError = null;
    const appearance = mode === 'phone' ? phoneAppearance(unfinished ? unfinished.phoneAppearance : settings.phoneAppearance) : undefined;
    const generation = { controller, partial: unfinished?.content || '', stream: settings.stream !== false, story: previousStory, instruction: unfinished?.instruction || (continuing ? previousStory.continuationDraft || '' : ''), conflict: false, appended: false, stage: '读取资料' };
    task = generation; launcher.classList.remove('complete'); launcher.classList.add('busy'); render();
    // A late opt-out also covers retries, top-ups and the title request.
    host.canInjectMemory = () => state.settings.autoInjectMemory !== false;
    host.onMainConflict = () => { generation.conflict = true; controller.abort(); };
    try {
      if (store.tavern) await store.assertCurrent({ allowPendingSave: true });
      const operationPreset = host.presetForOperation(settings, previousStory?.snapshot?.characterIndex);
      if (!previousStory && host.characterSources) {
        const detail = await host.characterSources(); syncCharacterBooks(state.settings, detail);
        settings.books = [...state.settings.books]; settings.bookCharacter = detail.key;
      }
      if (!store.tavern) await persist();
      readingTheme = mode === 'html' ? null : captureReadingTheme(resolveTheme(state, mode, settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme']), mode);
      if (readingTheme && !preview) readerAssets.prepare(renderReader(sampleStory(mode), readingTheme, 0)).catch(() => {});
      const snapshot = previousStory?.snapshot ? { ...previousStory.snapshot, ...operationPreset } : await host.snapshot(settings, operationPreset);
      generation.readingRegex = unfinished?.readingRegex || [];
      if ((mode === 'prose' || mode === 'html') && !unfinished) {
        try { generation.readingRegex = selectedRegexRules(await host.presetRegexDetail(operationPreset.presetName || '__none__'), settings); if (mode === 'html') snapshot.htmlFiltersCaptured = true; }
        catch (error) { report(error, '读取预设正则'); }
        if (mode === 'prose' && snapshot.characterKey) generation.readingRegex.push(...selectedRegexRules({ key:snapshot.characterKey, rules:snapshot.characterRegex || [] }, settings, 'regexCharacters')); 
      }
      if (mode === 'html') { generation.readingRegex = htmlFilterRules(generation.readingRegex); }
      const needsTitle = mode !== 'phone' && !previousStory?.branch && (previousStory?.title === '未命名番外' || !(previousStory?.chapters || []).some(ch => (ch.mode || previousStory.mode) === 'prose'));
      if (unfinished?.readingTheme) settings.phoneTheme = unfinished.readingTheme.id;
      if (controller.signal.aborted) throw new DOMException('已停止', 'AbortError');
      const onPhase = message => { generation.stage = message.includes('总结') ? '剧情总结' : message.includes('补') ? '自动补写' : '生成'; status.textContent = message; };
      const referenceStory = unfinished ? { ...previousStory, chapters: previousStory.chapters.slice(0, -1) } : previousStory;
      if (!generation.story) {
        generation.story = newStory({ title: mode === 'phone' ? '小手机 · ' + (snapshot.character?.name || '角色') + ' · ' + new Date().toLocaleString('zh-CN') : '未命名番外', prompt, mode, themeId: mode === 'html' ? '' : settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme'], snapshot });
        state.stories.unshift(generation.story); storyId = generation.story.id;
      }
      if (!store.tavern) await persist();
      render();
      generation.stage = '生成';
      const result = await generateChapter({ host, settings, snapshot, story: referenceStory, initialContent: unfinished?.content || '', manualTopUp: toppingUp, prompt, mode, instruction: generation.instruction, signal: controller.signal, onPhase, onSource: source => { const initial = unfinished?.sourceContent || unfinished?.content; generation.sourceContent = [initial ? mode === 'phone' ? phoneSourceBlock(initial) : initial : '', source].filter(Boolean).join('\n\n'); }, onWarnings: warnings => { for (const warning of warnings) if (mode === 'phone' && /^(本次有|本次回复)/.test(warning) && !generation.warnings?.has(warning)) { (generation.warnings ||= new Set()).add(warning); report(new Error(warning), '消息整理'); } }, onTitle: title => { if (needsTitle) { generation.story.title = title; if (!store.tavern) scheduleSave(); } }, onChunk: content => {
        generation.partial = content;
        if (generation.stream) {
          generation.visiblePartial = mode === 'prose' ? transformProse(content, generation.readingRegex, snapshot).parts.map(p => p.html ? p.text.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<[^>]*>/g, '') : p.text).join('') : mode === 'phone' ? serializePhone(parsePhoneReport(content, { character: snapshot.character?.name, persona: snapshot.persona?.name }).messages) : cleanHtml(content, generation.readingRegex, snapshot);
          const output = shadow.querySelector('[data-stream]'); if (output) output.textContent = generation.visiblePartial;
        }
        status.textContent = mode === 'phone' ? `${generation.stage}中 · 正在接收手机消息 · 可以收起窗口` : `${generation.stage}中 · 已收到 ${content.length} 字符 · 可以收起窗口`;
      } });
      if (controller.signal.aborted) throw new DOMException('已停止', 'AbortError');
      if (unfinished) { Object.assign(unfinished, result, { sourceContent: generation.sourceContent || unfinished.sourceContent }); invalidateSummaries(generation.story, generation.story.chapters.length - 1); generation.story.updatedAt = Date.now(); }
      else appendChapter(generation.story, { ...result, readingRegex: generation.readingRegex, instruction: generation.instruction, mode, phoneAppearance: appearance, themeId: readingTheme?.id || '', readingTheme, readingFontSize: settings[mode + 'FontSize'] });
      if (result.content.trim()) generation.story.summaries.push(...(result.summaries || []));
      generation.appended = true;
      if (result.title && needsTitle) generation.story.title = result.title;
      chapterIndex = generation.story.chapters.length - 1; generation.stage = '保存资料'; await persist();
      generation.stage = '生成';
      if (mode !== 'html' && !result.content.trim()) report(Object.assign(new Error('本次未收到正文，原始回复已保存；没有追加摘要请求。'), { code: 'EMPTY_BODY' }), '正文生成');
      for (const warning of result.summaryWarnings || []) report(Object.assign(new Error('本节正文已保存；' + warning + '。后续可继续续写，不会单独重试摘要。'), { code: 'SUMMARY_MISSING' }), '剧情摘要');
      if (mode !== 'html' && result.complete === false) {
        clearTimeout(noticeTimer); status.textContent = '';
        return;
      }
      if (needsTitle && !result.title) {
        onPhase('正在拟定标题…');
        try { generation.story.title = await generateTitle({ host, settings, snapshot, prompt, content: result.content, signal: controller.signal }); await persist(); } catch (error) { if (controller.signal.aborted) throw error; report(error, '标题生成'); }
      }
      if (controller.signal.aborted || disposed) throw new DOMException('已停止', 'AbortError');
      if (result.complete !== false && state.settings.generationSound !== false) void finishedSound.play();
      unread = !dialog.open; launcher.querySelector('.unread').hidden = !unread;
      launcher.classList.add('complete'); setTimeout(() => launcher.classList.remove('complete'), 3000);
      if (mode === 'html') { clearTimeout(noticeTimer); status.textContent = ''; }
      else notify(`本节已生成 · ${result.actual}${result.unit}${result.rounds ? ` · 自动补写 ${result.rounds} 轮` : ''}`);
    } catch (error) {
      if (controller.signal.aborted) await new Promise(resolve=>setTimeout(resolve,0));
      if (generation.stage !== '读取资料' && !generation.appended && generation.story && (generation.partial.trim() || generation.sourceContent?.trim())) {
        const retainedContent = generation.partial || (mode === 'html' ? generation.sourceContent : splitSummaryReply(generation.sourceContent).body);
        try { if (unfinished) { unfinished.content = retainedContent; unfinished.sourceContent = generation.sourceContent || unfinished.sourceContent; if (mode === 'phone') unfinished.stickerSnapshot = captureStickerSnapshot(unfinished.content, settings.stickers, { character: generation.story.snapshot?.character?.name, persona: generation.story.snapshot?.persona?.name }); unfinished.complete = false; invalidateSummaries(generation.story, generation.story.chapters.length - 1); generation.story.updatedAt = Date.now(); } else appendChapter(generation.story, { content: retainedContent, sourceContent: generation.sourceContent, stickerSnapshot: mode === 'phone' ? captureStickerSnapshot(retainedContent, settings.stickers, { character: generation.story.snapshot?.character?.name, persona: generation.story.snapshot?.persona?.name }) : [], readingRegex: generation.readingRegex, instruction: generation.instruction, complete: false, mode, phoneAppearance: appearance, targetWords: mode === 'prose' ? settings.words : 0, targetMessages: mode === 'phone' ? settings.targetMessages : 0, themeId: readingTheme?.id || '', readingTheme, readingFontSize: settings[mode + 'FontSize'] }); chapterIndex = generation.story.chapters.length - 1; await persist(); }
        catch (saveError) { report(saveError, '保存资料'); }
      }
      if (!continuing && generation.story && generation.story.chapters.length === 0) {
        state.stories = state.stories.filter(s => s.id !== generation.story.id);
        storyId = null;
        await persist().catch(error => report(error, '保存'));
      }
      if (store.tavern && store.failed) refreshTrialStatus();
      else if (controller.signal.aborted) notify(mode === 'html' ? 'HTML 生成已停止。已收到的代码已保留，可编辑补全或重新生成。' : generation.appended ? '已停止，本节已保存。' : generation.conflict ? '正文开始生成，已停止跟随模式的番外；已收到的内容保留为草稿。' : '已停止。收到的内容已保留；请编辑并标记本节完成后再续写。');
      else report(error, generation.stage);
    } finally { task = null; host.canInjectMemory = null; host.onMainConflict = null; launcher.classList.remove('busy'); render(); }
  }
  function stop() {
    if(!task||task.stopping)return;
    task.stopping=true;
    const bar=shadow.querySelector('.task-bar');
    if(bar){bar.firstChild.textContent='正在停止并保存已收到的内容…';const control=bar.querySelector('button');control.disabled=true;control.textContent='正在停止…';}
    task.controller.abort();
  }
  function popup(title, body, footer = [], className = '') {
    const pop = el('dialog', { class: `popup ${className}`, 'aria-label': title });
    pop.append(el('div', { class: 'popup-heading' }, el('h2', {}, title), button('×', () => pop.close(), { class: 'icon-button', 'aria-label': '关闭' })), body, el('div', { class: 'actions' }, footer));
    shadow.append(pop); pop.addEventListener('close', () => { for (const menu of [...openDropdowns]) if (pop.contains(menu)) setDropdownOpen(menu, false); pop.remove(); }, { once: true }); pop.showModal(); applyReadOnly(); return pop;
  }
  function ask(title, initial, submit) {
    const input = el('input', { value: initial, maxlength: 120 });
    const error = el('p', {class:'form-error',role:'alert',hidden:true});
    let pop; pop = popup(title, el('div',{},label(title,input),error), [button('取消', () => pop.close()), button('保存', () => action(async () => { try { await submit(input.value.trim()); pop.close(); render(); } catch (e) { error.hidden=false; error.textContent=e.message; report(e,title); } }), { class: 'primary' })]);
    input.focus();
  }
  function confirm(title, message, submit) {
    if (store.tavern && (title.startsWith('删除') || title === '恢复备份')) message += ' 此操作将影响同账号的酒馆资料。';
    let pop, saving = false;
    const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
    pop = popup(title, el('div', {}, el('p', {}, message), error), [button('取消', () => pop.close()), button('确认', () => action(async () => {
      saving = true; pop.inert = true; error.hidden = true;
      const control = pop.querySelector('.actions .primary');
      const removing = title.startsWith('删除');
      try {
        if (removing) {
          control.textContent = '删除中…';
          await new Promise(resolve => setTimeout(resolve, 32));
        }
        await submit(); pop.close(); render();
      }
      catch (failure) { error.textContent = failure.message; error.hidden = false; report(failure, title); }
      finally { saving = false; pop.inert = false; if (removing) control.textContent = '确认'; }
    }), { class: 'primary' })]);
    pop.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  }
  async function commitLibrary(build) {
    if (task || editing) throw new Error('请先结束生成或保存章节编辑。');
    if (!store.tavern) await persist();
    if (backgroundSave) await backgroundSave;
    while (imageCommit) await imageCommit;
    if (task || editing) throw new Error('请先结束生成或保存章节编辑。');
    await persist(build(state));
  }
  function tagEditor(scope, input) {
    const panel = el('div', { id: id(), class: 'dropdown-panel source-menu', hidden: true, role: 'group', 'aria-label': '已有标签选项' });
    input.classList.add('dropdown-trigger'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-controls', panel.id);
    let restoringFocus = false;
    const menu = el('div', { class: 'source-dropdown tag-picker', 'data-open': 'false', onKeydown: e => {
      if (e.key === 'Escape' && menu.dataset.open === 'true') {
        e.preventDefault(); e.stopPropagation(); setDropdownOpen(menu, false);
        restoringFocus = true; input.focus(); restoringFocus = false;
      }
      if (e.key === 'ArrowDown' && e.target === input) { e.preventDefault(); open(); search.focus(); }
    } }, label('标签', input), panel);
    const open = () => {
      if (restoringFocus) return;
      for (const other of [...openDropdowns]) if (other !== menu) setDropdownOpen(other, false);
      setDropdownOpen(menu, true);
    };
    input.addEventListener('focus', open); input.addEventListener('click', open);
    const list = el('div', { class: 'tag-options', 'aria-label': '已有标签' }), chips = new Map();
    const sync = () => {
      const selected = new Set(parseTags(input.value));
      for (const [name, chip] of chips) { chip.setAttribute('aria-pressed', String(selected.has(name))); chip.classList.toggle('selected', selected.has(name)); }
    };
    const search = el('input', { type: 'search', placeholder: '搜索标签', 'aria-label': '搜索已有标签', onInput: () => draw() });
    const draw = () => {
      const names = tagNames(state, scope), query = search.value.trim().toLocaleLowerCase(); chips.clear();
      list.replaceChildren(...names.filter(name => name.toLocaleLowerCase().includes(query)).map(name => {
        const chip = button(name, () => {
          const selected = parseTags(input.value), has = selected.includes(name);
          if (!has && selected.length >= 100) return notify('每份作品最多添加 100 个标签。', true);
          input.value = (has ? selected.filter(t => t !== name) : [...selected, name]).join('，');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }, { class: 'tag-chip', 'aria-pressed': false }); chips.set(name, chip); return chip;
      }));
      if (!chips.size) list.append(el('small', {}, names.length ? '没有匹配标签，可更换关键词或直接输入新标签。' : '暂无已有标签，可直接输入新标签。'));
      sync();
    };
    input.addEventListener('input', sync); panel.append(search, list); draw();
    return el('div', { class: 'tag-editor' }, menu);
  }
  function libraryItems(scope) { return scope === 'stories' ? filterStories(state, { category, tag, query }) : filterScripts(state, { tag: scriptTag, query: scriptQuery }); }
  function clearSelection(scope) { selections[scope].ids.clear(); updateSelection(scope); }
  function updateSelection(scope) {
    const selection = selections[scope], allowed = new Set(libraryItems(scope).map(item => item.id));
    for (const key of selection.ids) if (!allowed.has(key)) selection.ids.delete(key);
    const count = shadow.querySelector(`[data-selection-count="${scope}"]`), remove = shadow.querySelector(`[data-selection-delete="${scope}"]`);
    if (count) count.textContent = `已选 ${selection.ids.size} 项`;
    if (remove) remove.disabled = !selection.ids.size || Boolean(task) || editing;
    const all = shadow.querySelector(`[data-selection-all="${scope}"]`);
    if (all) { all.textContent = allowed.size && [...allowed].every(key => selection.ids.has(key)) ? '取消全选' : '全选'; all.disabled = !allowed.size || Boolean(task) || editing; }
  }
  function selectionToggle(scope) { return button(selections[scope].active ? '取消多选' : '多选', () => { selections[scope].active = !selections[scope].active; clearSelection(scope); render(); }, { class: 'text-button', disabled: Boolean(task) || editing }); }
  function selectionCheckbox(scope, item) { return selections[scope].active ? el('input', { class: 'library-select', type: 'checkbox', value: item.id, 'data-selection-scope': scope, 'aria-label': '选择' + item.title, checked: selections[scope].ids.has(item.id), onChange: e => { e.target.checked ? selections[scope].ids.add(item.id) : selections[scope].ids.delete(item.id); updateSelection(scope); } }) : null; }
  function selectionBar(scope) {
    if (!selections[scope].active) return null;
    updateSelection(scope);
    const selection = selections[scope];
    const ids = libraryItems(scope).map(item => item.id), allSelected = ids.length > 0 && ids.every(key => selection.ids.has(key));
    return el('div', { class: 'selection-bar' }, button(allSelected ? '取消全选' : '全选', () => {
      const visible = libraryItems(scope).map(item => item.id);
      selection.ids = visible.length && visible.every(key => selection.ids.has(key)) ? new Set() : new Set(visible);
      for (const check of shadow.querySelectorAll(`.library-select[data-selection-scope="${scope}"]`)) check.checked = selection.ids.has(check.value);
      updateSelection(scope);
    }, { 'data-selection-all': scope, disabled: !ids.length || Boolean(task) || editing }), el('span', { 'data-selection-count': scope, role: 'status' }, `已选 ${selection.ids.size} 项`), button('删除选中', () => {
      updateSelection(scope);
      const ids = [...selection.ids]; if (!ids.length) return;
      confirm(scope === 'stories' ? '删除选中故事' : '删除选中剧本', `确认删除选中的 ${ids.length} 项${scope === 'stories' ? '及其全部章节' : '？已生成故事不受影响'}${scope === 'stories' ? '？' : ''}`, async () => {
        await commitLibrary(currentState => deleteCollectionPatch(currentState, scope, ids, libraryItems(scope).map(item => item.id)));
        if (scope === 'stories' && ids.includes(storyId) && !current()) { storyId = null; chapterIndex = 0; }
        selection.active = false; clearSelection(scope);
      });
    }, { class: 'text-button', 'data-selection-delete': scope, disabled: !selection.ids.size || Boolean(task) || editing }));
  }
  function manageTaxonomy(scope) {
    if (task || editing) return notify('请先结束生成或保存章节编辑。', true);
    const isCategory = scope === 'categories', title = isCategory ? '分类' : '标签', selected = new Set();
    const body = el('div', { class: 'choice-list taxonomy-list' }); let pop;
    const rows = () => isCategory ? state.categories : tagNames(state, scope).map(name => ({ id: name, name }));
    const reopen = () => setTimeout(() => manageTaxonomy(scope), 0);
    const rename = row => {
      pop.close(); ask('重命名' + title, row.name, async name => {
        await commitLibrary(s => isCategory ? categoryPatch(s, 'rename', [row.id], name) : tagPatch(s, scope, 'rename', [row.id], name));
        if (!isCategory) { if (scope === 'stories' && tag === row.name) tag = name; if (scope === 'scripts' && scriptTag === row.name) scriptTag = name; }
        clearSelection(isCategory ? 'stories' : scope); reopen();
      });
    };
    const remove = button('删除选中', () => {
      const ids = [...selected];
      confirm('删除' + title, `删除选中的 ${ids.length} 个${title}？只解除关联，作品会保留。`, async () => {
        await commitLibrary(s => isCategory ? categoryPatch(s, 'delete', ids) : tagPatch(s, scope, 'delete', ids));
        clearSelection(isCategory ? 'stories' : scope); pop.close(); reopen();
      });
    }, { disabled: true });
    const draw = () => { body.replaceChildren(...rows().map(row => el('div', { class: 'manage-row' }, el('input', { type: 'checkbox', 'aria-label': '选择' + row.name, checked: selected.has(row.id), onChange: e => { e.target.checked ? selected.add(row.id) : selected.delete(row.id); remove.disabled = !selected.size; } }), el('span', {}, row.name), button('改名', () => rename(row))))); };
    draw();
    pop = popup('管理' + title, body, [button('新建' + title, () => {
      pop.close(); ask('新建' + title, '', async name => { await commitLibrary(s => isCategory ? categoryPatch(s, 'create', [], name, id()) : tagPatch(s, scope, 'create', [name])); reopen(); });
    }), button('全选', () => { for (const row of rows()) selected.add(row.id); draw(); remove.disabled = !selected.size; }), remove, button('关闭', () => pop.close())]);
  }
  function organize(story) {
    let selectedIndex = story.id === storyId ? Math.min(chapterIndex, story.chapters.length - 1) : 0;
    let single = false, suggestedTitle = story.title;
    const titleForSelection = () => {
      if (!single) return story.title;
      const suffix = ' · 第 ' + (selectedIndex + 1) + ' 节';
      return story.title.slice(0, 120 - suffix.length) + suffix;
    };
    const title = el('input', { value: story.title, maxlength: 120 });
    const refreshTitle = () => {
      const next = titleForSelection();
      if (!title.value.trim() || title.value === suggestedTitle) title.value = next;
      suggestedTitle = next;
    };
    let range = null;
    if (story.chapters.length > 1) {
      const chapterSelect = el('select', { 'aria-label': '选择章节', onChange: e => { selectedIndex = Number(e.target.value); refreshTitle(); } },
        story.chapters.map((ch, i) => el('option', { value: i }, '第 ' + (i + 1) + ' 节 · ' + modeLabel(ch.mode || story.mode))));
      chapterSelect.value = String(selectedIndex); chapterSelect.hidden = true;
      const scope = el('select', { 'aria-label': '保存范围', onChange: e => { single = e.target.value === 'single'; chapterSelect.hidden = !single; refreshTitle(); } },
        el('option', { value: 'all' }, '整篇'), el('option', { value: 'single' }, '单独一节'));
      range = el('div', { class: 'field' }, el('span', { class: 'field-label' }, '保存范围'), el('div', { class: 'save-range' }, scope, chapterSelect));
    }
    const tags = el('input', { value: story.tags.join('，'), placeholder: '用逗号分隔，如：现代，甜，已完结' });
    const lastCategories = (state.settings.lastStoryCategoryIds || []).filter(key => state.categories.some(c => c.id === key));
    const initialCategories = enabled => !story.saved && enabled && state.settings.lastStoryCategoryIds ? lastCategories : story.categoryIds;
    let categorySet = new Set(initialCategories(state.settings.useLastStoryCategories)), categoriesEdited = false;
    const remember = el('input', { type: 'checkbox', checked: state.settings.useLastStoryCategories === true, onChange: () => {
      if (!categoriesEdited) categorySet = new Set(initialCategories(remember.checked));
      paintCategories();
    } });
    const names = () => state.categories.filter(c => categorySet.has(c.id)).map(c => c.name).join('、') || '未分类';
    const choices = dropdown('分类（多选）', names(), 'category-dropdown');
    const optionList = el('div', { class: 'category-options' });
    const empty = el('small', {}, '未选择分类时保存到未分类。');
    const search = el('input', { type:'search', placeholder:'搜索分类', 'aria-label':'搜索保存分类', onInput:() => paintCategories() });
    const paintCategories = () => {
      const query = search.value.trim().toLocaleLowerCase();
      const visible = state.categories.filter(c => c.name.toLocaleLowerCase().includes(query));
      optionList.replaceChildren(...visible.map(c => choiceRow(el('input', { type:'checkbox', checked:categorySet.has(c.id), 'aria-label':'归入' + c.name, onChange:e => {
        categoriesEdited = true;
        if (e.target.checked) categorySet.add(c.id); else categorySet.delete(c.id);
        choices.caption.textContent = names(); choices.caption.title = names();
      } }), c.name)));
      empty.hidden = visible.length > 0; empty.textContent = state.categories.length ? '没有匹配的分类。' : '未选择分类时保存到未分类。';
      choices.caption.textContent = names(); choices.caption.title = names();
    };
    choices.panel.append(search, optionList, el('div', {class:'category-create-row'}, empty, button('新建分类', () => addCategory(created => {
      categoriesEdited = true; categorySet.add(created.id); search.value = ''; paintCategories(); setDropdownOpen(choices.menu, true);
    }), {class:'text-button'})));
    paintCategories();
    let pop,saving=false;
    const selectedStory = () => single ? singleChapterStory(story, selectedIndex, title.value.trim() || suggestedTitle) : { ...story, title: title.value.trim() || suggestedTitle };
    const saveStory=button('保存',()=>action(async()=>{
      const updated={...selectedStory(),tags:parseTags(tags.value),categoryIds:[...categorySet],saved:true,updatedAt:Date.now()};
      const controls=[...pop.querySelectorAll('input,textarea,select,button')].map(control=>[control,control.disabled]);
      saving=true;for(const [control] of controls)control.disabled=true;saveStory.textContent='保存中…';
      try{
        await new Promise(resolve=>setTimeout(resolve,0));
        await commitLibrary(s => ({
          stories: single ? [updated, ...s.stories] : s.stories.map(item => item.id === updated.id ? updated : item),
          settings: { ...catalogSettings(s, 'stories', updated.tags), useLastStoryCategories: remember.checked, lastStoryCategoryIds: updated.categoryIds.slice() }
        }));
        const titleChanged=updated.title!==story.title;
        if (!single) { Object.assign(story,updated);state.stories=state.stories.map(item=>item.id===story.id?story:item); }
        pop.close();
        // Collection metadata does not change the reading document. Keep its
        // connected iframe, scroll and scripts unless the title actually changed.
        if(tab!=='generate'||storyId!==story.id||(!single && titleChanged))render();
        notify('已保存到收藏。');
      }finally{saving=false;for(const [control,disabled] of controls)control.disabled=disabled;saveStory.textContent='保存';if(!store.health.writable)applyReadOnly();}
    }),{class:'primary'});
    const categoryHeader = el('div', { class: 'save-category-heading' }, el('span', { class: 'field-label' }, '分类'),
      el('label', { class: 'check-row' }, remember, '使用上次分类'));
    pop = popup('保存番外', el('div', {}, range, label(story.chapters.every(ch => (ch.mode || story.mode) === 'phone') ? '收藏名称' : '标题', title), el('div', { class: 'field' }, categoryHeader, choices.menu), tagEditor('stories', tags)), [button('取消', () => pop.close()),saveStory]);
    pop.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
    const exportButton = button('导出', () => exportStory(selectedStory()), { class: 'text-button save-story-export', disabled: !story.chapters.length });
    const heading = pop.querySelector('.popup-heading');
    heading.insertBefore(exportButton, heading.lastElementChild);
  }
  function exportStory(story) {
    const snapshot = clone(story), error = el('p', { class: 'form-error', hidden: true, role: 'alert' });
    const exportFile = format => action(async () => {
      error.hidden = true; pop.inert = true;
      try {
        const file = format === 'txt' ? await storyTextFile(state, snapshot) : storyHtmlFile(state, snapshot);
        download(file.content, file.name, file.type); pop.close(); notify('整篇番外已导出。');
      } catch (e) { error.textContent = e.message; error.hidden = false; }
      finally { pop.inert = false; }
    });
    const pop = popup('导出番外', el('div', {}, el('p', {}, `导出《${snapshot.title}》，共 ${snapshot.chapters.length} 节。`), error), [
      button('取消', () => pop.close()), button('HTML', () => exportFile('html'), { class: 'primary' }),
      canExportText(snapshot) ? button('TXT', () => exportFile('txt'), { class: 'outline' }) : null,
    ]);
  }
  function copyStory(story) {
    if (story.mode === 'html') {
      const value = cleanHtml(story.chapters[0]?.content || '', story.chapters[0]?.readingRegex, story.snapshot);
      Promise.resolve().then(() => navigator.clipboard.writeText(value)).then(() => notify('HTML 源代码已复制。'), () => popup('手动复制 HTML', el('textarea', { rows: 12, value, readonly: true })));
      return;
    }
    let pop; const copy = async all => { const value = all ? story.chapters.map((c, i) => `第 ${i + 1} 节\n\n${c.content}`).join('\n\n') : story.chapters[chapterIndex].content;
      try { await navigator.clipboard.writeText(value); notify('已复制。'); pop.close(); } catch { popup('手动复制', el('textarea', { rows: 12, value, readonly: true })); } };
    pop = popup('复制番外', el('p', {}, '选择复制当前章节或整篇番外。'), [button('当前章节', () => copy(false)), button('整篇番外', () => copy(true), { class: 'primary' })]);
  }
  function deleteStory(story) {
    const whole = () => confirm(story.mode === 'html' ? '删除 HTML 作品' : '删除整篇番外', `删除「${story.title}」及全部章节？`, async () => {
      await commitLibrary(s => deleteCollectionPatch(s, 'stories', [story.id], [story.id]));
      storyId = null; chapterIndex = 0;
    });
    if (story.mode === 'html' || !story.chapters.length) return whole();
    const chapterId = story.chapters[chapterIndex]?.id;
    let pop; pop = popup('删除内容', el('p', {}, '删除后无法在插件内撤销。可以先到设置导出备份。'), [
      button('删除本节', () => {
        if (story.chapters.length <= 1) return;
        pop.close(); confirm('删除本节', `删除第 ${chapterIndex + 1} 节？后续章节不会自动重写。`, async () => {
          const target = state.stories.find(s => s.id === story.id), index = target?.chapters.findIndex(ch => ch.id === chapterId) ?? -1;
          // Recheck after confirmation; a stale dialog must never remove the last chapter.
          if (!target || target.chapters.length <= 1 || index < 0) return;
          const updated = { ...target, chapters: target.chapters.filter(ch => ch.id !== chapterId), updatedAt: Date.now() };
          invalidateSummaries(updated, index);
          await commitLibrary(s => ({ stories: s.stories.map(item => item === target ? updated : item) }));
          chapterIndex = Math.max(0, index - 1);
        });
      }, { disabled: story.chapters.length <= 1 }),
      button('删除整篇', () => { pop.close(); whole(); })
    ]);
  }
  function categoryItems() { return [...(state.categories.length ? [{ id: 'all', name: '全部' }, ...state.categories] : []), { id: 'uncategorized', name: '未分类' }]; }
  function chooseCategory(value) { clearSelection('stories'); category = value; render(); }
  function addCategory(onCreated) { ask('新建分类', '', async name => { const key=id(); await commitLibrary(s => categoryPatch(s,'create',[],name,key)); if (typeof onCreated === 'function') onCreated(state.categories.find(c=>c.id===key)); }); }
  function manageCategories() { manageTaxonomy('categories'); }
  function storyRows() {
    const stories = filterStories(state, { category, tag, query });
    if (!stories.length) return [el('div', { class: 'empty-state' }, el('h2', {}, '这里还没有故事'), el('p', {}, '换个分类或标签看看，或生成新的番外。'))];
    return stories.map(story => el('article', { class: 'story-row' + (selections.stories.active ? ' selection-row' : '') }, selectionCheckbox('stories',story), button(story.title, () => { if (task) return notify('请先完成当前生成。'); storyId = story.id; chapterIndex = Math.max(0, story.chapters.length - 1); tab = 'generate'; continuationOpen = false; render(); }, { class: 'story-title', disabled: selections.stories.active }),
      el('span', { class: 'story-meta' }, `${story.mode === 'html' ? '独立作品' : `${story.chapters.length} 节`} · ${new Set(story.chapters.map(ch => ch.mode || story.mode)).size > 1 ? '混合' : modeLabel(story.chapters[0]?.mode || story.mode)}`),
      el('span', { class: 'story-categories' }, story.categoryIds.map(key => state.categories.find(c => c.id === key)?.name).filter(Boolean).join(' / ') || '未分类'),
      el('span', { class: 'story-tags' }, story.tags.slice(0, 3).join(' · ')), button('⋯', () => organize(story), { 'aria-label': `整理${story.title}`, class: 'icon-button', disabled: selections.stories.active })));
  }
  async function commitScripts(collections) {
    if (task) throw new Error('请等待当前生成完成，再保存或删除剧本。');
    if (collections.scripts) collections = {...collections,settings:catalogSettings(state,'scripts',collections.scripts.flatMap(item=>item.tags))};
    if (store.tavern) {
      await backgroundSave;
      await persist(collections);
      return;
    }
    await persist();
    await store.save({ ...state, ...collections });
    Object.assign(state, collections);
  }
  function saveComposerScript() {
    const content = state.draft.prompt;
    if (!content.trim()) return notify('先写下想保存的番外指令。');
    const draft = state.scriptDrafts.find(d => !d.scriptId && d.content === content && d.mode === state.draft.mode);
    editScriptDraft(draft || newScriptDraft({ content, mode: state.draft.mode }));
  }
  function startScript(script = null) {
    if (!script) {
      const pending = state.scriptDrafts.filter(d => !d.scriptId || !state.scripts.some(s => s.id === d.scriptId));
      if (pending.length) {
        let pop; pop = popup('新建剧本', el('div', { class: 'choice-list' },
          button('新建空白剧本', () => { pop.close(); editScriptDraft(newScriptDraft()); }),
          pending.map(d => button(`继续编辑 · ${d.title || '未命名剧本'}`, () => { pop.close(); editScriptDraft(d); }))));
        return;
      }
    }
    const draft = state.scriptDrafts.find(d => d.scriptId === (script?.id || ''));
    editScriptDraft(draft || newScriptDraft({ script }));
  }
  function editScriptDraft(draft) {
    const attach = () => {
      if (!state.scriptDrafts.includes(draft)) state.scriptDrafts.push(draft);
    };
    if (!store.tavern && !state.scriptDrafts.includes(draft)) { attach(); scheduleSave(); }
    const update = (key, value) => {
      if (draft[key] === value) return;
      attach(); draft[key] = value; scheduleDraft();
    };
    const title = el('input', { value: draft.title, maxlength: 120, onInput: e => update('title', e.target.value) });
    const content = el('textarea', { rows: 10, value: draft.content, onInput: e => update('content', e.target.value) });
    const tags = el('input', { value: draft.tagsText, placeholder: '用逗号分隔，如：小手机，甜', onInput: e => update('tagsText', e.target.value) });
    const mode = singleChoice('生成方式', ['any', 'prose', 'phone', 'html'].map(value => ({ value, label: scriptModeLabel(value) })), draft.mode, value => update('mode', value));
    const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
    let pop; pop = popup(draft.scriptId ? '编辑剧本' : '新建剧本', el('div', {}, label('名称', title), label('指令内容', content), tagEditor('scripts', tags), dropdownField('生成方式', mode), error), [
      button('删除草稿', () => { pop.close(); if (!state.scriptDrafts.includes(draft)) return; confirm('删除剧本草稿', '删除这份未完成的编辑？已保存的剧本不受影响。', async () => {
        await commitScripts({ scriptDrafts: state.scriptDrafts.filter(d => d.id !== draft.id) });
      }); }),
      button('关闭', () => pop.close()), button('保存', event => {
        const save = event.currentTarget;
        return action(async () => {
          pop.inert = true;
          save.textContent = '保存中…';
          error.hidden = true;
          try {
            clearTimeout(saveTimer); saveTimer = null;
            // Let the status paint before taking the save snapshot.
            await new Promise(resolve => setTimeout(resolve, 32));
            if (disposed) return;
            const candidate = state.scriptDrafts.includes(draft) ? state : { ...state, scriptDrafts: [...state.scriptDrafts, draft] };
            const next = saveScriptDraft(candidate, draft.id);
            await commitScripts({ scripts: next.scripts, scriptDrafts: next.scriptDrafts });
            pop.close(); render(); notify('剧本已保存。');
          } catch (e) {
            error.hidden = false; error.textContent = e.message; report(e, '保存剧本');
          } finally {
            pop.inert = false;
            save.textContent = '保存';
            if (pop.open && inputDirty && !store.failed && !saveTimer) scheduleSave();
          }
        });
      }, { class: 'primary' })], 'script-editor');
    pop.addEventListener('cancel', event => { if (pop.inert) event.preventDefault(); });
    title.focus();
  }
  function importScripts() {
    let rows = null, request = 0, pop;
    const result = el('div', { class: 'script-import-result', 'aria-live': 'polite' });
    const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
    const submit = button('确认导入', () => action(async () => {
      if (!rows) return;
      pop.inert = true;
      try {
        const next = prepareScriptImport(state, rows);
        await commitScripts({ scripts: next.scripts });
        pop.close(); render(); notify(`已导入 ${next.added.length} 份剧本${next.skipped ? `，跳过 ${next.skipped} 份重复剧本` : ''}。`);
      } catch (e) { error.hidden = false; error.textContent = e.message; }
      finally { pop.inert = false; }
    }), { class: 'primary', disabled: true });
    const fileInput = el('input', { type: 'file', accept: '.json,application/json', onChange: async e => {
      const file = e.target.files?.[0], current = ++request;
      rows = null; submit.disabled = true; result.replaceChildren(); error.hidden = true;
      if (!file) return;
      try {
        if (file.size > 50000000) throw new Error('剧本文件请小于 50 MB。');
        const source = await file.text(); if (current !== request || !pop.isConnected) return;
        let raw; try { raw = JSON.parse(source.replace(/^\uFEFF/, '')); } catch { throw new Error('文件不是有效 JSON，请按格式样例转换后再导入。'); }
        rows = parseScriptImport(raw); const next = prepareScriptImport(state, rows);
        result.append(el('p', {}, `共 ${rows.length} 条，将新增 ${next.added.length} 条，跳过重复 ${next.skipped} 条。`),
          el('div', { class: 'choice-list' }, next.added.slice(0, 20).map(s => el('p', {}, s.title))),
          next.added.length > 20 ? el('small', {}, `其余 ${next.added.length - 20} 条将一并导入。`) : null);
        submit.disabled = !next.added.length;
      } catch (e) { rows = null; error.hidden = false; error.textContent = e.message; }
    } });
    pop = popup('导入剧本', el('div', {}, label('选择 JSON 文件', fileInput),
      el('p', { class: 'muted' }, '使用瞬息标准格式，可导入单条剧本或剧本合集。已有剧本不会被覆盖。'), result, error),
      [button('取消', () => pop.close()), submit]);
    pop.addEventListener('cancel', e => { if (pop.inert) e.preventDefault(); });
  }
  function useScript(script) {
    if (task || editing) return notify('请先结束当前生成或章节编辑。');
    const apply = () => {
      if (task || editing) throw new Error('请先结束当前生成或章节编辑。');
      const next = scriptToPrompt(script, state.draft);
      if (next.prompt !== state.draft.prompt || next.mode !== state.draft.mode) {
        state.draft = next;
        scheduleDraft();
      }
      storyId = null; chapterIndex = 0; continuationOpen = false; generationError = null; tab = 'generate';
      content.scrollTop = 0;
    };
    if (state.draft.prompt && state.draft.prompt !== script.content) confirm('使用剧本', '指令框里已有其他内容，是否替换为这个剧本？', apply);
    else action(() => { apply(); render(); });
  }
  function deleteScript(script) {
    confirm('删除剧本', `删除「${script.title}」？已生成的故事会保留。`, async () => {
      await commitScripts({ scripts: state.scripts.filter(s => s.id !== script.id) });
    });
  }
  function viewScript(script) {
    let pop; pop = popup(script.title, el('div', {}, el('p', { class: 'muted' }, [scriptModeLabel(script.mode), ...script.tags].join(' · ')),
      label('指令内容', el('textarea', { rows: 12, value: script.content, readonly: true }))), [
      button('删除', () => { pop.close(); deleteScript(script); }), button('编辑', () => { pop.close(); startScript(script); }),
      button('使用剧本', () => { pop.close(); useScript(script); }, { class: 'primary', disabled: Boolean(task) || editing })], 'script-detail');
  }
  function scriptRows() {
    const scripts = filterScripts(state, { tag: scriptTag, query: scriptQuery });
    if (!scripts.length) return [el('div', { class: 'empty-state' }, el('h2', {}, '这里还没有剧本'), el('p', {}, '新建一份剧本，或换个标签、关键词看看。'))];
    return scripts.map(script => el('article', { class: 'story-row script-row' + (selections.scripts.active ? ' selection-row' : '') }, selectionCheckbox('scripts',script), button(script.title, () => viewScript(script), { class: 'story-title', disabled: selections.scripts.active }),
      el('span', { class: 'story-meta' }, scriptModeLabel(script.mode)), el('span', { class: 'script-excerpt' }, script.content),
      el('span', { class: 'story-tags' }, script.tags.slice(0, 3).join(' · ')), button('⋯', () => viewScript(script), { 'aria-label': `查看${script.title}`, class: 'icon-button', disabled: selections.scripts.active })));
  }
  function scriptsPage() {
    const tags = tagNames(state,'scripts');
    if (!tags.includes(scriptTag)) scriptTag = '';
    const list = el('div', { class: 'story-list' }, scriptRows());
    const search = el('input', { type: 'search', placeholder: '搜索剧本', value: scriptQuery, 'aria-label': '搜索剧本', onInput: e => { clearSelection('scripts'); scriptQuery = e.target.value; list.replaceChildren(...scriptRows()); updateSelection('scripts'); } });
    return el('section', { class: 'page library-main scripts-page' }, el('div', { class: 'page-heading' }, el('h1', {}, '剧本收藏'), selectionToggle('scripts')), search,
      el('div', { class: 'library-tools' }, button('＋ 新建剧本', () => startScript()), button('导入剧本', importScripts), button('管理标签',()=>manageTaxonomy('scripts'))),
      libraryFilterRow('标签', [{ value: '', name: '全部' }, ...tags.map(t => ({ value: t, name: t }))].map(t => button(t.name, () => { clearSelection('scripts'); scriptTag = t.value; render(); }, { 'aria-pressed': scriptTag === t.value, class: scriptTag === t.value ? 'active' : '' })), 'tag-filter', 'scripts-tags'), selectionBar('scripts'), list);
  }
  function libraryFilterRow(title, controls, className, key = className) {
      filterExpanded[key] ??= false;
      const strip = el('div', { id: `shunxi-filter-${key}`, class: 'filter-strip', role: 'group', 'aria-label': `${title}筛选` }, controls);
      const toggle = button(chevron('doubleDown'), () => { filterExpanded[key] = !filterExpanded[key]; layout(); }, { class: 'filter-toggle', 'aria-controls': strip.id, 'aria-expanded': filterExpanded[key], 'aria-label': `${filterExpanded[key] ? '收起' : '展开'}${title}`, hidden: true });
      let lastWidth = -1;
      const layout = width => {
        if (!strip.isConnected || width !== undefined && width === lastWidth) return;
        lastWidth = strip.getBoundingClientRect().width;
        controls.forEach(control => { control.hidden = false; });
        const firstTop = controls[0]?.offsetTop;
        const overflow = controls.filter(control => control.offsetTop > firstTop + 1);
        toggle.hidden = !overflow.length;
        toggle.setAttribute('aria-expanded', String(filterExpanded[key]));
        toggle.setAttribute('aria-label', `${filterExpanded[key] ? '收起' : '展开'}${title}`);
        if (!filterExpanded[key]) overflow.forEach(control => { control.hidden = true; });
      };
      filterLayouts.set(strip, layout); filterObserver.observe(strip);
      requestAnimationFrame(() => layout());
      return el('div', { class: `filter-row ${className}` }, el('span', { class: 'filter-label' }, title), strip, toggle);
  }
  function libraryPage() {
    const categories = categoryItems(); if (!categories.some(c => c.id === category)) category = state.categories.length ? 'all' : 'uncategorized';
    const tags = tagNames(state,'stories'); if (!tags.includes(tag)) tag = '';
    const list = el('div', { class: 'story-list' }, storyRows());
    const search = el('input', { type: 'search', placeholder: '搜索番外', value: query, 'aria-label': '搜索番外', onInput: e => { clearSelection('stories'); query = e.target.value; list.replaceChildren(...storyRows()); updateSelection('stories'); } });
    return el('section', { class: 'page library-main' }, el('div', { class: 'page-heading' }, el('h1', {}, '故事收藏'), selectionToggle('stories')), search,
      el('div', { class: 'library-tools' }, button('管理分类', manageCategories), button('管理标签',()=>manageTaxonomy('stories'))),
      libraryFilterRow('分类', categories.map(c => button(c.name, () => chooseCategory(c.id), { 'aria-pressed': category === c.id, class: category === c.id ? 'active' : '' })), 'category-filter'),
      libraryFilterRow('标签', [{ value: '', name: '全部' }, ...tags.map(t => ({ value: t, name: t }))].map(t => button(t.name, () => { clearSelection('stories'); tag = t.value; render(); }, { 'aria-pressed': tag === t.value, class: tag === t.value ? 'active' : '' })), 'tag-filter'), selectionBar('stories'), list);
  }
  function sampleStory(mode) {
    return { title: mode === 'phone' ? '晚安之前' : PROSE_PREVIEW_TITLE, mode, snapshot: { character: { name: preview ? '林舟' : catalog.currentCharacter || '角色' } }, chapters: [{ complete: true, readingFontSize: state.settings[mode + 'FontSize'], ...(mode === 'phone' ? { phoneAppearance: phoneAppearance(state.settings.phoneAppearance) } : {}), content: mode === 'phone' ? serializePhone([...PHONE_EXAMPLES, { type: 'retract', sender: 'char', time: '23:54', text: '其实，只是想多听一会儿你的声音。' }]) : PROSE_PREVIEW_CONTENT }] };
  }
  async function savePhoneAppearance(value) {
    const previous = state.settings.phoneAppearance;
    state.settings.phoneAppearance = phoneAppearance(value);
    try { await persist(); }
    catch (error) {
      if (previous === undefined) delete state.settings.phoneAppearance;
      else state.settings.phoneAppearance = previous;
      store.checkpoint(state); throw error;
    }
  }
  function editPhoneRemark(refresh) {
    const input = el('input', { value: phoneAppearance(state.settings.phoneAppearance).remark, maxlength: 120, placeholder: '留空使用角色姓名' });
    const error = el('p', { class: 'form-error', role: 'alert', hidden: true });
    let pop; pop = popup('修改备注', el('div', {}, label('对方备注', input), error), [button('取消', () => pop.close()), button('确定', () => action(async () => {
      pop.inert = true;
      try { await savePhoneAppearance({ ...phoneAppearance(state.settings.phoneAppearance), remark: input.value }); pop.close(); refresh(); }
      catch (e) { error.hidden = false; error.textContent = e.message; }
      finally { pop.inert = false; }
    }), { class: 'primary' })]);
    pop.addEventListener('cancel', e => { if (pop.inert) e.preventDefault(); });
  }
  function editPhoneAvatars(refresh) {
    const values = phoneAppearance(state.settings.phoneAppearance), error = el('p', { class: 'form-error', role: 'alert', hidden: true });
    let pop, loading = 0;
    const fields = [['userAvatar', '我方头像'], ['charAvatar', '对方头像']].map(([key, title]) => {
      let request = 0;
      const fallback = key === 'userAvatar' ? USER_AVATAR : CHAR_AVATAR;
      const img = el('img', { alt: title, referrerpolicy: 'no-referrer', src: values[key] || fallback });
      const paint = value => { img.src = avatarUrl(value) || fallback; };
      const link = el('input', { type: 'url', value: values[key].startsWith('data:') ? '' : values[key], placeholder: values[key].startsWith('data:') ? '已选择本地图片，也可改填图片直链' : 'https://…', onInput: e => {
        request++; values[key] = e.target.value.trim(); paint(values[key]); error.hidden = true;
      } });
      const upload = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true, onChange: async e => {
        const file = e.target.files?.[0], current = ++request; if (!file) return;
        loading++; error.hidden = true;
        try {
          const url = await avatarFile(file);
          if (current !== request || !pop.isConnected) return;
          values[key] = url; link.value = ''; link.placeholder = '已选择本地图片，也可改填图片直链'; paint(url);
        } catch (e) { if (current === request) { error.hidden = false; error.textContent = e.message; } }
        finally { loading--; upload.value = ''; }
      } });
      return el('div', { class: 'avatar-field' }, el('span', { class: 'field-label' }, title), img, label(`${title}直链`, link),
        el('div', { class: 'actions' }, button('本地上传', () => upload.click(), { 'aria-label': `本地上传${title}` }),
          button('恢复默认', () => { request++; values[key] = ''; link.value = ''; link.placeholder = 'https://…'; paint(''); }, { 'aria-label': `恢复默认${title}` })), upload);
    });
    pop = popup('修改头像', el('div', {}, el('div', { class: 'avatar-fields' }, fields), el('small', { class: 'muted' }, '本地图片会缩小为静态头像，保留透明背景。'), error), [button('取消', () => pop.close()), button('确定', () => action(async () => {
      pop.inert = true; error.hidden = true;
      try {
        if (loading) throw new Error('图片仍在读取，请稍后确认。');
        for (const [key, title] of [['userAvatar', '我方头像'], ['charAvatar', '对方头像']]) {
          if (values[key] && !avatarUrl(values[key])) throw new Error(`${title}请使用 HTTP(S) 图片直链或本地上传。`);
          values[key] = avatarUrl(values[key]);
        }
        await Promise.all([checkAvatarImage(values.userAvatar), checkAvatarImage(values.charAvatar)]);
        await savePhoneAppearance({ ...phoneAppearance(state.settings.phoneAppearance), userAvatar: values.userAvatar, charAvatar: values.charAvatar });
        pop.close(); refresh();
      } catch (e) { error.hidden = false; error.textContent = e.message; }
      finally { pop.inert = false; }
    }), { class: 'primary' })], 'avatar-editor');
    pop.addEventListener('cancel', e => { if (pop.inert) e.preventDefault(); });
  }
  function themesPage() {
    const themes = [...BUILTIN_THEMES, ...state.themes];
    const deleteButton = button('删除', () => {
      const mode = skinPreview, theme = resolveTheme(state, mode, state.settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme']);
      if (!state.themes.some(t => t.id === theme.id)) return;
      confirm('删除主题', `确定删除${mode === 'phone' ? '小手机' : '正文'}主题「${theme.name}」？确认后会从主题库移除，并切换为${mode === 'prose' ? '邮票素笺' : '简白'}。已保存番外保留当时的样式。`, async () => {
        removeImportedTheme(state, theme.id); await persist();
      });
    }, { class: 'outline' });
    const refreshDelete = () => {
      const theme = resolveTheme(state, skinPreview, state.settings[skinPreview === 'phone' ? 'phoneTheme' : 'proseTheme']);
      deleteButton.disabled = !state.themes.some(t => t.id === theme.id);
      deleteButton.title = deleteButton.disabled ? '内置默认风格不能删除' : `删除${skinPreview === 'phone' ? '小手机' : '正文'}主题：${theme.name}`;
    };
    const panels = ['prose', 'phone'].map(mode => {
      const key = mode === 'prose' ? 'proseTheme' : 'phoneTheme', title = mode === 'prose' ? '正文风格' : '小手机风格';
      const activate = () => {
        skinPreview = mode;
        for (const column of shadow.querySelectorAll('.skin-column')) column.classList.toggle('current-preview', column.dataset.mode === mode);
        refreshDelete();
      };
      const previewPanel = el('div', { class: 'skin-preview' });
      const refreshPreview = () => previewPanel.replaceChildren(el('p', { class: 'muted' }, `正在预览：${title} · ${resolveTheme(state, mode, state.settings[key]).name}`), makeReader(sampleStory(mode), 0, state.settings[key]));
      const choice = singleChoice(title, themes.filter(t => t.mode === mode).map(t => ({ value: t.id, label: t.name })), state.settings[key], value => { selectReadingTheme(mode, value); activate(); scheduleSave(); refreshPreview(); });
      const sizeKey = mode + 'FontSize';
      const size = el('select', { 'aria-label': title + '字号', onChange: e => {
        if (e.target.value) state.settings[sizeKey] = Number(e.target.value);
        else delete state.settings[sizeKey];
        activate(); scheduleSave(); refreshPreview();
      } }, el('option', { value: '' }, '主题默认'), Array.from({ length: 13 }, (_, i) => el('option', { value: i + 12 }, (i + 12) + ' px')));
      size.value = String(state.settings[sizeKey] || '');
      choice.addEventListener('focusin', activate); refreshPreview();
      const refreshPhone = () => { activate(); refreshPreview(); };
      const controls = el('div', { class: 'skin-controls' }, dropdownField(title, choice),
        el('label', { class: 'field' }, el('span', { class: 'field-label' }, '字号'), size));
      return el('div', { class: `skin-column ${skinPreview === mode ? 'current-preview' : ''}`, 'data-mode': mode, onPointerdown: activate }, controls, previewPanel,
        mode === 'phone' ? el('div', { class: 'phone-customization' }, button('修改备注', () => editPhoneRemark(refreshPhone), { class: 'text-button' }), button('修改头像', () => editPhoneAvatars(refreshPhone), { class: 'text-button' })) : null);
    });
    const imported = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onChange: e => action(async () => {
      const file = e.target.files?.[0]; if (!file) return; if (file.size > 1000000) throw new Error('主题文件过大，请使用小于 1 MB 的 JSON。');
      const raw = JSON.parse(await file.text()), incoming = Array.isArray(raw.themes) ? raw.themes : [raw];
      if (!incoming.length || incoming.length > 100) throw new Error('主题包数量不正确。');
      const valid = incoming.map(validateTheme);
      const merged = new Map(state.themes.map(t => [t.id, t])); for (const t of valid) merged.set(t.id, t);
      if (merged.size > 100) throw new Error('自定义主题数量超过 100。');
      state.themes = [...merged.values()];
      for (const theme of valid) { selectReadingTheme(theme.mode, theme.id); skinPreview = theme.mode; }
      await persist(); render(); notify(`阅读主题已导入并选中：${valid.map(t => `${t.mode === 'phone' ? '小手机' : '正文'} · ${t.name}`).join('；')}。`);
    }) });
    refreshDelete();
    return el('section', { class: 'page' }, el('div', { class: 'page-heading theme-heading' }, el('h1', {}, '阅读美化'),
      el('div', { class: 'theme-actions' }, button('导入', () => imported.click(), { class: 'outline' }), button('导出', () => download(JSON.stringify({ format: 'shunxi-reading-themes', version: 1, themes: ['prose','phone'].map(mode => resolveTheme(state, mode, state.settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme'])) }, null, 2), '瞬息-阅读主题.json', 'application/json'), { class: 'outline' }), deleteButton)),
      el('p', { class: 'muted' }, '选择新章节的阅读风格，已生成内容保留原样。'), el('div', { class: 'skins-grid' }, panels), imported);
  }
  function selectReadingTheme(mode, themeId) {
    state.settings[mode === 'phone' ? 'phoneTheme' : 'proseTheme'] = themeId;
  }
  async function refreshCatalog(showNotice = true) {
    if (!ready || disposed || !store.health.writable) return;
    const request = ++catalogRequest;
    try {
      const next = await host.catalog();
      if (disposed || restoringBackup || request !== catalogRequest) return;
      catalog = next;
      // Seeding chat selections on load must not publish a new server version.
      if (catalog.characterSources && syncCharacterBooks(state.settings, catalog.characterSources) && !store.tavern) scheduleSave();
      if (tab === 'settings') render();
      if (showNotice) notify('酒馆资料列表已刷新。');
    } catch (e) { if (!disposed && request === catalogRequest && e.code !== 'CHARACTER_CHANGED') report(e, '读取酒馆资料'); }
  }
  function errorRows() {
    return state.errors.length ? state.errors.map(e => el('article', { class: 'error-row' }, el('small', {}, `${new Date(e.time).toLocaleString()} · ${e.stage}`), el('strong', {}, e.code), el('p', {}, e.message))) : [el('p', { class: 'muted' }, '暂无报错')];
  }
  async function saveSourcePatch(patch) {
    if (!store.health.writable) throw new Error('资料正在保护性只读，不能保存。');
    while (imageCommit) await imageCommit;
    const pending = Boolean(saveTimer) || inputDirty, savedPatch = clone(patch), savingVersion = inputVersion;
    clearTimeout(saveTimer); saveTimer = null;
    // Keep unconfirmed edits out of state, journals, background saves and sync.
    imageCommit = store.save({ ...state, settings: { ...state.settings, ...savedPatch } })
      .then(() => {
        Object.assign(state.settings, savedPatch);
        if (store.tavern && inputVersion === savingVersion) {
          inputDirty = false;
          store.onStatus?.();
        }
      });
    try { await imageCommit; try { autoSync?.changed(); autoSync?.saved(); } catch { /* The settings are already confirmed. */ } }
    catch (error) { if (pending && store.health.writable) scheduleSave(); throw error; }
    finally { imageCommit = null; }
  }
  function sourceSaveControls(heading, body, close, changed, patch, done = close) {
    const feedback = el('p', { class: 'source-save-status', role: 'status', hidden: true });
    const menu = heading.closest('.source-dropdown');
    let saving = false;
    const save = button('保存', () => action(async () => {
      if (!changed()) { done(); return; }
      saving = true; if (menu) menu.sourceSaving = true;
      save.disabled = closeButton.disabled = true; body.inert = true;
      save.textContent = '保存中…'; feedback.hidden = true;
      try { await saveSourcePatch(patch()); if (menu) menu.sourceSaving = false; done(); }
      catch (error) { feedback.hidden = false; feedback.textContent = errorRecord(error, '保存设置', host.getKey()).message; }
      finally { saving = false; if (menu) menu.sourceSaving = false; body.inert = false; save.textContent = '保存'; save.disabled = !store.health.writable; closeButton.disabled = false; }
    }), { class: 'text-button source-save' });
    const closeButton = heading.querySelector('button[aria-label="关闭"]');
    closeButton.before(save); body.before(feedback);
    const pop = heading.closest('dialog.popup');
    pop?.addEventListener('cancel', e => { if (saving) e.preventDefault(); });
    if (!store.health.writable) applyReadOnly();
  }
  function sourceMenuControls(menu, panel, body, changed, patch, done = () => setDropdownOpen(menu, false)) {
    const heading = el('div', { class: 'source-menu-heading' }, el('span', {}, '修改后请保存'),
      button('×', () => setDropdownOpen(menu, false), { class: 'icon-button', 'aria-label': '关闭' }));
    panel.replaceChildren(heading, body);
    sourceSaveControls(heading, body, () => setDropdownOpen(menu, false), changed, patch, done);
  }
  function entryRows(entries, overrides) {
    const set = (id, patch) => {
      overrides[id] = { ...overrides[id], ...patch };
    };
    return entries.map(entry => {
      const change = overrides[entry.id] || {};
      const checkbox = el('input', { type: 'checkbox', checked: change.enabled ?? entry.enabled, 'aria-label': `启用${entry.name}`, onClick: e => e.stopPropagation(), onChange: e => set(entry.id, { enabled: e.target.checked }) });
      return el('details', { class: 'source-entry' }, el('summary', {}, checkbox, el('span', {}, entry.name)),
        entry.marker ? el('p', { class: 'muted' }, '酒馆资料占位项') : label(`${entry.name}内容`, el('textarea', { rows: 4, value: change.content ?? entry.content, onInput: e => set(entry.id, { content: e.target.value }) })));
    });
  }
  function sourceArrow(kind, name, title) {
    const control = button('', () => action(async () => {
      const menu = control.closest('.source-dropdown'); if (menu) { setDropdownOpen(menu, false); menu.querySelector('.dropdown-trigger').focus(); }
      const body = el('div', { class: 'source-detail' }, el('p', { class: 'muted' }, '正在读取条目…'));
      const pop = popup(kind === 'preset' ? '预设条目' : '世界书条目', body, [], 'source-popup');
      try {
        const details = [kind === 'preset' ? await host.presetDetail(name) : await host.bookDetail(name)];
        if (!pop.isConnected) return;
        const mapKey = kind === 'preset' ? 'presetOverrides' : 'bookOverrides';
        const drafts = Object.fromEntries(details.map(detail => [detail.name, clone(state.settings[mapKey][detail.name] || {})]));
        const original = JSON.stringify(drafts);
        const choices = [];
        const syncAll = () => { selectAll.textContent = choices.length && choices.every(choice => choice.input.checked) ? '全选取消' : '全选'; };
        const selectAll = button('全选', () => {
          const enabled = !choices.every(choice => choice.input.checked);
          choices.forEach(choice => {
            choice.input.checked = enabled;
            drafts[choice.name][choice.id] = { ...drafts[choice.name][choice.id], enabled };
          });
          syncAll();
        }, { class: 'text-button' });
        const sections = details.map(detail => {
          const entries = kind === 'preset' ? detail.prompts : detail.entries;
          const title = kind === 'book' ? catalog.books.find(b => b.value === detail.name)?.label || detail.name : detail.name;
          const rows = entryRows(entries, drafts[detail.name]);
          rows.forEach((row, i) => choices.push({ name: detail.name, id: entries[i].id, input: row.querySelector('input[type=checkbox]') }));
          return el('section', {}, el('h3', {}, title), entries.length ? rows : el('p', { class: 'muted' }, '暂无条目'));
        });
        selectAll.disabled = choices.length === 0;
        choices.forEach(choice => choice.input.addEventListener('change', syncAll)); syncAll();
        body.replaceChildren(el('div', { class: 'source-detail-toolbar' }, el('p', { class: 'muted' }, '修改后请点右上角保存，关闭不保存。'), selectAll), ...sections);
        sourceSaveControls(pop.querySelector('.popup-heading'), body, () => pop.close(), () => JSON.stringify(drafts) !== original,
          () => ({ [mapKey]: { ...state.settings[mapKey], ...drafts } }));
      } catch (error) { body.replaceChildren(el('p', {}, '条目读取失败，详情已记录在报错记录。')); report(error, kind === 'preset' ? '读取预设' : '读取世界书'); }
    }), { class: 'source-arrow icon-button', 'aria-label': `查看${kind === 'preset' ? '预设' : '世界书'}：${title}` });
    control.innerHTML = phoneIcon('arrow'); return control;
  }
  function sourceSelector(kind) {
    const isBook = kind === 'book', title = isBook ? '世界书' : '预设', field = isBook ? 'books' : 'preset';
    const options = isBook ? catalog.books : [{ value: '', label: '使用当前已保存预设' }, { value: '__none__', label: '不采用预设' }, ...catalog.presets];
    let draft = clone(state.settings[field]);
    const selectedNames = () => isBook ? draft.map(v => catalog.books.find(b => b.value === v)?.label || v).join('、') || '选择世界书（可多选）' : options.find(o => o.value === draft)?.label || draft;
    const { menu, caption, panel } = dropdown(`${title}（${isBook ? '多选' : '单选'}）`, selectedNames());
    panel.setAttribute('aria-label', `${title}选项`);
    const paint = () => {
      const characterKey = state.settings.bookCharacter;
      draft = clone(state.settings[field]); caption.textContent = selectedNames(); caption.title = caption.textContent;
      const body = el('div', {}, options.length ? options.map(option => {
        const input = el('input', { type: isBook ? 'checkbox' : 'radio', name: isBook ? null : 'shunxi-preset-choice', value: option.value, checked: isBook ? draft.includes(option.value) : draft === option.value, 'aria-label': `${isBook ? '使用世界书' : '使用预设'}${option.label}`, onChange: e => {
          draft = isBook ? e.target.checked ? [...new Set([...draft, option.value])] : draft.filter(v => v !== option.value) : option.value;
        } });
        return choiceRow(input, option.label, option.value === '__none__' ? null : sourceArrow(kind, option.value, option.label));
      }) : el('p', { class: 'muted' }, `当前酒馆没有${title}。`));
      sourceMenuControls(menu, panel, body, () => JSON.stringify(draft) !== JSON.stringify(state.settings[field]), () => {
        if (isBook && characterKey !== state.settings.bookCharacter) throw new Error('角色已切换，请关闭列表后重新选择世界书。');
        const patch = { [field]: draft }, key = state.settings.bookCharacter;
        if (isBook && key) patch.characterBooks = { ...state.settings.characterBooks,
          [key]: { ...state.settings.characterBooks[key], selected: [...draft] } };
        return patch;
      }, () => { setDropdownOpen(menu, false); if (!isBook) refreshRegexOptions(); });
    };
    menu.onSourceClose = paint; paint();
    return sourceRow(title, menu);
  }
  function regexSelector(kind = 'preset') {
    const character = kind === 'character', title = character ? '角色正则' : '预设正则', field = character ? 'regexCharacters' : 'regexPresets';
    const { menu, caption, panel } = dropdown(title + '（多选）', '正在读取…');
    const row = sourceRow(title, menu); row.classList.add('regex-source-row');
    let request = 0;
    const paint = detail => {
      const key = detail.key || detail.name;
      const read = () => clone(state.settings[field][key] || { selected: defaultRegexSelection(detail.rules), edits: {} });
      const draft = read(), original = JSON.stringify(draft);
      const patch = value => ({ [field]: { ...state.settings[field], [key]: value } });
      const name = rule => draft.edits[rule.id]?.scriptName || rule.scriptName;
      const updateCaption = () => { caption.textContent = detail.rules.filter(rule => draft.selected.includes(rule.id)).map(name).join('、') || (detail.rules.length ? '选择正则（可多选）' : `此${character ? '角色' : '预设'}暂无正则`); caption.title = caption.textContent; };
      updateCaption();
      const body = el('div', {}, detail.rules.length ? detail.rules.map(rule => {
        const check = el('input', { type:'checkbox', checked:draft.selected.includes(rule.id), 'aria-label':'使用正则' + name(rule), onChange:e => {
          draft.selected = e.target.checked ? [...new Set([...draft.selected, rule.id])] : draft.selected.filter(id => id !== rule.id);
        } });
        const arrow = button('', () => {
          const value = clone(draft), ruleDraft = { ...rule, ...value.edits[rule.id] };
          setDropdownOpen(menu, false);
          const controlField = (title, key, rows) => label(title, el(rows ? 'textarea' : 'input', { value: key === 'trimStrings' ? ruleDraft[key].join('\n') : ruleDraft[key], rows, onInput:e => {
            ruleDraft[key] = key === 'trimStrings' ? e.target.value.split('\n').filter(Boolean) : e.target.value;
            value.edits = { ...value.edits, [rule.id]:{ ...ruleDraft } };
          } }));
          const scopes = rule.placement.map(n => ({ 1:'用户输入', 2:'AI 回复', 3:'快捷命令', 5:'世界书', 6:'思考内容' }[n] || String(n))).join('、');
          const detailBody = el('div', { class: 'source-detail' }, controlField('正则名称','scriptName'), controlField('表达式','findRegex',4), controlField('替换式','replaceString',7), controlField('裁剪内容（每行一项）','trimStrings',3),
            el('p',{class:'muted'},'修改后请点右上角保存，关闭不保存。'),
            el('p',{class:'muted'},`来源原设置：${rule.disabled ? '已禁用' : '已启用'}；${scopes || '未指定范围'}；${rule.markdownOnly ? '仅显示' : rule.promptOnly ? '仅提示词' : '通用'}；深度 ${rule.minDepth ?? '不限'}—${rule.maxDepth ?? '不限'}；编辑时运行：${rule.runOnEdit ? '是' : '否'}；表达式宏：${['不替换','替换','转义后替换'][rule.substituteRegex]}。`));
          const pop = popup(title + '详情', detailBody, [], 'source-popup');
          sourceSaveControls(pop.querySelector('.popup-heading'), detailBody, () => pop.close(), () => JSON.stringify(value) !== original, () => patch(value));
          pop.addEventListener('close', () => paint(detail), { once:true });
        }, { class:'source-arrow icon-button', 'aria-label':'查看正则：' + name(rule) });
        arrow.innerHTML = phoneIcon('arrow'); return choiceRow(check, name(rule), arrow);
      }) : el('p', {class:'muted'}, `此${character ? '角色' : '预设'}暂无正则。`));
      sourceMenuControls(menu, panel, body, () => JSON.stringify(draft) !== original, () => patch(draft));
      menu.onSourceClose = () => paint(detail);
    };
    const refresh = async () => {
      const currentRequest = ++request, preset = state.settings.preset;
      caption.textContent = '正在读取…'; panel.replaceChildren();
      try {
        const detail = character ? catalog.characterSources || {key:'',name:'',rules:[]} : await host.presetRegexDetail(preset);
        if (currentRequest === request && row.isConnected) paint(detail);
      } catch(error) {
        if (currentRequest !== request || !row.isConnected) return;
        caption.textContent = '读取失败'; panel.append(el('p', {class:'muted'}, '读取失败，请刷新酒馆资料。')); report(error, '读取' + title);
      }
    };
    if (!character) refreshRegexOptions = refresh;
    queueMicrotask(refresh);
    return row;
  }
  function editPersona() {
    action(async () => {
      const s = state.settings;
      let following = s.personaMode !== 'custom';
      const initial = following ? await host.personaDetail() : { name: s.customPersonaName, description: s.customPersonaDescription };
      const name = el('input', { value: initial.name, maxlength: 120, onInput: () => { following = false; } });
      const description = el('textarea', { value: initial.description, rows: 8, maxlength: 50000, onInput: () => { following = false; } });
      let pop;
      pop = popup('当前面具', el('div', {}, label('面具名字', name), label('面具内容', description), el('p', { class: 'muted' }, '保存后用于新番外，已有番外保留原有人设。')),
        [button('读取当前面具', () => action(async () => {
          const persona = await host.personaDetail(); following = true; name.value = persona.name; description.value = persona.description;
          s.personaMode = 'current'; s.customPersonaName = ''; s.customPersonaDescription = ''; catalog.currentPersona = persona.name;
          await persist(); render(); notify('已恢复跟随酒馆当前面具。');
        }), { class: 'outline' }), button('保存面具', () => action(async () => {
          if (!name.value.trim()) throw new Error('请填写面具名字。');
          s.personaMode = following ? 'current' : 'custom'; s.customPersonaName = following ? '' : name.value.trim(); s.customPersonaDescription = following ? '' : description.value;
          await persist(); pop.close(); render(); notify('面具已保存，后续新番外使用此人设。');
        }), { class: 'primary' })]);
    });
  }
  function stickerLibrary() {
    const grid = el('div', { class: 'sticker-grid', 'aria-label': '表情包缩略图' });
    const thumbnail = (item, className = 'sticker-thumbnail') => {
      const fallback = el('span', { class: 'sticker-image-fallback' }, (item.name || '未命名').slice(0, 2));
      const url = safeStickerUrl(item.url);
      const image = url ? el('img', { src: host.previewImage?.(url) || url, alt: item.name || '表情包', loading: 'lazy', referrerpolicy: 'no-referrer', onLoad: () => { fallback.hidden = true; }, onError: e => { e.target.hidden = true; fallback.hidden = false; } }) : null;
      return el('span', { class: className }, fallback, image);
    };
    async function commitStickers(patch) {
      if (store.tavern) return saveSourcePatch(patch);
      clearTimeout(saveTimer);
      const next = { ...state, settings: { ...state.settings, ...patch } };
      // Debounced/generation saves wait until the image transaction commits,
      // then capture the current state instead of queuing the old catalogue.
      imageCommit = store.save(next).then(() => { Object.assign(state.settings, patch); });
      try { await imageCommit; } finally { imageCommit = null; }
    }
    function batchEditor() {
      const draft = state.settings.stickerBatchDraft;
      if (!draft?.items?.length) return;
      let pop;
      const body = el('div', { class: 'sticker-batch-body' });
      const feedback = el('p', { role: 'alert', class: 'sticker-editor-error' });
      const drawEditor = () => {
        const i = Math.max(0, Math.min(draft.items.length - 1, draft.selected || 0)), item = draft.items[i]; draft.selected = i;
        const choose = n => { draft.selected = n; scheduleSave(); drawEditor(); };
        const field = (title, key, max) => label(title, el(key === 'description' ? 'textarea' : 'input', { value: item[key], maxlength: max, rows: 3, onInput: e => { item[key] = e.target.value; scheduleSave(); } }));
        body.replaceChildren(el('div', { class: 'sticker-batch-picks', role: 'group', 'aria-label': '待添加的表情包' }, draft.items.map((row, n) => button(thumbnail(row), () => choose(n), { 'aria-label': `填写第 ${n + 1} 张表情包`, 'aria-pressed': n === i }))),
          el('p', { class: 'muted' }, `第 ${i + 1} / ${draft.items.length} 张`), field('表情包名字', 'name', 120), field('描述', 'description', 1000),
          el('div', { class: 'actions' }, button('上一张', () => choose(i - 1), { disabled: i === 0 }), button('下一张', () => choose(i + 1), { disabled: i === draft.items.length - 1 })));
      };
      drawEditor();
      pop = popup('添加表情包', el('div', {}, body, feedback), [button('取消', () => action(async () => {
        body.inert = true;
        try { await commitStickers({ stickerBatchDraft: null, stickerDraft: null }); pop.close(); draw(); }
        catch (error) { feedback.textContent = error.message; }
        finally { body.inert = false; }
      })), button('保存全部', () => action(async () => {
        feedback.textContent = '';
        const names = new Set(state.settings.stickers.map(item => item.name.trim()));
        const items = draft.items.map(item => ({ name: item.name.trim(), url: safeStickerUrl(item.url), description: item.description.trim() }));
        for (let i = 0; i < items.length; i++) {
          if (!items[i].name || !items[i].url || names.has(items[i].name)) {
            draft.selected = i; drawEditor(); feedback.textContent = !items[i].name ? '请填写表情包名字。' : !items[i].url ? '这张图片无法读取，请重新选择。' : '已有同名表情包，请换一个名字。'; return;
          }
          names.add(items[i].name);
        }
        if (state.settings.stickers.length + items.length > 500) { feedback.textContent = '最多保存 500 个表情包。'; return; }
        body.inert = true;
        try { await commitStickers({ stickers: [...state.settings.stickers, ...items], stickerBatchDraft: null, stickerDraft: null }); pop.close(); draw(); }
        catch (error) { feedback.textContent = error.message; }
        finally { body.inert = false; }
      }), { class: 'primary' })]);
    }
    const editSticker = index => {
      if (index === null && state.settings.stickerBatchDraft?.items?.length) { batchEditor(); return; }
      const old = state.settings.stickerDraft;
      const draft = old && old.index === index ? old : { index, item: { ...(index === null ? { name: '', url: '', description: '' } : state.settings.stickers[index]) } };
      state.settings.stickerDraft = draft; scheduleSave();
      const control = (key, max, placeholder, attrs = {}) => el(key === 'description' ? 'textarea' : 'input', { value: key === 'url' && localStickerUrl(draft.item.url) ? '' : draft.item[key], maxlength: max, rows: key === 'description' ? 3 : null, placeholder, onInput: e => { draft.item[key] = e.target.value; scheduleSave(); }, ...attrs });
      const field = (title, key, max, placeholder) => label(title, control(key, max, placeholder));
      const feedback = el('p', { role: 'alert', class: 'sticker-editor-error' });
      const invalid = message => { feedback.textContent = message; throw new Error(message); };
      let pop, active = true;
      const usePictures = async items => {
        if (disposed || !active || pop.open === false) return;
        if (index === null) {
          await commitStickers({ stickerBatchDraft: { items, selected: 0 } }); pop.close(); batchEditor();
        } else {
          const next = { ...draft, item: { ...draft.item, url: items[0].url } };
          await commitStickers({ stickerDraft: next }); pop.close(); editSticker(index);
        }
      };
      const pasteLinks = () => {
        let linkPop, open = true;
        const text = el('textarea', { rows: 7, maxlength: 1000000, 'aria-label': '粘贴图床链接', placeholder: index === null ? '粘贴含图片直链的文本，每批最多 9 张。' : '粘贴一个图片直链，替换当前图片。' });
        const error = el('p', { role: 'alert', class: 'sticker-editor-error' });
        const read = button('识别并预览', () => action(async () => {
          linkPop.inert = true; error.textContent = '正在识别并读取图片…';
          try {
            const items = await readStickerLinks(text.value, index === null ? 9 : 1);
            if (!open || disposed || linkPop.open === false) return;
            await usePictures(items); linkPop.close();
          } catch (failure) { error.textContent = failure.message; }
          finally { linkPop.inert = false; }
        }), { class: 'primary' });
        linkPop = popup('图床上传', el('div', {}, label('粘贴文本', text), error), [button('取消', () => linkPop.close()), read]);
        linkPop.addEventListener('close', () => { open = false; }, { once: true });
      };
      const upload = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', multiple: index === null, hidden: true, onChange: e => action(async () => {
        const files = Array.from(e.target.files || []); e.target.value = ''; if (!files.length) return;
        feedback.textContent = '正在读取图片…'; pop.inert = true;
        try {
          if (index !== null && files.length !== 1) throw new Error('修改表情包时请选择一张图片。');
          const items = await readStickerFiles(files);
          await usePictures(items);
        } catch (error) { feedback.textContent = error.message; }
        finally { pop.inert = false; }
      }) });
      const sources = el('div', { class: 'sticker-sources' }, button('本地上传', () => upload.click(), { class: 'text-button' }), button('图床上传', pasteLinks, { class: 'text-button' }), upload);
      pop = popup(index === null ? '添加表情包' : '修改表情包', el('div', {}, sources, field('表情包名字', 'name', 120, '猫猫点头'), safeStickerUrl(draft.item.url) ? thumbnail(draft.item) : null, field('描述', 'description', 1000, '开心地赞同、答应对方'), feedback),
        [button('取消', () => action(async () => {
          pop.inert = true;
          try { await commitStickers({ stickerDraft: null }); pop.close(); draw(); }
          catch (error) { feedback.textContent = error.message; }
          finally { pop.inert = false; }
        })), button('保存', () => action(async () => {
          const item = { name: draft.item.name.trim(), url: safeStickerUrl(draft.item.url.trim()), description: draft.item.description.trim() };
          feedback.textContent = '';
          if (!item.name) return invalid('请填写表情包名字。');
          if (!item.url) return invalid('请先选择本地图片或粘贴图床链接。');
          if (state.settings.stickers.some((row, i) => i !== index && row.name.trim() === item.name)) return invalid('已有同名表情包，请换一个名字。');
          if (index === null && state.settings.stickers.length >= 500) return invalid('最多保存 500 个表情包。');
          const stickers = [...state.settings.stickers]; if (index === null) stickers.push(item); else stickers[index] = item;
          await commitStickers({ stickers, stickerDraft: null }); pop.close(); draw();
        }), { class: 'primary' })]);
      pop.addEventListener('close', draw, { once: true });
      pop.addEventListener('close', () => { active = false; }, { once: true });
    };
    const inspectSticker = (index, anchor) => {
      const item = state.settings.stickers[index];
      const menu = el('div', { class: 'sticker-menu', popover: 'auto', role: 'group', 'aria-label': '表情包操作' });
      const close = () => { menu.hidePopover(); menu.remove(); };
      menu.append(button('编辑', () => { close(); editSticker(index); }), button('删除', () => {
        close(); confirm('删除表情包', `确认删除“${item.name}”吗？`, async () => {
          state.settings.stickers.splice(index, 1);
          const draft = state.settings.stickerDraft;
          if (draft?.index === index) state.settings.stickerDraft = null;
          else if (draft?.index > index) draft.index--;
          await persist();
        });
      }));
      dialog.append(menu); menu.showPopover();
      const rect = anchor.getBoundingClientRect(), box = menu.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - box.width / 2, innerWidth - box.width - 8)) + 'px';
      menu.style.top = Math.max(8, rect.bottom + box.height + 8 < innerHeight ? rect.bottom + 6 : rect.top - box.height - 6) + 'px';
      menu.addEventListener('toggle', e => { if (e.newState === 'closed') menu.remove(); });
      menu.querySelector('button').focus({ preventScroll: true });
    };
    const add = button('添加表情包', () => editSticker(null), { class: 'text-button' });
    const draw = () => {
      grid.replaceChildren(...state.settings.stickers.map((item, index) => {
        const tile = button('', e => inspectSticker(index, e.currentTarget), { class: 'sticker-tile', title: item.name || '未命名表情包', 'aria-label': '查看表情包：' + (item.name || '未命名') });
        tile.append(thumbnail(item)); return tile;
      }));
    };
    draw();
    return el('section', { class: 'settings-group sticker-library' }, el('div', { class: 'page-heading' }, el('h2', {}, '小手机表情包'), add), grid);
  }
  function syncCopies() {
    let pop;
    const copies=state.stories.filter(story=>story.syncConflict);
    const scripts=state.scripts.filter(script=>script.syncConflict);
    pop=popup('同步保留的副本',el('div',{},copies.map(story=>el('div',{class:'actions'},el('span',{},story.title),button('查看',()=>{
      if(!story.chapters.length){popup('保留的番外设定',label('番外设定',el('textarea',{rows:10,value:story.prompt,readonly:true})));return;}
      pop.close();storyId=story.id;chapterIndex=0;tab='generate';render();
    }))),scripts.map(script=>el('div',{class:'actions'},el('span',{},script.title),button('查看',()=>{pop.close();viewScript(script);}))),
    !copies.length&&!scripts.length?el('p',{},'目前没有需要查看的副本。'):null));
  }
  function syncPanel() {
    const recovery=()=>action(async()=>{
      const saved=await store.syncRecovery();
      if(!saved){notify('还没有同步前备份。');return;}
      download(libraryBackup(saved),`瞬息-同步前备份-${Date.now()}.zip`,'application/zip');
    });
    return el('div',{},
      el('label',{class:'check-row'},el('input',{type:'checkbox','aria-label':'使用期间自动同步',checked:state.settings.autoSync===true,disabled:!sync,onChange:e=>{
        state.settings.autoSync=e.target.checked;
        autoSync?.pause();scheduleSave();
        if(state.settings.autoSync){autoSync?.status('空闲后检查服务器更新。');autoSync?.wake();}
        refreshSyncStatus(sync.status);
      }}),'使用期间自动同步'),
      el('div',{class:'actions'},button('上传到云端',()=>sync?.run('upload'),{disabled:!sync}),button('从云端下载',()=>sync?.run('download'),{disabled:!sync}),button('查看保留副本',syncCopies),button('下载同步前备份',recovery)),
      el('p',{class:'muted','data-sync-status':true,role:'status',hidden:!syncStatusText()},syncStatusText()));
  }
  let privacyDialog = null;
  function confirmPrompts(groups) {
    if (disposed || privacyDialog) return false;
    return new Promise(resolve => {
      const details = groups.map(({ stories, positions, lines }, i) =>
        el('div', { class: 'prompt-review-group' },
          el('strong', {}, '第 ' + (i + 1) + ' 组 · ' + stories.length + ' 篇番外'),
          el('p', {}, '提示词第 ' + positions.join('、') + ' 项 · 第 ' + lines.join('、') + ' 行'),
          el('details', {}, el('summary', {}, '查看番外编号'), el('p', {}, stories.join('、')))));
      const consent = el('input', { type: 'checkbox' });
      const proceed = button('确认并继续', () => {
        if (consent.checked) pop.close('approved');
      }, { class: 'primary', disabled: true });
      consent.addEventListener('change', () => { proceed.disabled = !consent.checked; });
      const pop = popup('核对预设中的 key 参数', el('div', { class: 'prompt-review' },
        el('p', {}, '番外编号按将要写入的资料排序。以下提示词含 ?key= 或 &key=，可能是普通参数，也可能是访问凭据。相同提示词已合并。'),
        details,
        el('p', {}, '继续会将提示词和参数值原样存入酒馆。能读取服务器文件的人也能看到。用途不明时请取消并核对预设。'),
        el('label', { class: 'check-row' }, consent, '我已核对，允许上传以上提示词及参数值')),
      [button('取消', () => pop.close()), proceed]);
      privacyDialog = pop;
      pop.addEventListener('close', () => {
        privacyDialog = null;
        resolve(!disposed && pop.returnValue === 'approved');
      }, { once: true });
    });
  }
  let mergeDialog = null;
  function confirmMerge(report, remote, result, revision, local) {
    if (disposed || mergeDialog) return false;
    return new Promise(resolve => {
      const rows = report.rows.filter(r => r.same || r.added || r.copies).map(r => {
        const summary = r.label + ' · 新增 ' + r.added + ' · 跳过 ' + r.same + ' · 副本 ' + r.copies;
        return r.details.length ? el('details', {}, el('summary', {}, summary),
          r.details.map(text => el('p', {}, text)), r.added + r.copies > 100 ? el('small', {}, '仅展示前 100 项标题') : null)
          : el('p', {}, summary);
      });
      const pop = popup('合并预览', el('div', { class: 'prompt-review' },
        el('strong', {}, '酒馆 · 第 ' + revision + ' 版'), el('p', {}, librarySummary(remote)),
        el('strong', {}, '当前浏览器'), el('p', {}, librarySummary(local)),
        el('div', { class: 'prompt-review-group' }, rows),
        el('strong', {}, report.unchanged ? '没有需要写入的变化' : '合并后'), el('p', {}, librarySummary(result)),
        report.archived ? el('p', {}, '未收藏番外最多 10 篇。本机超出的 ' + report.archived + ' 篇会收藏到「迁入待整理」。') : null,
        report.imported.length ? el('p', {}, '还会迁入本机的' + report.imported.join('、') + '。') : null,
        report.left.length ? el('p', {}, report.left.join('、') + '仅保留在原浏览器和本机备份中。') : null,
        el('p', {}, '请先关闭其他编辑页。合并完成后，其他设备请重新打开瞬息。')),
      [button('取消', () => pop.close()), button(report.unchanged ? '完成核对' : '确认合并',
        () => pop.close('approved'), { class: 'primary' })]);
      mergeDialog = pop;
      pop.addEventListener('close', () => {
        mergeDialog = null;
        resolve(!disposed && pop.returnValue === 'approved');
      }, { once: true });
    });
  }
  async function trialStore(progress) {
    const { remote, account } = await host.tavernFiles();
    return new TavernStore(remote, { account, key: () => host.getKey(), progress, confirmPrompts });
  }
  function libraryCounts(data) {
    const chapters = data.stories.reduce((sum, story) => sum + story.chapters.length, 0);
    return [data.stories.length + ' 篇番外（' + chapters + ' 节）', data.scripts.length + ' 份剧本',
      data.scriptDrafts.length + ' 份剧本草稿', data.categories.length + ' 个分类'];
  }
  function librarySummary(data) {
    return libraryCounts(data).join(' · ');
  }
  let legacyDialog = null, cleanedHere = false, usedTavern = false;
  function storagePanel(restore) {
    const trial = store.tavern;
    const local = preference?.read();
    const canClean = trial && !preview && !cleanedHere && local !== 'cleaned';
    const drafts = state.stories.filter(story => !story.saved && story.chapters.length).length;
    const metrics = libraryCounts(state);
    metrics.splice(1, 0, drafts + ' 篇番外草稿');
    return el('section', { class: 'settings-group storage-panel' },
      el('div', { class: 'storage-heading' }, el('h2', {}, '数据与存储'),
        el('small', {}, trial ? '酒馆资料库 · 第 ' + store.head.revision + ' 版' : '浏览器资料库')),
      el('div', { class: 'storage-counts' }, metrics.map(text => el('span', {}, text))),
      el('div', { class: 'actions backup-actions' },
        button('分类导出', exportCategories),
        button('备份全部资料', () => action(async () => download(libraryBackup(state, store.health),
          '瞬息-备份-' + new Date().toISOString().slice(0, 10) + '.zip', 'application/zip'))),
        button('恢复备份', () => restore.click(), { disabled: Boolean(task) })), restore,
      el('p', { class: 'muted' }, '请定期备份全部资料，尤其是在重要修改前。'),
      !trial && host.tavernFiles ? button('迁移到酒馆', () => legacyOperation(false), { class: 'outline' }) : null,
      canClean ? el('div', { class: 'actions legacy-actions' },
        !local?.startsWith('migrated:') ? button('迁入本机旧资料', () => legacyOperation(false), { class: 'outline' }) : null,
        button('清理本机旧资料', () => legacyOperation(true), { class: 'cleanup-danger' })) : null);
  }
  async function freezeStorage(operation) {
    if (task || editing || sync?.running || restoringBackup) throw Error('请先结束生成、编辑和同步。');
    autoSync?.pause();
    clearTimeout(saveTimer); saveTimer = null; saveAgain = false;
    restoringBackup = true;
    ++catalogRequest;
    try {
      await backgroundSave;
      while (imageCommit) await imageCommit;
      await store.queue;
      if (!store.health.writable || disposed) throw Error('当前资料不可写，请重新打开。');
      await operation();
    } finally {
      restoringBackup = false;
      if (ready && !disposed) {
        if (inputDirty && !store.failed) scheduleSave();
        autoSync?.wake();
      }
    }
  }
  function confirmBackup(data, cleanup, differences) {
    if (disposed) return false;
    return new Promise(resolve => {
      const consent = el('input', { type: 'checkbox' });
      const error = el('p', { role: 'alert' });
      const proceed = button(cleanup ? '永久清理本机旧库' : '下一步，核对数量', () => {
        if (consent.checked && !differences) pop.close('approved');
      }, { class: cleanup ? 'cleanup-danger' : 'primary', disabled: true });
      consent.addEventListener('change', () => { proceed.disabled = !consent.checked; });
      const backup = button('下载本机旧资料 ZIP', () => {
        try {
          download(libraryBackup(data), '瞬息-本机旧资料-' + Date.now() + '.zip', 'application/zip');
          error.textContent = '请在下载列表确认 ZIP 已保存。';
        } catch { error.textContent = '备份生成失败，请确认已有可用备份后再继续。'; }
      }, { class: 'outline' });
      const pop = popup(cleanup ? '清理本机旧资料' : '确认本机备份', el('div', { class: 'prompt-review' },
        el('strong', {}, '当前浏览器'), el('p', {}, librarySummary(data)),
        store?.tavern ? [el('strong', {}, '酒馆资料库'), el('p', {}, librarySummary(state))] : null,
        el('p', {}, cleanup
          ? '永久删除这个浏览器中当前账号的瞬息旧库，包括历史版本、图片和同步恢复记录。ZIP 仅包含旧库当前资料。酒馆资料、其他账号、其他浏览器和独立 API 密钥不受影响。'
          : '已有最新备份可直接勾选。下一步核对数量，确认后才上传。作品快照可能包含预设、角色、世界书和聊天，请仅在可信酒馆上继续。'),
        differences ? el('strong', {}, '两端仍有不同的资料。请先核对迁入预览，避免将已修改或已删除的内容重复迁入。') : null,
        cleanup ? button('下载当前酒馆 ZIP', () => {
          try { download(libraryBackup(state), '瞬息-当前酒馆-' + Date.now() + '.zip', 'application/zip'); }
          catch { error.textContent = '酒馆备份生成失败，请先取消清理。'; }
        }, { class: 'outline' }) : null,
        preview ? el('p', {}, '模拟酒馆刷新后会清空。') : null, backup, error,
        differences ? null : el('label', { class: 'check-row' }, consent, cleanup
          ? '我已核对酒馆资料、备份本机旧资料并关闭其他页面，了解删除无法撤销'
          : '我已备份全部资料，信任当前酒馆并已关闭其他编辑页')),
      [button('取消', () => pop.close()), differences ? null : proceed]);
      legacyDialog = pop;
      pop.addEventListener('close', () => {
        legacyDialog = null;
        resolve(!disposed && !differences && pop.returnValue === 'approved');
      }, { once: true });
    });
  }
  async function legacyOperation(cleanup) {
    if (busyAction || task || editing || restoringBackup || sync?.running || loading) return notify('请先完成当前操作。');
    if (store?.tavern && store.failed) return notify('请先重试保存酒馆资料。');
    const info = el('p', { role: 'status' }, '正在核对本机资料…');
    const done = button('完成', () => pop.close(), { hidden: true });
    const pop = popup(cleanup ? '清理旧库' : '迁移旧资料', info, [done]);
    pop.inert = true;
    pop.addEventListener('cancel', e => { if (pop.inert) e.preventDefault(); });
    busyAction = true;
    const run = async () => {
      if (ready && inputDirty) { await store.save(state); inputDirty = false; }
      const server = store?.tavern ? store : null;
      if (server?.failed) throw Error('请先重试保存酒馆资料。');
      if (server) await server.assertCurrent();
      let source;
      try { source = await openLegacy(libraryLocation); }
      catch (error) {
        if (ready || cleanup || error.code !== 'NO_LEGACY' && !firstHead) throw error;
        const temporary = error.code !== 'NO_LEGACY';
        if (!await confirmDestination(null, !!firstHead, temporary)) { pop.close(); return; }
        const next = await trialStore();
        const data = firstHead ? await next.open() : (await next.migrate(emptyState(), () => {
          if (disposed) throw Error('已关闭瞬息。');
        }, undefined, undefined, null)).data;
        await initialize(false, false, 'tavern', { store: next, data });
        if (ready && !temporary && !await preference.complete()) notify('本机无法记录完成状态，刷新后可能再次提示。');
        pop.close();
        return;
      }
      try {
        const snapshot = source.data;
        if (!ready && firstHead && preference.read() === 'migrated:' + source.receipt) {
          if (!await confirmDestination(null, true)) { pop.close(); return; }
          await source.check();
          const next = await trialStore();
          const data = await next.open();
          await initialize(false, false, 'tavern', { store: next, data });
          if (ready && !await preference.complete()) notify('本机无法记录完成状态，刷新后可能再次提示。');
          pop.close();
          return;
        }
        const check = async () => {
          if (disposed) throw Error('已关闭瞬息。');
          await source.check();
        };
        const verified = cleanup && await server.load();
        const differences = cleanup && preference.read() !== 'migrated:' + source.receipt &&
          !mergeTavernLibraries(verified, tavernState(snapshot, host.getKey(), true, new Map())).report.unchanged;
        if (!await confirmBackup(snapshot, cleanup, differences)) { pop.close(); return; }
        await check();
        if (cleanup) {
          const complete = await source.clear(async () => {
            await server.assertCurrent();
            if (disposed) throw Error('已关闭瞬息。');
          });
          cleanedHere = true;
          preference.remember(true);
          info.textContent = complete ? '已清理本机旧资料，酒馆资料和独立密钥未修改。' : '旧库已清理，输入日志有变化或无法清理，已保留。';
          render();
          return;
        }
        info.textContent = '正在检查酒馆资料库…';
        const next = await trialStore(text => { info.textContent = text; });
        const expected = server?.head ?? (ready ? null : firstHead);
        const result = await next.migrate(snapshot, check, async candidate => {
          if (!expected && !await confirmDestination(snapshot, false, false, candidate)) throw Object.assign(Error('已取消迁移。'), { code: 'MERGE_CANCELLED' });
        }, (report, remote, data, revision) => confirmMerge(report, remote, data, revision, snapshot), expected);
        preference?.migrated(source.receipt);
        next.progress = () => {};
        await initialize(false, false, 'tavern', { store: next, data: result.data });
        if (!ready) { pop.close(); return; }
        const remembered = preview || await preference.complete();
        const outcome = result.unchanged ? '核对完成，酒馆库未修改' : result.merged ? '合并完成' : '迁移完成';
        info.textContent = outcome + ' · ' + librarySummary(result.data) + '。已自动进入酒馆资料库。核对无误后，可在设置里清理本机旧资料。' +
          (remembered ? '' : '本机无法保存完成标记，刷新后可能再次提示。');
      } finally { await source.close(); }
    };
    try {
      if (ready) await freezeStorage(run);
      else await run();
    } catch (error) {
      info.textContent = ['PROMPT_NOT_CONFIRMED', 'MERGE_CANCELLED'].includes(error.code)
        ? '已取消迁移。未上传本次资料。' : errorRecord(error, '旧资料', host.getKey()).message;
    } finally {
      busyAction = false;
      pop.inert = false;
      done.hidden = false;
    }
  }
  function refreshTrialStatus() {
    if (!store?.tavern || !store.health.writable) return;
    const pending = inputDirty || store.pending || store.sequence !== store.persistedSequence;
    const label = store.failed ? '尚未保存到酒馆，关闭可能丢失。'
      : store.pending ? '酒馆资料库 · 保存中…' : pending ? '酒馆资料库 · 待保存' : '酒馆资料库 · 已保存到酒馆';
    trialStatus.replaceChildren(el('span', {}, preview ? '模拟 · ' + label : label));
    if (store.failed) trialStatus.append(
      button('重试保存', () => action(() => persist()), { class: 'text-button' }),
      button('下载当前备份', () => action(async () => download(libraryBackup(state), '瞬息-本页备份.zip', 'application/zip')), { class: 'text-button' }));
  }
  function resumeEditorDraft() {
    if (!state.editorDraft) return;
    const saved = state.stories.find(story => story.id === state.editorDraft.storyId);
    const index = saved?.chapters.findIndex(ch => ch.id === state.editorDraft.chapterId) ?? -1;
    if (index >= 0) {
      tab = 'generate'; storyId = saved.id; chapterIndex = index; editing = true; editText = state.editorDraft.content;
    }
  }
  function settingsPage() {
    const s = state.settings;
    const update = (key, value) => {
      if (s[key] === value) return;
      s[key] = value;
      if (typeof value === 'number') queueInputs(null);
      else if (key === 'endpoint') scheduleDraft();
      else scheduleSave();
    };
    const settingNumber = (title, key, min, max, hint, fallback = s[key]) => label(title, el('input', { type: 'number', min, max, value: s[key] ?? fallback, onInput: e => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v) && v >= min && v <= max) update(key, Math.floor(v)); }, onChange: e => { const v = Number(e.target.value); if (!Number.isFinite(v) || v < min || v > max) { e.target.value = s[key] ?? fallback; return notify(`${title}需在 ${min}–${max} 之间。`, true); } update(key, Math.floor(v)); } }), hint);
    const topUpValue = () => s.maxAutoTopUps ?? 2;
    const topUpInput = el('input', { type: 'number', min: 1, max: 50, step: 1, value: topUpValue(), 'aria-label': '自动补足次数', onInput: e => {
      const value = Number(e.target.value);
      if (e.target.value !== '' && Number.isInteger(value) && value >= 1 && value <= 50) { update('maxAutoTopUps', value); refreshTopUpStepper(); }
    }, onChange: () => { topUpInput.value = topUpValue(); refreshTopUpStepper(); } });
    const stepTopUp = delta => { update('maxAutoTopUps', Math.max(1, Math.min(50, topUpValue() + delta))); topUpInput.value = topUpValue(); refreshTopUpStepper(); };
    const topUpMinus = button('−', () => stepTopUp(-1), { 'aria-label': '减少自动补足次数' });
    const topUpPlus = button('+', () => stepTopUp(1), { 'aria-label': '增加自动补足次数' });
    const topUpStepper = el('fieldset', { class: 'top-up-stepper', 'aria-label': '自动补足次数选择器' }, topUpMinus, topUpInput, topUpPlus);
    function refreshTopUpStepper() { topUpStepper.disabled = s.autoTopUp === false; topUpMinus.disabled = topUpValue() <= 1; topUpPlus.disabled = topUpValue() >= 50; }
    refreshTopUpStepper();
    const keyInput = el('input', { type: 'password', autocomplete: 'off', value: host.getKey(), placeholder: 'API Key', onInput: e => { try { host.setKey(e.target.value.trim()); } catch (error) { report(error); } } });
    const apiActions = el('div', { class:'api-actions' });
    const connectionStatus = el('small', { class:'model-status', role:'status', 'data-connection-status':true });
    const connectionKey=()=>JSON.stringify([s.apiMode,s.endpoint,s.model]);
    const testConnection = button('测试连接', () => action(async () => {
      if (task) throw new Error('请先完成当前生成。');
      const tested=connectionKey();testConnection.disabled=true;
      connectionStatus.textContent='正在测试连接…';
      try {
        await probeConnection(host,s);
        connectionStatus.textContent=connectionKey()===tested?'连接测试成功。':'连接设置已改变，请重新测试。';
      } catch(error) {
        report(error,'测试连接');
        connectionStatus.textContent=connectionKey()===tested?state.errors[0].message:'连接设置已改变，请重新测试。';
      } finally { testConnection.disabled=false; }
    }), { class:'outline' });
    const apiFields = el('div');
    const refreshApiFields = () => {
      apiActions.replaceChildren(testConnection);
      if (s.apiMode !== 'independent') { apiFields.replaceChildren(el('p', { class: 'muted' }, '支持酒馆 Chat Completion 连接。正文生成时等待；可在独立 API 下同时生成。')); return; }
      const modelsArea = el('div');
      const refreshModels = () => {
        const values = s.modelsEndpoint === s.endpoint ? [...s.models] : [];
        if (s.model && !values.includes(s.model)) values.unshift(s.model);
        modelsArea.replaceChildren(dropdownField('模型', singleChoice('选择模型', [{ value: '', label: values.length ? '请选择模型' : '请先拉取模型' }, ...values.map(value => ({ value, label: value }))], s.model, value => update('model', value))));
      };
      const fetchModels = button('拉取模型', async () => {
        const endpoint = s.endpoint, controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        fetchModels.disabled = true; fetchModels.textContent = '拉取中…'; modelStatus.textContent = '';
        try {
          const models = await host.listModels(endpoint, { signal: controller.signal });
          if (s.endpoint !== endpoint) return;
          s.models = models; s.modelsEndpoint = endpoint;
          if (!models.includes(s.model)) s.model = '';
          await persist(); refreshModels(); modelStatus.textContent = '已拉取 ' + models.length + ' 个模型，请选择。';
        } catch (error) { if (error.name === 'AbortError') error = new Error('拉取模型超时，请稍后重试。'); report(error, '拉取模型'); modelStatus.textContent = state.errors[0].message; }
        finally { clearTimeout(timer); fetchModels.disabled = false; fetchModels.textContent = '拉取模型'; }
      }, { class: 'outline' });
      const modelStatus = el('small', { class: 'model-status', 'aria-live': 'polite' });
      refreshModels();
      apiActions.replaceChildren(fetchModels, testConnection);
      apiFields.replaceChildren(el('div', { class: 'form-grid' }, label('API 地址', el('input', { type: 'url', placeholder: 'https://example.com/v1', value: s.endpoint, onInput: e => { update('endpoint', e.target.value); s.model = ''; refreshModels(); } })), label('API 密钥', keyInput, '密钥保存在当前浏览器，不进入番外、主题或备份。'), modelsArea), modelStatus);
    };
    const apiChoice = singleChoice('生成连接', [{ value: 'main', label: '跟随主 API · 与正文轮流生成' }, { value: 'independent', label: '独立 API · 可与正文同时请求' }], s.apiMode, value => { update('apiMode', value); refreshApiFields(); });
    refreshApiFields();
    const restore = el('input', { type: 'file', accept: '.json,.zip,application/json,application/zip', hidden: true, onChange: e => action(async () => {
      const file = e.target.files?.[0]; if (!file) return;
      const incoming = limitDraftStories(await restoreLibraryBackup(file)); incoming.themes = incoming.themes.map(validateTheme);
      // Restoring a different device's backup must never opt this device in.
      if(Object.hasOwn(state.settings,'autoSync'))incoming.settings.autoSync=state.settings.autoSync;else delete incoming.settings.autoSync;
      confirm('恢复备份', `将替换当前资料库为 ${incoming.stories.length} 篇番外、${incoming.scripts.length} 份剧本、${incoming.categories.length} 个分类。恢复前会自动下载当前备份。`, async () => {
        if (task) throw new Error('请先停止生成再恢复备份。');
        download(libraryBackup(state,store.health), `瞬息-恢复前备份-${Date.now()}.zip`, 'application/zip');
        restoringBackup=true;autoSync?.pause();clearTimeout(saveTimer);saveTimer=null;saveAgain=false;
        let saved=false;
        const checkRoute=()=>{if(store.tavern)return;try{const route=libraryLocation.current();if(route.scope!==store.scope||route.databaseName!==store.databaseName)throw Error('资料库入口已变化，请重新打开瞬息后再恢复。');}catch(error){error.code='LIBRARY_LOCATION_CHANGED';throw error;}};
        try{
          await backgroundSave;while(imageCommit)await imageCommit;
          checkRoute();await store.save(incoming,{syncMeta:null});saved=true;
          const verified=await store.load();
          if(!store.health.writable)throw Error('恢复资料未通过重新读取检查，原记录已保留。');
          checkRoute();state=verified;inputDirty=false;store.onStatus?.();
          storyId = state.stories[0]?.id || null; root.dataset.theme = launcher.dataset.theme = state.settings.theme; launcher.hidden = !state.settings.launcherEnabled; nativePanel?.sync(state.settings.launcherEnabled, false, state.settings.generationSound !== false); render(); notify('备份已恢复并确认保存。');
        }catch(error){
          if(saved||error.code==='LIBRARY_LOCATION_CHANGED'){store.health={kind:'unavailable',writable:false,issues:[{stage:error.code==='LIBRARY_LOCATION_CHANGED'?'location':'restore'}]};store.onHealth?.(store.health);}
          throw error;
        }finally{restoringBackup=false;}
      });
    }) });
    return el('section', { class: 'page settings-page' }, el('div', { class: 'page-heading' }, el('h1', {}, '设置'), button('刷新酒馆资料', () => refreshCatalog(), { class: 'text-button' })),
      el('section', { class: 'settings-group' }, el('h2', {}, '人物与资料'),
        el('div', { class: 'sources-compact' }, sourceRow('当前角色', el('div', { class: 'source-text' }, el('strong', {}, catalog.currentCharacter || '未打开角色聊天'))),
          sourceRow('当前面具', el('div', { class: 'source-text persona-current' }, el('strong', {}, s.personaMode === 'custom' ? s.customPersonaName || '我' : catalog.currentPersona || '我'), (() => { const arrow = button('', editPersona, { class: 'source-arrow icon-button', 'aria-label': '编辑当前面具' }); arrow.innerHTML = phoneIcon('arrow'); return arrow; })())),
          sourceSelector('preset'), regexSelector(), regexSelector('character'), sourceSelector('book')),
        el('div', { class: 'context-row' }, el('label', { class: 'check-row' }, el('input', { type: 'checkbox', checked: s.readContext, onChange: e => { update('readContext', e.target.checked); render(); } }), '读取正文上下文'),
          el('input', { type: 'number', min: 1, max: 200, value: s.contextCount, disabled: !s.readContext, 'aria-label': '读取最近消息数', onChange: e => { update('contextCount', Math.min(200, Math.max(1, Math.floor(Number(e.target.value)) || 10))); e.target.value = s.contextCount; } }), el('small', {}, '条'),
          el('label', { class: 'check-row' }, el('input', { type: 'checkbox', checked: s.autoInjectMemory !== false, onChange: e => update('autoInjectMemory', e.target.checked) }), '自动注入记忆插件'))),
      el('section', { class: 'settings-group' }, el('h2', {}, '生成参数'),
        el('div', { class: 'parameter-pair' }, settingNumber('目标正文字数', 'words', 100, 20000), settingNumber('目标消息条数', 'targetMessages', 1, 1000)),
        el('div', { class: 'parameter-pair top-up-options' }, el('label', { class: 'top-up-toggle' }, el('input', { type: 'checkbox', checked: s.autoTopUp !== false, onChange: e => { update('autoTopUp', e.target.checked); refreshTopUpStepper(); } }), el('span', {}, '开启自动补足字数')), el('div', { class: 'top-up-setting' }, el('span', {}, '自动补足'), topUpStepper, el('span', {}, '次'))),
        el('div', { class: 'parameter-pair reply-parameters' }, settingNumber('最大回复token', 'maxTokens', 128, 200000), el('label', { class: 'stream-setting' }, el('input', { type: 'checkbox', checked: s.stream, onChange: e => update('stream', e.target.checked) }), el('span', {}, '流式传输')))),
      el('section', { class: 'settings-group' }, el('h2', {}, 'API'), dropdownField('生成连接', apiChoice), apiFields, apiActions, connectionStatus),
      stickerLibrary(),
      storagePanel(restore),
      store.tavern ? null : el('section', { class: 'settings-group' }, el('h2', {}, '云同步'), syncPanel()),
      el('section', { class: 'settings-group update-group' }, el('h2', {}, '更新'), el('p', {}, `当前版本 · ${VERSION}`), el('p', { class: 'muted' }, '酒馆存储测试版 · 同一账号请勿同时编辑。'), button('检查更新', () => action(async () => { notify('正在检查更新…'); notify(await host.checkUpdate()); }))),
      el('section', { class: 'settings-group' }, el('div', { class: 'error-heading' }, el('h2', {}, '报错记录'), button('复制存储诊断', () => copyLibraryDiagnostic(store.journalDiagnostic(state)), { class: 'text-button storage-diagnostic' })), el('div', { class: 'error-list', 'aria-live': 'polite' }, errorRows())));
  }
  function exportCategories() {
    const choices = [...state.categories, { id: 'uncategorized', name: '未分类' }], selected = new Set(choices.map(c => c.id));
    let pop; pop = popup('按分类导出', el('div', {}, el('p', {}, 'ZIP 解压后按分类展示，同篇在多个分类下各保留一份。阅读文件不展示标签。'), el('div', { class: 'choice-list' }, choices.map(c => el('label', { class: 'check-row' }, el('input', { type: 'checkbox', checked: true, onChange: e => e.target.checked ? selected.add(c.id) : selected.delete(c.id) }), c.name))), el('small', {}, '导出 HTML 自带阅读样式；外部图片仍需网络。本功能不是完整备份。')), [button('取消', () => pop.close()), button('导出 ZIP', () => action(async () => {
      if (!selected.size) throw new Error('请至少选择一个分类。');
      download(makeZip(categoryFiles(state, [...selected])), `瞬息-分类导出-${new Date().toISOString().slice(0, 10)}.zip`, 'application/zip'); pop.close(); notify('分类导出已开始下载。');
    }), { class: 'primary' })]);
  }
  function placeLauncher() {
    if (launcher.parentElement !== root) return; // The collector owns docked positioning.
    const position = state?.settings.launcher || {}, size = 32;
    const x = Math.max(8, Math.min(innerWidth - size - 8, position.x ?? innerWidth - size - 18));
    const y = Math.max(8, Math.min(innerHeight - size - 8, position.y ?? innerHeight * 0.65));
    launcher.style.left = `${x}px`; launcher.style.top = `${y}px`;
  }
  let drag = null, wasDragged = false;
  launcher.addEventListener('pointerdown', e => { if (!ready || e.button !== 0 || launcher.parentElement !== root) return; drag = { x: e.clientX, y: e.clientY, left: parseFloat(launcher.style.left), top: parseFloat(launcher.style.top) }; wasDragged = false; launcher.setPointerCapture(e.pointerId); });
  launcher.addEventListener('pointermove', e => { if (!drag || launcher.parentElement !== root) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) < 6 && !wasDragged) return; wasDragged = true; state.settings.launcher = { x: drag.left + dx, y: drag.top + dy }; placeLauncher(); });
  launcher.addEventListener('pointerup', () => { if (wasDragged && !store?.tavern) scheduleSave(); drag = null; });
  launcher.addEventListener('pointercancel', () => { drag = null; });
  launcher.addEventListener('click', e => { if (wasDragged) { e.stopImmediatePropagation(); e.preventDefault(); wasDragged = false; } }, true);
  const launcherObserver = new MutationObserver(() => {
    drag = null; wasDragged = false;
    if (launcher.parentElement === root) placeLauncher();
  });
  launcherObserver.observe(root, { childList: true });
  const flushInputs = () => { if (!ready || store.tavern || disposed || restoringBackup || !inputDirty || imageCommit || !store.health.writable) return; try { store.checkpoint(state); } catch (error) { report(error, '保存'); } };
  const onVisibilityChange = () => { if (document.visibilityState === 'hidden') { autoSync?.pause(); flushInputs(); if(ready&&inputDirty&&!restoringBackup&&store?.health.writable)saveWhenIdle().catch(report); } else autoSync?.wake(); };
  const onOnline = () => autoSync?.wake();
  const onOffline = () => { autoSync?.pause(); if(state?.settings.autoSync)autoSync?.status('网络已断开 · 有修改尚未同步时，将在联网并空闲后重试。'); };
  const beforeUnload = e => { flushInputs(); if (task || editing || restoringBackup || store?.tavern && (inputDirty || store.failed || store.pending)) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('resize', placeLauncher); window.addEventListener('beforeunload', beforeUnload);
  launcher.hidden = false;
  try { nativePanel = host.mountSettingsPanel?.({ enabled: !launcher.hidden, setEnabled: setLauncherEnabled, setSoundEnabled, disabled: true }); } catch (error) { report(error); }
  try { wandEntry = host.mountWandEntry?.({ open }); } catch (error) { report(error); }
  window.addEventListener('pagehide', flushInputs); document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online',onOnline);window.addEventListener('offline',onOffline);
  function syncStatusText(){
    if(!sync)return '';
    if(sync.running&&!sync.automatic)return sync.status.text;
    if(state.settings.autoSync){
      const text=autoSync?.text||'';
      if(/失败/.test(text))return text;
      if(/有修改尚未同步/.test(text))return '有修改尚未同步';
      return /^(正在|已自动同步)/.test(text)?text:'';
    }
    return sync.status.automatic||sync.status.kind==='idle'?'':sync.status.text;
  }
  const refreshSyncStatus = value => {
    if(!sync?.running&&!value.automatic&&autoSync){autoSync.text=value.text;}
    for(const node of shadow.querySelectorAll('[data-sync-status]')){const text=syncStatusText();node.textContent=text;node.hidden=!text;}
    // Prevent edits while awaiting the atomic commit. Closing/reloading still leaves
    // the last committed library or its pending-input journal recoverable.
    const busy=value.kind==='syncing'&&!value.automatic;content.inert=busy;nav.inert=busy;themeButton.disabled=busy;
    if(ready)applyReadOnly();
  };
  function initializeSync() {
  if (!store.tavern && (!host.tavernFiles || preview) && host.libraryRemote && store.health.writable) {
    sync=new LibrarySync({store,remote:host.libraryRemote(),getState:()=>state,prepare:persist,
      canApply:()=>!disposed&&!task&&!editing&&!busyAction&&!shadow.querySelector('.popup[open]'),
      canApplyShared:shared=>{
        // Do not reload a running HTML game or scripted card when another device
        // updates this work. Other works can still merge without touching its frame.
        const page=panes.get('generate')?.page;
        const live=page?.querySelector('iframe.html-frame,iframe.prose-frame[sandbox*="allow-scripts"]');
        return !live||equalSync(current(),shared.stories.find(story=>story.id===storyId));
      },
      onStatus:refreshSyncStatus,onError:error=>report(error,'跨设备同步'),
      apply:async(shared,metadata,guard)=>{
        const changed=!equalSync(sharedState(state),shared),next=applyShared(state,shared);
        const recovery=changed||!await store.syncRecovery();
        await store.save(next,{syncMeta:metadata,recovery,...guard});
        state=next;
        nativePanel?.sync(!launcher.hidden, !store.health.writable, state.settings.generationSound !== false);
        if(!state.stories.some(story=>story.id===storyId))storyId=state.stories[0]?.id||null;
        chapterIndex=Math.min(chapterIndex,Math.max(0,(current()?.chapters.length||1)-1));
        root.dataset.theme=launcher.dataset.theme=state.settings.theme;themeButton.replaceChildren(windowIcon(state.settings.theme));
        if(changed&&!disposed)render(sync.automatic);
      }
    });
    autoSync=new AutoSync({sync,enabled:()=>ready&&!restoringBackup&&store.health.writable&&state.settings.autoSync===true,
      active:()=>!disposed&&dialog.open&&document.visibilityState!=='hidden'&&navigator.onLine!==false,
      idle:()=>store.persistedSequence===store.sequence&&!task&&!editing&&!busyAction&&!imageCommit&&!saveTimer&&!shadow.querySelector('.popup[open]')&&!openDropdowns.size&&!dialog.classList.contains('reading-fullscreen')&&!shadow.activeElement?.matches('textarea,input:not([type=checkbox]):not([type=radio]),select,[contenteditable],iframe'),
      dirty:()=>!equalSync(sharedState(state),store.syncMeta?.base),onStatus:()=>refreshSyncStatus(sync.status)});
    store.onSaved=()=>autoSync?.saved();
    autoSync.wake();
  }
  }
  let firstHead = null;
  function showFirstRun(head) {
    firstHead = head;
    content.replaceChildren(el('section', { class: 'page startup-page migration-guide' },
      el('h1', {}, '瞬息 1.3.0 · 存储重构'),
      el('p', {}, '瞬息已升级存储方式。今后，番外、剧本和设置将保存在当前酒馆账号的部署空间。请在每个存有旧资料的浏览器上分别完成以下步骤。'),
      el('ol', { class: 'prompt-review' },
        el('li', {}, el('strong', {}, '进入浏览器资料库，确认备份'), el('p', {}, '请备份全部资料。已有最新备份可直接勾选，无需重复下载。')),
        el('li', {}, el('strong', {}, '核对迁移数量'), el('p', {}, head ? '已找到酒馆资料库。请对照两端数量，检查新增、跳过和保留副本的作品。' : '将核对当前浏览器的资料以及迁入酒馆后的预计数量。')),
        el('li', {}, el('strong', {}, '再次确认迁移或合并'), el('p', {}, '确认后写入酒馆，重新读取并校验。成功后会自动进入，以后无需再选库。'))),
      el('p', {}, '请先关闭其他编辑页面。新用户也请先检查本机，空库无需备份。不确定如何操作时，请前往社区获取帮助。'),
      el('div', { class: 'actions' },
        button('进入浏览器资料库', () => legacyOperation(false), { class: 'primary' }),
        button('暂不迁移', () => dialog.close(), { class: 'outline' }))));
  }
  function confirmDestination(data, existing = false, unavailable = false, candidate = null) {
    if (disposed) return false;
    return new Promise(resolve => {
      const message = data ? '核对无误后，确认将这份资料迁入当前酒馆。原浏览器资料不会自动删除。'
        : unavailable ? '本机旧资料无法读取。可以暂时进入已验证的酒馆库，本次不会标记迁移完成。'
        : existing ? '本机没有待迁移的资料。将直接使用当前账号已有的酒馆资料库。'
        : '本机没有待迁移的资料。确认后将在当前账号新建酒馆资料库。';
      const pop = popup(data ? '核对迁移数量' : '确认资料库', el('div', { class: 'prompt-review' },
        el('p', {}, message), data ? [el('strong', {}, '浏览器资料'), el('p', {}, librarySummary(data)),
          el('strong', {}, '预计迁入酒馆'), el('p', {}, librarySummary(candidate))] : null),
      [button('取消', () => pop.close()), button(data ? '确认迁移' : existing ? '进入酒馆资料库' : '确认新建',
        () => pop.close('approved'), { class: 'primary' })]);
      legacyDialog = pop;
      pop.addEventListener('close', () => {
        legacyDialog = null;
        resolve(!disposed && pop.returnValue === 'approved');
      }, { once: true });
    });
  }
  function renderStartup() {
    if (disposed) return;
    nav.replaceChildren(); themeButton.disabled = true;
    const message = startupError ? errorRecord(startupError, '启动', host.getKey()).message : '正在读取资料…';
    content.replaceChildren(el('section', { class: 'page startup-page', 'aria-busy': !startupError },
      el('h1', {}, startupError ? '资料暂时无法打开' : '正在读取资料…'),
      startupError ? el('p', { class: 'startup-message', role: 'alert' }, message) : null,
      startupError ? el('p', { class: 'muted' }, libraryAttempted ? '可以继续使用新的本地资料库，旧资料单独保留。' : host.tavernFiles && !preview ? '请检查酒馆登录状态、连接和文件权限后重试。不会切换到浏览器旧库。' : '请检查扩展文件与浏览器权限后重试。') : null,
      startupError ? el('div', { class: 'actions' }, libraryAttempted ? button('继续使用瞬息', () => initialize(true), { class: 'primary' }) : null,
        button('重试', () => initialize(), { class: 'outline' }),startupDiagnostic ? button('复制诊断',()=>copyLibraryDiagnostic(startupDiagnostic),{class:'text-button'}) : null) : null));
  }
  function initialize(fresh = false, recoverInterrupted = false, target = '', prepared = null) {
    if (loading || disposed || ready && store.health.writable && !target) return loading;
    if (task) { stop(); notify('正在停止生成，请稍后再试。'); return; }
    ready = false; protection.hidden = true; protection.replaceChildren(); trialStatus.replaceChildren(); libraryAttempted = false;
    ++catalogRequest;
    if (target) {
      category = 'all'; tag = query = scriptTag = scriptQuery = ''; tab = 'generate'; continuationOpen = false;
      for (const selection of Object.values(selections)) { selection.active = false; selection.ids.clear(); }
      generationError = null; status.textContent = '';
    }
    autoSync?.dispose(); autoSync = null; sync?.dispose(); sync = null;
    clearTimeout(saveTimer); saveTimer = null; saveAgain = false;
    editing = false; editText = ''; storyId = null; chapterIndex = 0;
    startupError = null; startupDiagnostic = null; renderStartup();
    // Defer work until loading holds the promise, so repeated clicks share one attempt.
    loading = Promise.resolve().then(async () => {
      let phase = 'open';
      try {
        if (disposed) return;
        if (stylesheet === null) {
          const response = await fetch(new URL('../style.css', import.meta.url));
          if (!response.ok) throw new Error('瞬息样式文件加载失败，请检查扩展目录是否完整。');
          stylesheet = await response.text();
        }
        if (disposed) return;
        startupStyle.textContent = stylesheet;
        if (store) await store.close(); if (disposed) return;
        if (host.tavernFiles && !preview && !prepared) {
          const next = await trialStore();
          const head = await next.index();
          const completed = usedTavern || await preference.completed();
          if (!head && (completed || preference.read() || target === 'tavern')) {
            throw Error('无法找到曾经使用的酒馆资料库，请核对账号、地址和服务器文件后重试。');
          }
          if (disposed) return;
          host.notifyOnStartup?.(!completed, () => { if (!disposed) open(); });
          if (!head || !completed) {
            showFirstRun(head);
            return;
          }
          prepared = { store: next, data: await next.open() };
        }
        libraryAttempted = !prepared;
        phase = 'location';
        const route = prepared ? null : fresh ? libraryLocation.next() : libraryLocation.current();
        store = prepared?.store || new LibraryStore(route.scope, undefined, null, { databaseName: route.databaseName });
        if (store.tavern) {
          store.enableEditing();
          store.onStatus = refreshTrialStatus;
          usedTavern = true;
          if (!preview) preference.remember();
        }
        store.onHealth=health=>{if(ready&&!health.writable){autoSync?.pause();task?.controller.abort();applyReadOnly();}};
        phase = 'open';
        let loaded = prepared?.data || await store.open({recoverInterrupted,deferInputSave:true});
        if (disposed) return;
        phase = 'startup-validation';
        loaded.themes = loaded.themes.map(validateTheme);
        if(!store.tavern && store.health.writable){
          const retained=limitDraftStories(loaded),migrated=migrateStickerCatalogue(retained.settings);
          if(retained!==loaded||migrated||store.recoveredCheckpoint){
            try{await store.save(retained,{waitForLock:true});loaded=retained;}
            catch(error){if(error.code!=='STORAGE_CONFLICT')throw error;loaded=await store.load({skipInputRecovery:true});loaded.themes=loaded.themes.map(validateTheme);store.notices?.add('input-deferred');}
          }else loaded=retained;
        }
        if (disposed) return;
        if (fresh) {
          if (!store.health.writable) throw new Error('新的资料库暂时无法使用，请重试。');
          await store.save(loaded); if (disposed) return;
          phase = 'location'; libraryLocation.activate(route);
        }
        state = loaded;inputDirty=false; storyId = state.stories[0]?.id || null;
        if (store.health.writable) resumeEditorDraft();
        ready = true;
        root.dataset.theme = launcher.dataset.theme = state.settings.theme;
        launcher.hidden = state.settings.launcherEnabled === false;
        nativePanel?.sync(!launcher.hidden, !store.health.writable, state.settings.generationSound !== false);
        themeButton.disabled = !store.health.writable; themeButton.replaceChildren(windowIcon(state.settings.theme));
        placeLauncher(); content.replaceChildren(); panes.clear(); render();
        if (store.tavern) refreshTrialStatus(); else initializeSync();
        if (fresh) notify('已进入新的本地资料库，可以继续使用瞬息。');
        else if(store.notices?.has('interrupted'))notify('上次保存被打断，已恢复最近确认的资料；未完成内容另行保留，上次修改可能未保存。');
        else if(store.notices?.has('previous'))notify('旧保留副本无法完整读取，当前资料已通过检查，可以正常使用。');
        else if(store.notices?.has('input-deferred'))notify('另一页面正在保存或资料已更新，本次未回放输入草稿；原输入记录仍保留。');
      } catch (error) {
        const diagnostic=store?.diagnostic?.();
        if(diagnostic)startupDiagnostic={...diagnostic,stages:phase==='location'?{location:1}:Object.keys(diagnostic.stages||{}).length?diagnostic.stages:{[phase]:1}};
        ready = false; state = null; editing = false; editText = ''; storyId = null; chapterIndex = 0; panes.clear();
        nativePanel?.sync(!launcher.hidden, true);
        autoSync?.dispose();autoSync=null;sync?.dispose(); sync = null;
        await store?.close().catch(() => {}); store = null;
        if (!disposed) { startupError = error; renderStartup(); }
      } finally { loading = null; }
      if (ready && !disposed) await refreshCatalog(false);
    });
    return loading;
  }
  placeLauncher(); renderStartup();
  host.onCharacterChange?.(() => { if (ready) refreshCatalog(false); });
  if (preview) open();
  const initialLoad = initialize();
  return { open, ready: initialLoad, retry: initialize, async dispose() { disposed = true; privacyDialog?.close(); mergeDialog?.close(); legacyDialog?.close(); autoSync?.dispose(); finishedSound.dispose(); wandEntry?.dispose(); fullscreen.dispose(); sync?.dispose(); stop(); launcherObserver.disconnect(); filterObserver.disconnect(); filterLayouts.clear(); clearTimeout(saveTimer); clearTimeout(noticeTimer); if (imageCommit) await imageCommit.catch(() => {}); if (ready&&store.health.writable&&inputDirty&&!restoringBackup) await store.save(state).catch(() => {}); await store?.close(); host.dispose(); window.removeEventListener('message', onReaderMessage); window.removeEventListener('resize', placeLauncher); window.removeEventListener('beforeunload', beforeUnload); window.removeEventListener('pagehide', flushInputs); document.removeEventListener('visibilitychange', onVisibilityChange); window.removeEventListener('online',onOnline);window.removeEventListener('offline',onOffline);nativePanel?.dispose(); launcher.remove(); removeLauncherStyle(); root.remove(); } };
}
