import { CRYPTO } from './constants.js';

/**
 * GrimoireLock - AES-GCM encryption/decryption using Web Crypto API.
 * Used for secure import/export of snippet data.
 */
export class GrimoireLock {
  /**
   * Derive an AES-GCM key from a passphrase using PBKDF2.
   * @param {string} passphrase
   * @param {Uint8Array} salt
   * @returns {Promise<CryptoKey>}
   */
  static async deriveKey(passphrase, salt) {
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: CRYPTO.PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: CRYPTO.KEY_LENGTH },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Encrypt a data object with a passphrase.
   * @param {object} data - The data to encrypt (will be JSON-stringified).
   * @param {string} passphrase
   * @returns {Promise<{encrypted: true, version: number, salt: string, iv: string, ciphertext: string}>}
   */
  static async encrypt(data, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(CRYPTO.SALT_BYTES));
    const iv = crypto.getRandomValues(new Uint8Array(CRYPTO.IV_BYTES));
    const key = await this.deriveKey(passphrase, salt);

    const encoder = new TextEncoder();
    const plaintext = encoder.encode(JSON.stringify(data));

    const cipherBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintext
    );

    return {
      encrypted: true,
      version: CRYPTO.EXPORT_VERSION,
      salt: this.bufferToBase64(salt),
      iv: this.bufferToBase64(iv),
      ciphertext: this.bufferToBase64(new Uint8Array(cipherBuffer)),
    };
  }

  /**
   * Decrypt an encrypted export object with a passphrase.
   * @param {{salt: string, iv: string, ciphertext: string}} envelope
   * @param {string} passphrase
   * @returns {Promise<object>} The decrypted data object.
   * @throws {Error} If passphrase is wrong or data is tampered.
   */
  static async decrypt(envelope, passphrase) {
    const salt = this.base64ToBuffer(envelope.salt);
    const iv = this.base64ToBuffer(envelope.iv);
    const ciphertext = this.base64ToBuffer(envelope.ciphertext);
    const key = await this.deriveKey(passphrase, salt);

    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );

    const decoder = new TextDecoder();
    return JSON.parse(decoder.decode(plainBuffer));
  }

  /**
   * Check if an import object is encrypted.
   * @param {object} data
   * @returns {boolean}
   */
  static isEncrypted(data) {
    return data !== null
      && typeof data === 'object'
      && data.encrypted === true
      && typeof data.salt === 'string'
      && typeof data.iv === 'string'
      && typeof data.ciphertext === 'string';
  }

  /**
   * Create a plain (unencrypted) export envelope.
   * @param {object} data
   * @returns {{encrypted: false, version: number} & object}
   */
  static plainExport(data) {
    return {
      ...data,
      encrypted: false,
      version: CRYPTO.EXPORT_VERSION,
    };
  }

  /** @param {Uint8Array} buffer */
  static bufferToBase64(buffer) {
    let binary = '';
    for (const byte of buffer) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary);
  }

  /** @param {string} base64 */
  static base64ToBuffer(base64) {
    const binary = atob(base64);
    const buffer = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      buffer[i] = binary.charCodeAt(i);
    }
    return buffer;
  }
}
