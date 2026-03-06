import { SpellBook } from '../lib/storage.js';
import { GrimoireLock } from '../lib/crypto.js';

// --- State ---
let incantations = [];
let categories = [];
let settings = {};
let editingId = null; // null = create, string = editing

// --- DOM Refs ---
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// --- Custom Select Component ---
function initCustomSelects() {
  $$('.custom-select').forEach((select) => {
    const trigger = select.querySelector('.custom-select-trigger');
    const dropdown = select.querySelector('.custom-select-dropdown');

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      // Close all other open selects
      $$('.custom-select.open').forEach((s) => {
        if (s !== select) closeCustomSelect(s);
      });
      if (select.classList.contains('open')) {
        closeCustomSelect(select);
      } else {
        select.classList.add('open');
        requestAnimationFrame(() => {
          dropdown.classList.add('visible');
        });
      }
    });

    dropdown.addEventListener('click', (e) => {
      const li = e.target.closest('li');
      if (!li) return;
      selectOption(select, li);
    });

    // Keyboard navigation
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!select.classList.contains('open')) {
          select.classList.add('open');
          requestAnimationFrame(() => dropdown.classList.add('visible'));
        }
        const items = [...dropdown.querySelectorAll('li')];
        const focused = dropdown.querySelector('li.focused') || dropdown.querySelector('li.selected');
        let idx = items.indexOf(focused);
        if (e.key === 'ArrowDown') idx = Math.min(idx + 1, items.length - 1);
        else idx = Math.max(idx - 1, 0);
        items.forEach((l) => l.classList.remove('focused'));
        items[idx].classList.add('focused');
        items[idx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && select.classList.contains('open')) {
        e.preventDefault();
        const focused = dropdown.querySelector('li.focused') || dropdown.querySelector('li.selected');
        if (focused) selectOption(select, focused);
      }
    });
  });

  // Close on outside click
  document.addEventListener('click', () => {
    $$('.custom-select.open').forEach((s) => closeCustomSelect(s));
  });
}

function selectOption(select, li) {
  const dropdown = select.querySelector('.custom-select-dropdown');
  select.dataset.value = li.dataset.value;
  select.querySelector('.custom-select-label').textContent = li.textContent;
  dropdown.querySelectorAll('li').forEach((l) => l.classList.remove('selected', 'focused'));
  li.classList.add('selected');
  closeCustomSelect(select);
  select.dispatchEvent(new Event('change'));
}

function closeCustomSelect(select) {
  const dropdown = select.querySelector('.custom-select-dropdown');
  dropdown.classList.remove('visible');
  setTimeout(() => {
    select.classList.remove('open');
  }, 150);
}

// Helper to get/set custom select value
function getCustomSelectValue(id) {
  return $(`#${id}`).dataset.value;
}

function setCustomSelectOptions(id, options, currentValue) {
  const select = $(`#${id}`);
  const dropdown = select.querySelector('.custom-select-dropdown');
  const label = select.querySelector('.custom-select-label');

  dropdown.innerHTML = options.map((opt) =>
    `<li data-value="${escapeHtml(opt.value)}" class="${opt.value === currentValue ? 'selected' : ''}">${escapeHtml(opt.label)}</li>`
  ).join('');

  // Update displayed label
  const selected = options.find((o) => o.value === currentValue) || options[0];
  if (selected) {
    label.textContent = selected.label;
    select.dataset.value = selected.value;
  }
}

initCustomSelects();

// --- Rich Text Editor ---
function initRichTextEditor() {
  const editor = $('#form-content');
  const toolbar = $('.rte-toolbar');

  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('.rte-btn');
    if (!btn) return;
    e.preventDefault();
    editor.focus();

    const cmd = btn.dataset.cmd;
    if (cmd === 'createLink') {
      const url = prompt('Enter URL:');
      if (url) {
        if (!/^https?:\/\/|^mailto:/i.test(url)) {
          showToast('Only http, https, and mailto URLs are allowed.');
        } else {
          document.execCommand('createLink', false, url);
        }
      }
    } else {
      document.execCommand(cmd, false, null);
    }
    updateToolbarState();
  });

  // Sanitize pasted content to prevent bypassing validation
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    if (html) {
      const clean = sanitizeHtml(html);
      document.execCommand('insertHTML', false, clean);
    } else {
      const text = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
    }
  });

  // Update active state of toolbar buttons based on cursor position
  editor.addEventListener('keyup', updateToolbarState);
  editor.addEventListener('mouseup', updateToolbarState);

  function updateToolbarState() {
    toolbar.querySelectorAll('.rte-btn').forEach((btn) => {
      const cmd = btn.dataset.cmd;
      if (cmd === 'createLink') {
        btn.classList.toggle('active', document.queryCommandState('createLink'));
      } else {
        btn.classList.toggle('active', document.queryCommandState(cmd));
      }
    });
  }
}

function getEditorContent() {
  const editor = $('#form-content');
  const html = editor.innerHTML.trim();
  // Return empty string if editor only has <br> or whitespace
  if (!html || html === '<br>' || !editor.textContent.trim()) return '';
  return sanitizeHtml(html);
}

function setEditorContent(html) {
  $('#form-content').innerHTML = sanitizeHtml(html || '');
}

function stripHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const BLOCK_TAGS = new Set(['p', 'div', 'ul', 'ol', 'blockquote']);

  function walk(node) {
    let text = '';
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.textContent;
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      if (tag === 'br') {
        text += '\n';
      } else if (tag === 'li') {
        if (text && !text.endsWith('\n')) text += '\n';
        text += '\u2022 ' + walk(child).trim();
      } else if (BLOCK_TAGS.has(tag)) {
        if (text && !text.endsWith('\n')) text += '\n';
        text += walk(child);
        if (text && !text.endsWith('\n')) text += '\n';
      } else {
        text += walk(child);
      }
    }
    return text;
  }

  return walk(doc.body).replace(/\n{3,}/g, '\n\n').trim();
}

initRichTextEditor();

// --- Toast ---
let toastTimer = null;
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.remove('toast-hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('toast-hidden'), 3000);
}

// --- Tab Navigation ---
$$('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.tab-btn').forEach((b) => b.classList.remove('active'));
    $$('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(`#panel-${btn.dataset.tab}`).classList.add('active');
  });
});

// --- Keyboard Shortcuts ---
document.addEventListener('keydown', async (e) => {
  if (e.key === 'Escape') {
    // Close custom dropdowns first; if any were open, stop here
    const openSelects = $$('.custom-select.open');
    if (openSelects.length > 0) {
      openSelects.forEach((s) => closeCustomSelect(s));
      return;
    }

    // Dismiss from highest z-index to lowest, with early returns
    const confirmOverlay = $('#confirm-overlay');
    if (confirmOverlay && !confirmOverlay.classList.contains('hidden')) {
      $('#confirm-cancel').click();
      return;
    }
    if (!$('#passphrase-overlay').classList.contains('hidden')) {
      $('#passphrase-cancel').click();
      return;
    }
    if (!$('#inc-edit-view').classList.contains('hidden')) {
      await hideEditView();
      return;
    }
  }

  if (e.key === 'Enter' && $('#passphrase-overlay').classList.contains('modal-active')) {
    e.preventDefault();
    $('#passphrase-ok').click();
  }
});

// --- Data Loading ---
async function loadData() {
  // Show loading state
  $('#incantation-list').innerHTML = '<p class="loading-state">Loading your spellbook...</p>';
  $('#category-list').innerHTML = '<p class="loading-state">Loading...</p>';

  [incantations, categories, settings] = await Promise.all([
    SpellBook.getAll(),
    SpellBook.getCategories(),
    SpellBook.getSettings(),
  ]);
  renderIncantations();
  renderCategories();
  renderCategoryDropdowns();
  renderSettings();
}

// === INCANTATIONS TAB ===

function renderIncantations() {
  const list = $('#incantation-list');
  const headerH2 = $('#panel-incantations .panel-header h2');
  headerH2.textContent = incantations.length > 0
    ? `Your Incantations (${incantations.length})`
    : 'Your Incantations';

  const search = $('#search-input').value.toLowerCase();
  const filterCat = getCustomSelectValue('filter-category');
  const filterStatus = getCustomSelectValue('filter-status');

  let filtered = [...incantations];
  if (search) {
    filtered = filtered.filter((inc) =>
      inc.shortcut.toLowerCase().includes(search)
      || stripHtml(inc.content).toLowerCase().includes(search)
      || inc.category.toLowerCase().includes(search)
    );
  }
  if (filterCat) {
    filtered = filtered.filter((inc) => inc.category === filterCat);
  }
  if (filterStatus) {
    filtered = filtered.filter((inc) => inc.status === filterStatus);
  }

  const sortBy = getCustomSelectValue('sort-by');
  if (sortBy === 'newest') {
    filtered.sort((a, b) => b.lastModified - a.lastModified);
  } else if (sortBy === 'shortcut') {
    filtered.sort((a, b) => a.shortcut.localeCompare(b.shortcut));
  } else if (sortBy === 'category') {
    filtered.sort((a, b) => a.category.localeCompare(b.category) || a.shortcut.localeCompare(b.shortcut));
  }

  if (filtered.length === 0) {
    if (search || filterCat || filterStatus) {
      list.innerHTML = '<p class="empty-state">No incantations match your filters.</p>';
    } else {
      list.innerHTML = `
        <div class="empty-state">
          <img src="icons/tab-incantations.png" alt="" class="empty-state-icon">
          <p>Your spellbook is empty.<br>Cast your first incantation!</p>
        </div>`;
    }
    return;
  }

  list.innerHTML = filtered.map((inc) => {
    const isDraft = inc.status === 'draft';
    const badgeClass = isDraft ? 'badge-draft' : 'badge-active';
    const badgeText = isDraft ? 'Draft' : 'Active';
    const cardClass = isDraft ? 'inc-card-draft' : '';

    return `
    <div class="card inc-card ${cardClass}" data-id="${inc.id}">
      <div class="inc-info">
        <span class="inc-shortcut">${settings.triggerMode === 'suffix' ? escapeHtml(inc.shortcut) + '<span class="inc-trigger-hint">/</span>' : '<span class="inc-trigger-hint">/</span>' + escapeHtml(inc.shortcut)}</span>
        <span class="inc-status-badge ${badgeClass}">${badgeText}</span>
        <div class="inc-content">${sanitizeHtml(inc.content)}</div>
        <span class="inc-meta">${escapeHtml(inc.category)} &middot; ${formatDate(inc.lastModified)}</span>
      </div>
      <div class="inc-actions">
        <button class="btn btn-sm btn-view" data-id="${inc.id}">View</button>
        <button class="btn btn-sm btn-edit" data-id="${inc.id}">Edit</button>
        ${isDraft
          ? `<button class="btn btn-sm btn-activate" data-id="${inc.id}" style="color: var(--success);">Activate</button>`
          : `<button class="btn btn-sm btn-deactivate" data-id="${inc.id}" style="color: #fbbf24;">Deactivate</button>`}
        <button class="btn btn-sm btn-delete" data-id="${inc.id}" style="color: var(--danger);">Delete</button>
      </div>
    </div>
  `;
  }).join('');

  list.querySelectorAll('.btn-view').forEach((btn) => {
    btn.addEventListener('click', () => {
      const card = btn.closest('.inc-card');
      const content = card.querySelector('.inc-content');
      content.classList.toggle('inc-content-expanded');
      btn.textContent = content.classList.contains('inc-content-expanded') ? 'Hide' : 'View';
    });
  });
  list.querySelectorAll('.btn-edit').forEach((btn) => {
    btn.addEventListener('click', () => showEditView(btn.dataset.id));
  });
  list.querySelectorAll('.btn-activate').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await SpellBook.update(btn.dataset.id, { status: 'active' });
        showToast('Incantation activated!');
        await loadData();
      } catch (err) {
        showToast(err.message);
      }
    });
  });
  list.querySelectorAll('.btn-deactivate').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await SpellBook.update(btn.dataset.id, { status: 'draft' });
        showToast('Incantation deactivated.');
        await loadData();
      } catch (err) {
        showToast(err.message);
      }
    });
  });
  list.querySelectorAll('.btn-delete').forEach((btn) => {
    btn.addEventListener('click', () => deleteIncantation(btn.dataset.id));
  });
}

function renderCategoryDropdowns() {
  // Filter dropdown (custom select)
  const currentFilter = getCustomSelectValue('filter-category');
  const filterOptions = [{ value: '', label: 'All Categories' }]
    .concat(categories.map((c) => ({ value: c, label: c })));
  setCustomSelectOptions('filter-category', filterOptions, currentFilter);

  // Form dropdown (custom select)
  const currentFormCat = getCustomSelectValue('form-category');
  const formCatOptions = categories.map((c) => ({ value: c, label: c }));
  setCustomSelectOptions('form-category', formCatOptions, currentFormCat || categories[0] || '');
}

// Search + filter + sort
$('#search-input').addEventListener('input', renderIncantations);
$('#filter-category').addEventListener('change', renderIncantations);
$('#sort-by').addEventListener('change', renderIncantations);
$('#filter-status').addEventListener('change', renderIncantations);

// --- Inline Edit View ---
let formDirty = false;

function showEditView(id = null) {
  editingId = id;
  if (id) {
    const inc = incantations.find((i) => i.id === id);
    if (!inc) return;
    $('#edit-view-title').textContent = 'Edit Incantation';
    $('#form-shortcut').value = inc.shortcut;
    setEditorContent(inc.content);
    setCustomSelectOptions('form-category', categories.map((c) => ({ value: c, label: c })), inc.category);
    $('#form-id').value = inc.id;
  } else {
    $('#edit-view-title').textContent = 'New Incantation';
    $('#form-shortcut').value = '';
    setEditorContent('');
    setCustomSelectOptions('form-category', categories.map((c) => ({ value: c, label: c })), categories[0] || '');
    $('#form-id').value = '';
  }
  formDirty = false;
  $('#inc-list-view').classList.add('hidden');
  $('#inc-edit-view').classList.remove('hidden');
  $('#form-shortcut').focus();
}

async function hideEditView() {
  if (formDirty) {
    const confirmed = await showConfirm(
      'Discard Changes',
      'You have unsaved changes. Discard them?',
      'Discard'
    );
    if (!confirmed) return;
  }
  editingId = null;
  formDirty = false;
  $('#inc-edit-view').classList.add('hidden');
  $('#inc-list-view').classList.remove('hidden');
}

$('#form-shortcut').addEventListener('input', (e) => {
  // Strip slashes and spaces as the user types
  const cleaned = e.target.value.replace(/[/ ]/g, '');
  if (cleaned !== e.target.value) e.target.value = cleaned;
  formDirty = true;
});
$('#form-content').addEventListener('input', () => { formDirty = true; });
$('#form-category').addEventListener('change', () => { formDirty = true; });

$('#btn-new-incantation').addEventListener('click', () => showEditView());
$('#btn-back-to-list').addEventListener('click', () => hideEditView());

// Save helpers
async function saveIncantation(status) {
  const shortcut = $('#form-shortcut').value.trim();
  const content = getEditorContent();
  const category = getCustomSelectValue('form-category');

  if (!shortcut || shortcut.includes(' ')) {
    showToast('Shortcut cannot be empty or contain spaces');
    return;
  }
  if (shortcut.includes('/')) {
    showToast('Shortcut cannot contain slashes');
    return;
  }
  if (!content) {
    showToast('Content cannot be empty');
    return;
  }

  try {
    if (editingId) {
      await SpellBook.update(editingId, { shortcut, content, category, status });
      showToast(status === 'draft' ? 'Saved as draft!' : 'Incantation activated!');
    } else {
      await SpellBook.create({ shortcut, content, category, status });
      showToast(status === 'draft' ? 'Draft created!' : 'Incantation created!');
    }
    formDirty = false;
    editingId = null;
    $('#inc-edit-view').classList.add('hidden');
    $('#inc-list-view').classList.remove('hidden');
    await loadData();
  } catch (err) {
    showToast(err.message);
  }
}

$('#incantation-form').addEventListener('submit', (e) => {
  e.preventDefault();
  saveIncantation('active');
});

$('#btn-save-draft').addEventListener('click', () => {
  saveIncantation('draft');
});

// Delete
async function deleteIncantation(id) {
  const inc = incantations.find((i) => i.id === id);
  if (!inc) return;
  const confirmed = await showConfirm(
    'Delete Incantation',
    `Delete "${inc.shortcut}"? This cannot be undone.`
  );
  if (!confirmed) return;
  await SpellBook.delete(id);
  showToast('Incantation deleted.');
  await loadData();
}

// === CATEGORIES TAB ===

function renderCategories() {
  const list = $('#category-list');
  if (categories.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <img src="icons/tab-categories.png" alt="" class="empty-state-icon">
        <p>No categories yet.<br>Create one to organize your incantations.</p>
      </div>`;
    return;
  }

  list.innerHTML = categories.map((cat) => {
    const count = incantations.filter((i) => i.category === cat).length;
    return `
      <div class="card cat-card">
        <div>
          <span class="cat-name">${escapeHtml(cat)}</span>
          <span class="cat-count">${count} incantation${count !== 1 ? 's' : ''}</span>
        </div>
        <div class="cat-actions">
          <button class="btn btn-sm btn-rename-cat" data-name="${escapeHtml(cat)}">Rename</button>
          <button class="btn btn-sm btn-delete-cat" data-name="${escapeHtml(cat)}" style="color: var(--danger);">Delete</button>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('.btn-rename-cat').forEach((btn) => {
    btn.addEventListener('click', () => renameCategory(btn.dataset.name));
  });
  list.querySelectorAll('.btn-delete-cat').forEach((btn) => {
    btn.addEventListener('click', () => deleteCategory(btn.dataset.name));
  });
}

$('#btn-new-category').addEventListener('click', async () => {
  const name = prompt('New category name:');
  if (!name || !name.trim()) return;
  try {
    await SpellBook.addCategory(name.trim());
    showToast('Category added!');
    await loadData();
  } catch (err) {
    showToast(err.message);
  }
});

async function renameCategory(oldName) {
  const newName = prompt(`Rename "${oldName}" to:`, oldName);
  if (!newName || !newName.trim() || newName.trim() === oldName) return;
  try {
    await SpellBook.renameCategory(oldName, newName.trim());
    showToast('Category renamed!');
    await loadData();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteCategory(name) {
  const count = incantations.filter((i) => i.category === name).length;
  const msg = count > 0
    ? `Delete "${name}"? ${count} incantation(s) will be moved to another category.`
    : `Delete "${name}"?`;
  const confirmed = await showConfirm('Delete Category', msg);
  if (!confirmed) return;
  try {
    await SpellBook.deleteCategory(name);
    showToast('Category deleted.');
    await loadData();
  } catch (err) {
    showToast(err.message);
  }
}

// === GRIMOIRE LOCK TAB ===

// --- Passphrase Modal ---
function requestPassphrase(title, withConfirmation = false) {
  return new Promise((resolve) => {
    $('#passphrase-title').textContent = title;
    $('#passphrase-input').value = '';
    $('#passphrase-confirm').value = '';
    if (withConfirmation) {
      $('#passphrase-confirm-group').classList.remove('hidden');
    } else {
      $('#passphrase-confirm-group').classList.add('hidden');
    }
    $('#passphrase-overlay').classList.remove('hidden');
    requestAnimationFrame(() => {
      $('#passphrase-overlay').classList.add('modal-active');
    });
    $('#passphrase-input').focus();

    const cleanup = () => {
      $('#passphrase-overlay').classList.remove('modal-active');
      setTimeout(() => {
        $('#passphrase-overlay').classList.add('hidden');
      }, 200);
      $('#passphrase-ok').onclick = null;
      $('#passphrase-cancel').onclick = null;
      $('#passphrase-close').onclick = null;
    };

    $('#passphrase-ok').onclick = () => {
      const pass = $('#passphrase-input').value;
      if (!pass) { showToast('Passphrase cannot be empty.'); return; }
      if (withConfirmation && pass !== $('#passphrase-confirm').value) {
        showToast('Passphrases do not match.');
        return;
      }
      cleanup();
      resolve(pass);
    };

    $('#passphrase-cancel').onclick = () => { cleanup(); resolve(null); };
    $('#passphrase-close').onclick = () => { cleanup(); resolve(null); };
  });
}

// --- Custom Confirm Modal ---
function showConfirm(title, message, okLabel = 'Delete') {
  return new Promise((resolve) => {
    $('#confirm-title').textContent = title;
    $('#confirm-message').textContent = message;
    $('#confirm-ok').textContent = okLabel;
    $('#confirm-overlay').classList.remove('hidden');
    requestAnimationFrame(() => {
      $('#confirm-overlay').classList.add('modal-active');
    });

    const cleanup = () => {
      $('#confirm-overlay').classList.remove('modal-active');
      setTimeout(() => {
        $('#confirm-overlay').classList.add('hidden');
      }, 200);
      $('#confirm-ok').onclick = null;
      $('#confirm-cancel').onclick = null;
      $('#confirm-close').onclick = null;
    };

    $('#confirm-ok').onclick = () => { cleanup(); resolve(true); };
    $('#confirm-cancel').onclick = () => { cleanup(); resolve(false); };
    $('#confirm-close').onclick = () => { cleanup(); resolve(false); };
  });
}

function downloadFile(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Plain export
$('#btn-export-plain').addEventListener('click', async () => {
  const data = await SpellBook.exportAll();
  const envelope = GrimoireLock.plainExport(data);
  downloadFile(envelope, 'incant-export.json');
  showToast('Exported (plain JSON).');
});

// Encrypted export
$('#btn-export-encrypted').addEventListener('click', async () => {
  const passphrase = await requestPassphrase('Set Export Passphrase', true);
  if (!passphrase) return;
  try {
    const data = await SpellBook.exportAll();
    const envelope = await GrimoireLock.encrypt(data, passphrase);
    downloadFile(envelope, 'incant-export-encrypted.json');
    showToast('Exported (encrypted).');
  } catch (err) {
    showToast('Encryption failed: ' + err.message);
  }
});

// Import
$('#btn-import').addEventListener('click', () => {
  $('#import-file').click();
});

$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = ''; // reset so same file can be re-selected

  try {
    const text = await file.text();
    let parsed = JSON.parse(text);

    // Decrypt if needed
    if (GrimoireLock.isEncrypted(parsed)) {
      const passphrase = await requestPassphrase('Enter Import Passphrase');
      if (!passphrase) return;
      try {
        parsed = await GrimoireLock.decrypt(parsed, passphrase);
      } catch {
        showToast('Decryption failed. Wrong passphrase?');
        return;
      }
    }

    if (!Array.isArray(parsed.incantations)) {
      showToast('Invalid file format.');
      return;
    }

    // Import with conflict detection
    const { added, conflicts } = await SpellBook.importWithConflictDetection(parsed.incantations);

    // Import categories in a single write to avoid race conditions
    if (Array.isArray(parsed.categories)) {
      await SpellBook.mergeCategories(parsed.categories);
    }

    await loadData();

    if (conflicts.length > 0) {
      showConflictPanel(conflicts);
      showToast(`Imported ${added.length} new. ${conflicts.length} conflict(s) to resolve.`);
    } else {
      showToast(`Imported ${added.length} incantation(s).`);
    }
  } catch (err) {
    showToast('Import failed: ' + err.message);
  }
});

// --- Conflict Resolution ---
let pendingConflicts = [];

function showConflictPanel(conflicts) {
  pendingConflicts = conflicts;
  const panel = $('#conflict-panel');
  const list = $('#conflict-list');

  list.innerHTML = conflicts.map((c, i) => `
    <div class="conflict-row">
      <span class="conflict-shortcut">${escapeHtml(c.existing.shortcut)}</span>
      <span class="conflict-content" title="${escapeHtml(stripHtml(c.existing.content))}">Yours: ${escapeHtml(stripHtml(c.existing.content))}</span>
      <span class="conflict-content" title="${escapeHtml(stripHtml(c.incoming.content))}">Imported: ${escapeHtml(stripHtml(c.incoming.content))}</span>
      <div class="conflict-radio">
        <label><input type="radio" name="conflict-${i}" value="mine" checked> Keep</label>
        <label><input type="radio" name="conflict-${i}" value="imported"> Use</label>
      </div>
    </div>
  `).join('');

  panel.classList.remove('hidden');
}

$('#btn-keep-all-mine').addEventListener('click', () => {
  $$('[name^="conflict-"][value="mine"]').forEach((r) => { r.checked = true; });
});

$('#btn-use-all-imported').addEventListener('click', () => {
  $$('[name^="conflict-"][value="imported"]').forEach((r) => { r.checked = true; });
});

$('#btn-resolve-conflicts').addEventListener('click', async () => {
  const resolutions = [];
  pendingConflicts.forEach((c, i) => {
    const chosen = $(`input[name="conflict-${i}"]:checked`).value;
    if (chosen === 'imported') {
      resolutions.push({
        existingId: c.existing.id,
        shortcut: c.incoming.shortcut,
        content: c.incoming.content,
        category: c.incoming.category,
        status: c.incoming.status,
      });
    }
  });

  if (resolutions.length > 0) {
    await SpellBook.resolveConflicts(resolutions);
  }

  $('#conflict-panel').classList.add('hidden');
  pendingConflicts = [];
  await loadData();
  showToast('Conflicts resolved!');
});

// === SETTINGS TAB ===

function renderSettings() {
  $('#setting-enabled').checked = settings.enabled;

  // Trigger mode
  const mode = settings.triggerMode || 'prefix';
  $('#mode-prefix').checked = mode === 'prefix';
  $('#mode-suffix').checked = mode === 'suffix';
  updateTriggerModeUI(mode);

  // Trigger keys (only relevant in prefix mode)
  $('#trigger-space').checked = (settings.triggerKeys || []).includes('Space');
  $('#trigger-enter').checked = (settings.triggerKeys || []).includes('Enter');
}

function updateTriggerModeUI(mode) {
  const keysInline = $('#trigger-keys-inline');
  if (mode === 'suffix') {
    keysInline.classList.add('collapsed');
  } else {
    keysInline.classList.remove('collapsed');
  }
}

$('#setting-enabled').addEventListener('change', async (e) => {
  await SpellBook.updateSettings({ enabled: e.target.checked });
  showToast(e.target.checked ? 'Incant enabled.' : 'Incant disabled.');
});

$('#mode-prefix').addEventListener('change', updateTriggerMode);
$('#mode-suffix').addEventListener('change', updateTriggerMode);

async function updateTriggerMode() {
  const mode = $('#mode-suffix').checked ? 'suffix' : 'prefix';
  updateTriggerModeUI(mode);
  if (mode === 'suffix') {
    await SpellBook.updateSettings({ triggerMode: mode, triggerKeys: ['/'] });
  } else {
    // Restore prefix defaults
    const keys = [];
    if ($('#trigger-space').checked) keys.push('Space');
    if ($('#trigger-enter').checked) keys.push('Enter');
    if (keys.length === 0) keys.push('Space');
    await SpellBook.updateSettings({ triggerMode: mode, triggerKeys: keys });
  }
  showToast(mode === 'suffix' ? 'Suffix mode: type shortcut then /' : 'Prefix mode: type /shortcut then Space or Enter');
}

$('#trigger-space').addEventListener('change', updateTriggerKeys);
$('#trigger-enter').addEventListener('change', updateTriggerKeys);

async function updateTriggerKeys() {
  // Only update trigger keys in prefix mode
  if ($('#mode-suffix').checked) return;
  const keys = [];
  if ($('#trigger-space').checked) keys.push('Space');
  if ($('#trigger-enter').checked) keys.push('Enter');
  if (keys.length === 0) {
    showToast('At least one trigger key required.');
    $('#trigger-space').checked = true;
    keys.push('Space');
  }
  await SpellBook.updateSettings({ triggerKeys: keys });
  showToast('Trigger keys updated.');
}

// === UTILITIES ===

function escapeHtml(str) {
  if (str == null) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Allowlist-based HTML sanitizer for rendering rich text content previews
const ALLOWED_TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 'a', 'ul', 'ol', 'li', 'br', 'p', 'div', 'span']);
function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  function walk(node) {
    const children = [...node.childNodes];
    for (const child of children) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = child.tagName.toLowerCase();
        if (!ALLOWED_TAGS.has(tag)) {
          // Replace disallowed element with its text content
          child.replaceWith(document.createTextNode(child.textContent));
        } else {
          // For <a> tags, validate href protocol; remove entire element if invalid
          if (tag === 'a') {
            const href = child.getAttribute('href') || '';
            if (!/^https?:\/\/|^mailto:/i.test(href)) {
              child.replaceWith(document.createTextNode(child.textContent));
              continue;
            }
            const attrs = [...child.attributes];
            for (const attr of attrs) {
              if (attr.name !== 'href') child.removeAttribute(attr.name);
            }
          } else {
            const attrs = [...child.attributes];
            for (const attr of attrs) {
              child.removeAttribute(attr.name);
            }
          }
          walk(child);
        }
      } else {
        child.remove();
      }
    }
  }
  walk(doc.body);
  return doc.body.innerHTML;
}

function formatDate(timestamp) {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

// === CAST YOUR INCANTATION (test field expansion for contenteditable) ===
// Content scripts don't inject into chrome-extension:// pages, and the expander
// loaded via <script> tag doesn't reliably fire input events on contenteditable
// in extension page context. Handle expansion for the test rich field directly.

$('#test-rich').addEventListener('input', () => {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;

  const range = sel.getRangeAt(0);
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return;

  const text = node.textContent;
  const cursorPos = range.startOffset;
  if (cursorPos < 2) return;

  const triggerChar = text[cursorPos - 1];
  const mode = settings.triggerMode || 'prefix';
  const NBSP = '\u00A0';

  // Determine valid trigger characters based on mode
  // Include non-breaking space — browsers insert &nbsp; in contenteditable when pressing Space
  const TRIGGER_MAP = { 'Space': ' ', 'Enter': '\n', '/': '/' };
  const triggerKeys = mode === 'suffix' ? ['/'] : (settings.triggerKeys || ['Space', 'Enter']);
  const validTriggers = triggerKeys.map((k) => TRIGGER_MAP[k]).filter(Boolean);
  if (validTriggers.includes(' ') && !validTriggers.includes(NBSP)) validTriggers.push(NBSP);
  if (!validTriggers.includes(triggerChar)) return;

  // Extract word before trigger (treat &nbsp; as word boundary too)
  let start = cursorPos - 1;
  while (start > 0 && text[start - 1] !== ' ' && text[start - 1] !== NBSP && text[start - 1] !== '\n' && text[start - 1] !== '\t') start--;
  const word = text.slice(start, cursorPos - 1);
  if (!word) return;

  if (mode === 'suffix') {
    if (word.includes('/')) return;
  } else {
    if (!word.startsWith('/')) return;
  }

  // Look up shortcut — map key includes / prefix in prefix mode
  const active = incantations.filter((inc) => !inc.status || inc.status === 'active');
  const match = active.find((inc) => {
    const key = mode === 'prefix' ? '/' + inc.shortcut : inc.shortcut;
    return key === word;
  });
  if (!match) return;

  // Replace shortcut + trigger with expanded HTML
  const wordRange = document.createRange();
  wordRange.setStart(node, start);
  wordRange.setEnd(node, cursorPos);
  wordRange.deleteContents();

  const span = document.createElement('span');
  span.innerHTML = sanitizeHtml(match.content);
  span.style.cssText = 'background-color: rgba(123, 58, 237, 0.25); border-radius: 2px; transition: background-color 0.8s ease;';
  wordRange.insertNode(span);

  // Move cursor after inserted content
  const newRange = document.createRange();
  newRange.setStartAfter(span);
  newRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(newRange);

  // Fade out highlight, then unwrap span
  requestAnimationFrame(() => { span.style.backgroundColor = 'transparent'; });
  setTimeout(() => {
    if (span.parentNode) {
      const parent = span.parentNode;
      while (span.firstChild) parent.insertBefore(span.firstChild, span);
      parent.removeChild(span);
      parent.normalize();
    }
  }, 900);
});

// === ABOUT ===
$('#about-version').textContent = `v${chrome.runtime.getManifest().version}`;

// === INIT ===
loadData();
