// Horae's public, synchronous API returns data for the currently open chat.
function hasMemory(value) {
  if (typeof value === 'string') return Boolean(value.trim());
  if (typeof value === 'number' || typeof value === 'boolean') return true;
  return value != null && typeof value === 'object' && Object.values(value).some(hasMemory);
}

export function readHoraeMemory(root = globalThis) {
  try {
    const api = root.Horae;
    if (api?.isEnabled?.() !== true || typeof api.getLatestState !== 'function' || typeof api.getEvents !== 'function') return null;
    const state = api.getLatestState();
    // Horae 1.12.7 traverses oldest first and stops as soon as its limit is reached.
    const timeline = api.getEvents();
    if (!Array.isArray(timeline) || (state != null && (typeof state !== 'object' || Array.isArray(state)))) return null;
    const events = timeline.slice(-10);
    const sections = [];
    if (hasMemory(state)) sections.push('当前世界状态：' + JSON.stringify(state));
    if (hasMemory(events)) sections.push('最近时间线事件：' + JSON.stringify(events));
    return sections.length ? { role: 'system', content: ['【Horae 当前记忆】以下是当前酒馆聊天的剧情参考资料。', ...sections].join('\n') } : null;
  } catch {
    return null;
  }
}
