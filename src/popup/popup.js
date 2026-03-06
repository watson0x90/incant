import { STORAGE_KEYS } from '../lib/constants.js';

const $ = (sel) => document.querySelector(sel);

async function init() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.INCANTATIONS,
    STORAGE_KEYS.SETTINGS,
  ]);

  const incantations = data[STORAGE_KEYS.INCANTATIONS] || [];
  const settings = data[STORAGE_KEYS.SETTINGS] || { enabled: true };

  // Active count
  const activeCount = incantations.filter(
    (inc) => !inc.status || inc.status === 'active'
  ).length;
  $('#active-count').textContent = `${activeCount} active incantation${activeCount !== 1 ? 's' : ''}`;

  // Toggle
  const toggle = $('#toggle-enabled');
  const label = $('#status-label');
  toggle.checked = settings.enabled;
  label.textContent = settings.enabled ? 'Enabled' : 'Disabled';

  toggle.addEventListener('change', async () => {
    const enabled = toggle.checked;
    label.textContent = enabled ? 'Enabled' : 'Disabled';
    const current = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const updated = { ...(current[STORAGE_KEYS.SETTINGS] || {}), enabled };
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: updated });
  });
}

// Open Spellbook
$('#btn-open-spellbook').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

init();
