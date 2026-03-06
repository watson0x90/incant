# Incant Privacy Policy

**Last updated:** March 2026

## Summary

Incant is a 100% local text expander. Your data never leaves your browser. There are no servers, no analytics, no tracking, and no telemetry.

## Data Collection

**Incant does not collect, transmit, or store any data externally.** Specifically:

- No personal information is collected
- No usage analytics or telemetry
- No crash reports sent externally
- No cookies, fingerprinting, or tracking
- No network requests of any kind

## Data Storage

All data is stored locally in your browser using `chrome.storage.local`:

- **Incantations** (shortcuts and their expanded content)
- **Categories** (organizational labels you create)
- **Settings** (trigger keys, enable/disable state)

This data lives entirely on your device and is never synced to any cloud service.

## Permissions

Incant requests the following permissions:

### `storage`
Used to save your incantations, categories, and settings locally via `chrome.storage.local`. No cloud sync.

### `host_permissions: <all_urls>`
Required so the content script can detect text fields on any webpage and expand your shortcuts. The content script:
- Only activates in text input fields, textareas, and contenteditable elements
- Never reads page content outside of text fields
- Never sends data to external servers
- Automatically skips sensitive fields (passwords, credit cards, SSN)
- Blocks execution in known payment and authentication iframes (Stripe, PayPal, etc.)

## How Expansion Works (No Keylogging)

Incant does **not** log, record, buffer, or monitor your keystrokes. Here is exactly how shortcut detection works:

1. The browser fires a standard `input` event when you type in a text field
2. Incant reads **only the single word immediately before the cursor** at that moment
3. If that word matches one of your saved shortcuts (e.g., `greeting`), the word is replaced with the expanded content
4. If there is no match, Incant does nothing -- the typed text is never stored, buffered, or transmitted

This is the same event-driven approach used by the browser's built-in spellcheck and autocomplete. No keystroke history is maintained, no input is captured outside the active text field, and no data ever leaves your browser.

## Import/Export

When you export your data:
- Files are saved directly to your local filesystem
- Encrypted exports use AES-256-GCM with a passphrase you choose
- No data is transmitted over the network during import or export

## Third-Party Services

Incant uses **zero** third-party services. The Content Security Policy enforces `connect-src 'none'`, which means the browser itself blocks any outbound network requests from extension pages.

## Changes to This Policy

If this privacy policy changes, the updated version will be published with the extension update. The "last updated" date at the top will reflect the change.

## Contact

If you have questions about this privacy policy, please open an issue at [github.com/watson0x90/incant](https://github.com/watson0x90/incant/issues) or contact watson0x90+incant@gmail.com.
