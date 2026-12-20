// Native settings container verified against SillyTavern 1.18.0 public/index.html.
export function mountExtensionPanel({ enabled, setEnabled, soundEnabled = true, setSoundEnabled, disabled = false }, container = document.getElementById('extensions_settings')) {
  if (!container) throw new Error('未找到酒馆扩展设置区域，请刷新页面后重试。');
  const panel = document.createElement('div');
  panel.id = 'shunxi-native-settings';
  panel.className = 'extension_container';
  const drawer = document.createElement('div'); drawer.className = 'inline-drawer';
  const heading = document.createElement('div');
  heading.className = 'inline-drawer-toggle inline-drawer-header';
  const title = document.createElement('b'); title.textContent = '瞬息 · 番外小剧场';
  const icon = document.createElement('div'); icon.className = 'fa-solid fa-circle-chevron-down inline-drawer-icon down';
  heading.append(title, icon);
  const content = document.createElement('div'); content.className = 'inline-drawer-content';
  function option(label, checked, onChange) {
    const row = document.createElement('label');
    row.className = 'checkbox_label';
    const input = document.createElement('input');
    input.type = 'checkbox'; input.checked = checked; input.disabled = disabled;
    input.addEventListener('change', () => onChange(input.checked));
    row.append(input, document.createTextNode(label));
    content.append(row);
    return input;
  }
  const launcher = option('开启悬浮窗入口', enabled, setEnabled);
  const sound = option('开启生成提示音', soundEnabled, setSoundEnabled);
  // SillyTavern owns the delegated click handler, animation, icon font and theme styles.
  drawer.append(heading, content); panel.append(drawer); container.append(panel);
  return {
    sync(value, disabled = false, soundEnabled = sound.checked) {
      launcher.checked = value; sound.checked = soundEnabled;
      launcher.disabled = sound.disabled = disabled;
    },
    dispose() { panel.remove(); },
  };
}
