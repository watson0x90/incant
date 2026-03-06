# Incant - Text Expander

A privacy-first text expander Chrome extension for customer service agents, auditors, and anyone who types repetitive responses. 100% local -- your data never leaves your browser.

## How It Works

1. Open the Spellbook (click the extension icon > "Open Spellbook")
2. Create an incantation: set a shortcut like `greeting` and its expanded content
3. Type your shortcut in any text field on any website
4. It instantly expands based on your chosen trigger mode

### Trigger Modes

Choose one in Settings:

- **Prefix mode** (default) -- Type `/greeting` then press **Space** or **Enter** to expand
- **Suffix mode** -- Type `greeting` then press **/** to expand

Shortcuts cannot contain spaces or slashes (e.g., `thanks`, `signoff`, `audit-note`).

## Features

- **Rich text expansion** -- Bold, italic, lists, and links in contenteditable fields
- **Draft/activate workflow** -- Save incantations as drafts, activate when ready
- **Categories** -- Organize shortcuts by team, topic, or workflow
- **Search, sort, and filter** -- Find shortcuts quickly
- **Import/export** -- Share your incantations as JSON files
- **Encrypted export** -- Protect exports with AES-256-GCM encryption and a passphrase
- **Conflict resolution** -- Smart handling of duplicate shortcuts during import
- **Popup quick controls** -- Enable/disable and view active count without opening the full page

## Privacy

Incant makes **zero network requests**. This is enforced at the browser level by Content Security Policy (`connect-src: none`).

- No analytics, telemetry, or tracking
- No account required
- All data stored locally via `chrome.storage.local`
- Sensitive fields are automatically skipped (passwords, credit cards, SSN)
- Payment/auth iframes are blocked (Stripe, PayPal, Google Auth, etc.)
- **No keylogging** -- Incant does not record, buffer, or monitor your keystrokes. It uses the browser's native `input` event to detect when a shortcut has been typed, then checks only the word immediately before the cursor against your saved shortcuts. No text is ever captured, stored, or transmitted.

See [PRIVACY.md](PRIVACY.md) for the full privacy policy.

## Compatibility

Incant works in any standard text field on the web:

- `<input>` and `<textarea>` elements
- `contenteditable` fields (Gmail, Notion, Slack, Google Docs comments, etc.)
- ARIA `role="textbox"` elements used by custom editor components

**Known limitations:** Canvas-based code editors (Monaco/vscode.dev, some CodeMirror configurations) use custom rendering that bypasses the browser's standard input model. Incant cannot expand shortcuts in these editors. This is a fundamental browser limitation shared by all text expander extensions -- support for these editors is planned for a future release via editor API integration.

## Installation

### From Chrome Web Store
*(Coming soon)*

### Manual (Developer Mode)
1. Clone this repository
2. Open `chrome://extensions/` in Chrome
3. Enable "Developer mode" (top right)
4. Click "Load unpacked" and select the project folder
5. The Incant icon appears in your toolbar

## Project Structure

```
incant/
  manifest.json
  icons/                    Extension icons (16, 48, 128)
  src/
    background/service-worker.js   Extension lifecycle
    content/expander.js            Text expansion engine
    lib/
      constants.js                 Shared constants
      crypto.js                    AES-GCM encryption (Grimoire Lock)
      storage.js                   CRUD wrapper for chrome.storage.local
    options/                       The Spellbook (full dashboard)
    popup/                         Quick controls popup
```

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for version history.

## License

This project is licensed under the [MIT License](LICENSE).
