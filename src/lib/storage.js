import { STORAGE_KEYS, DEFAULT_CATEGORIES, DEFAULT_SETTINGS, ID_PREFIX } from './constants.js';

/**
 * SpellBook - CRUD wrapper around chrome.storage.local for Incant data.
 */
export class SpellBook {
  /**
   * Initialize storage with defaults if empty.
   * Called on extension install.
   */
  static async initialize() {
    const data = await chrome.storage.local.get([
      STORAGE_KEYS.INCANTATIONS,
      STORAGE_KEYS.CATEGORIES,
      STORAGE_KEYS.SETTINGS,
    ]);

    const defaults = {};
    if (!data[STORAGE_KEYS.INCANTATIONS]) {
      defaults[STORAGE_KEYS.INCANTATIONS] = [];
    }
    if (!data[STORAGE_KEYS.CATEGORIES]) {
      defaults[STORAGE_KEYS.CATEGORIES] = [...DEFAULT_CATEGORIES];
    }
    if (!data[STORAGE_KEYS.SETTINGS]) {
      defaults[STORAGE_KEYS.SETTINGS] = { ...DEFAULT_SETTINGS };
    }

    if (Object.keys(defaults).length > 0) {
      await chrome.storage.local.set(defaults);
    }
  }

  /** Generate a unique snippet ID. */
  static generateId() {
    return ID_PREFIX + crypto.randomUUID().replace(/-/g, '');
  }

  // --- Incantation CRUD ---

  /** @returns {Promise<Array>} All incantations. */
  static async getAll() {
    const data = await chrome.storage.local.get(STORAGE_KEYS.INCANTATIONS);
    const list = data[STORAGE_KEYS.INCANTATIONS] || [];
    return list.map((inc) => ({
      ...inc,
      status: inc.status || 'active',
    }));
  }

  /**
   * Get a single incantation by ID.
   * @param {string} id
   * @returns {Promise<object|undefined>}
   */
  static async getById(id) {
    const all = await this.getAll();
    return all.find((inc) => inc.id === id);
  }

  /**
   * Create a new incantation.
   * @param {{shortcut: string, content: string, category: string}} fields
   * @returns {Promise<object>} The created incantation.
   * @throws {Error} If shortcut is duplicate.
   */
  static async create({ shortcut, content, category, status = 'active' }) {
    if (!shortcut || typeof shortcut !== 'string') {
      throw new Error('Shortcut is required.');
    }
    if (shortcut.includes('/') || shortcut.includes(' ') || shortcut.length === 0) {
      throw new Error('Shortcut cannot contain slashes or spaces.');
    }

    const all = await this.getAll();

    if (all.some((inc) => inc.shortcut === shortcut)) {
      throw new Error(`Shortcut "${shortcut}" already exists.`);
    }

    const incantation = {
      id: this.generateId(),
      shortcut,
      content,
      category,
      status,
      lastModified: Date.now(),
    };

    all.push(incantation);
    await chrome.storage.local.set({ [STORAGE_KEYS.INCANTATIONS]: all });
    return incantation;
  }

  /**
   * Update an existing incantation.
   * @param {string} id
   * @param {Partial<{shortcut: string, content: string, category: string}>} fields
   * @returns {Promise<object>} The updated incantation.
   * @throws {Error} If ID not found or shortcut is duplicate.
   */
  static async update(id, fields) {
    const all = await this.getAll();
    const index = all.findIndex((inc) => inc.id === id);

    if (index === -1) {
      throw new Error(`Incantation with id "${id}" not found.`);
    }

    // Allowlist fields to prevent arbitrary property injection
    const { shortcut, content, category, status } = fields;

    if (shortcut && shortcut !== all[index].shortcut) {
      if (all.some((inc) => inc.shortcut === shortcut)) {
        throw new Error(`Shortcut "${shortcut}" already exists.`);
      }
    }

    all[index] = {
      ...all[index],
      ...(shortcut !== undefined && { shortcut }),
      ...(content !== undefined && { content }),
      ...(category !== undefined && { category }),
      ...(status !== undefined && { status }),
      lastModified: Date.now(),
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.INCANTATIONS]: all });
    return all[index];
  }

  /**
   * Delete an incantation by ID.
   * @param {string} id
   * @returns {Promise<boolean>} True if deleted, false if not found.
   */
  static async delete(id) {
    const all = await this.getAll();
    const filtered = all.filter((inc) => inc.id !== id);

    if (filtered.length === all.length) {
      return false;
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.INCANTATIONS]: filtered });
    return true;
  }

  // --- Categories ---

  /** @returns {Promise<string[]>} */
  static async getCategories() {
    const data = await chrome.storage.local.get(STORAGE_KEYS.CATEGORIES);
    return data[STORAGE_KEYS.CATEGORIES] || [];
  }

  /**
   * Add a category.
   * @param {string} name
   * @throws {Error} If category already exists.
   */
  static async addCategory(name) {
    const categories = await this.getCategories();

    if (categories.includes(name)) {
      throw new Error(`Category "${name}" already exists.`);
    }

    categories.push(name);
    await chrome.storage.local.set({ [STORAGE_KEYS.CATEGORIES]: categories });
  }

  /**
   * Merge multiple categories in a single write (avoids read-modify-write race).
   * @param {Array<string>} names
   */
  static async mergeCategories(names) {
    const categories = await this.getCategories();
    let changed = false;
    for (const name of names) {
      if (name && typeof name === 'string' && !categories.includes(name)) {
        categories.push(name);
        changed = true;
      }
    }
    if (changed) {
      await chrome.storage.local.set({ [STORAGE_KEYS.CATEGORIES]: categories });
    }
  }

  /**
   * Rename a category. Also updates all incantations in that category.
   * @param {string} oldName
   * @param {string} newName
   */
  static async renameCategory(oldName, newName) {
    const categories = await this.getCategories();
    const index = categories.indexOf(oldName);

    if (index === -1) {
      throw new Error(`Category "${oldName}" not found.`);
    }
    if (categories.includes(newName)) {
      throw new Error(`Category "${newName}" already exists.`);
    }

    categories[index] = newName;

    // Update all incantations in the old category
    const all = await this.getAll();
    for (const inc of all) {
      if (inc.category === oldName) {
        inc.category = newName;
        inc.lastModified = Date.now();
      }
    }

    // Single atomic write
    await chrome.storage.local.set({
      [STORAGE_KEYS.CATEGORIES]: categories,
      [STORAGE_KEYS.INCANTATIONS]: all,
    });
  }

  /**
   * Delete a category. Moves orphaned incantations to "General".
   * @param {string} name
   */
  static async deleteCategory(name) {
    const categories = await this.getCategories();
    const filtered = categories.filter((c) => c !== name);

    if (filtered.length === categories.length) {
      throw new Error(`Category "${name}" not found.`);
    }

    // Ensure at least one category remains
    if (filtered.length === 0) {
      filtered.push(DEFAULT_CATEGORIES[0]);
    }

    // Move orphaned incantations to first available category
    const fallback = filtered[0];
    const all = await this.getAll();
    for (const inc of all) {
      if (inc.category === name) {
        inc.category = fallback;
        inc.lastModified = Date.now();
      }
    }

    // Single atomic write
    await chrome.storage.local.set({
      [STORAGE_KEYS.CATEGORIES]: filtered,
      [STORAGE_KEYS.INCANTATIONS]: all,
    });
  }

  /**
   * Reorder categories.
   * @param {string[]} orderedCategories
   */
  static async reorderCategories(orderedCategories) {
    if (!Array.isArray(orderedCategories) || orderedCategories.length === 0) {
      throw new Error('Categories must be a non-empty array.');
    }
    // Verify it's the same set of categories, just reordered
    const current = await this.getCategories();
    const currentSorted = [...current].sort();
    const newSorted = [...orderedCategories].sort();
    if (currentSorted.length !== newSorted.length || !currentSorted.every((c, i) => c === newSorted[i])) {
      throw new Error('Reorder must contain the same categories.');
    }
    await chrome.storage.local.set({ [STORAGE_KEYS.CATEGORIES]: orderedCategories });
  }

  // --- Settings ---

  /** @returns {Promise<object>} */
  static async getSettings() {
    const data = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    return data[STORAGE_KEYS.SETTINGS] || { ...DEFAULT_SETTINGS };
  }

  /**
   * Update settings (partial merge).
   * @param {Partial<{triggerKeys: string[], enabled: boolean}>} fields
   */
  static async updateSettings(fields) {
    const current = await this.getSettings();
    // Allowlist known setting fields to prevent arbitrary property injection
    const { enabled, triggerMode, triggerKeys } = fields;
    const updated = {
      ...current,
      ...(enabled !== undefined && { enabled }),
      ...(triggerMode !== undefined && { triggerMode }),
      ...(triggerKeys !== undefined && { triggerKeys }),
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: updated });
    return updated;
  }

  // --- Bulk (for import/export) ---

  /**
   * Get all data for export.
   * @returns {Promise<{incantations: Array, categories: string[]}>}
   */
  static async exportAll() {
    const [incantations, categories] = await Promise.all([
      this.getAll(),
      this.getCategories(),
    ]);
    return { incantations, categories };
  }

  /**
   * Import incantations, skipping or collecting conflicts.
   * @param {Array} incoming - Array of incantation objects.
   * @returns {Promise<{added: Array, conflicts: Array<{incoming: object, existing: object}>}>}
   */
  static async importWithConflictDetection(incoming) {
    const existing = await this.getAll();
    const existingByShortcut = new Map(existing.map((inc) => [inc.shortcut, inc]));

    const added = [];
    const conflicts = [];

    for (const inc of incoming) {
      // Validate required fields, shortcut format, and content size
      if (!inc || typeof inc.shortcut !== 'string' || typeof inc.content !== 'string') {
        continue;
      }
      // Strip leading / for backward compatibility with old-format exports
      let shortcut = inc.shortcut;
      if (shortcut.startsWith('/')) {
        shortcut = shortcut.slice(1);
      }
      inc.shortcut = shortcut;
      if (inc.shortcut.includes(' ') || inc.shortcut.includes('/') || inc.shortcut.length === 0) {
        continue;
      }
      if (inc.content.length > 50_000) {
        continue; // Skip oversized content (50 KB limit)
      }

      // Sanitize to only expected fields
      const sanitized = {
        shortcut: inc.shortcut,
        content: inc.content,
        category: typeof inc.category === 'string' ? inc.category : DEFAULT_CATEGORIES[0],
        status: inc.status === 'draft' ? 'draft' : 'active',
      };

      const match = existingByShortcut.get(sanitized.shortcut);
      if (match) {
        conflicts.push({ incoming: sanitized, existing: match });
      } else {
        const created = {
          ...sanitized,
          id: this.generateId(),
          lastModified: Date.now(),
        };
        added.push(created);
      }
    }

    if (added.length > 0) {
      const all = [...existing, ...added];
      await chrome.storage.local.set({ [STORAGE_KEYS.INCANTATIONS]: all });
    }

    return { added, conflicts };
  }

  /**
   * Resolve import conflicts by replacing existing with chosen incantations.
   * @param {Array<{existingId: string, shortcut: string, content: string, category: string}>} resolutions
   */
  static async resolveConflicts(resolutions) {
    const all = await this.getAll();

    for (const resolution of resolutions) {
      const index = all.findIndex((inc) => inc.id === resolution.existingId);
      if (index !== -1) {
        const { shortcut, content, category, status } = resolution;
        all[index] = {
          ...all[index],
          ...(shortcut !== undefined && { shortcut }),
          ...(content !== undefined && { content }),
          ...(category !== undefined && { category }),
          ...(status !== undefined && { status }),
          lastModified: Date.now(),
        };
      }
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.INCANTATIONS]: all });
  }
}
