// Shared constants for the Incant extension

export const SHORTCUT_PREFIX = '/';

export const STORAGE_KEYS = {
  INCANTATIONS: 'incantations',
  CATEGORIES: 'categories',
  SETTINGS: 'settings',
};

export const DEFAULT_CATEGORIES = ['General', 'Support', 'Audit'];

/**
 * Trigger modes:
 *  - 'prefix': User types /shortcut then Space or Enter to expand
 *  - 'suffix': User types shortcut then / to expand
 */
export const TRIGGER_MODES = {
  PREFIX: 'prefix',
  SUFFIX: 'suffix',
};

export const DEFAULT_SETTINGS = {
  triggerMode: TRIGGER_MODES.PREFIX,
  triggerKeys: ['Space', 'Enter'],
  enabled: true,
};

export const ID_PREFIX = 'inc_';

export const CRYPTO = {
  PBKDF2_ITERATIONS: 310_000,
  SALT_BYTES: 16,
  IV_BYTES: 12,
  KEY_LENGTH: 256,
  EXPORT_VERSION: 1,
};
