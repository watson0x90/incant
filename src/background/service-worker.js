import { SpellBook } from '../lib/storage.js';
import { STORAGE_KEYS } from '../lib/constants.js';

// Initialize storage with defaults on install or update
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install' || details.reason === 'update') {
    try {
      await SpellBook.initialize();
      console.log(`[Incant] Extension ${details.reason}. Storage initialized.`);

      // Migrate: strip leading / from shortcuts (v0.1 -> v0.2 format change)
      if (details.reason === 'update') {
        await migrateStripSlashPrefix();
      }
    } catch (err) {
      console.error(`[Incant] Failed to initialize storage:`, err);
    }
  }
});

/**
 * One-time migration: remove leading / from shortcuts.
 * Shortcuts are now stored bare (e.g., "greeting" not "/greeting").
 */
async function migrateStripSlashPrefix() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.INCANTATIONS);
  const list = data[STORAGE_KEYS.INCANTATIONS];
  if (!Array.isArray(list)) return;

  let changed = false;
  for (const inc of list) {
    if (typeof inc.shortcut === 'string' && inc.shortcut.startsWith('/')) {
      inc.shortcut = inc.shortcut.slice(1);
      changed = true;
    }
  }

  if (changed) {
    await chrome.storage.local.set({ [STORAGE_KEYS.INCANTATIONS]: list });
    console.log('[Incant] Migrated shortcuts: stripped / prefix.');
  }
}
