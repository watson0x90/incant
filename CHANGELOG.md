# Changelog

All notable changes to Incant will be documented in this file.

## [0.1.0] - 2026-03-05

### Added
- Text expansion engine with support for `input`, `textarea`, and `contenteditable` fields
- Rich text editor for creating incantations with bold, italic, lists, and links
- Draft/activate workflow for incantations
- Category system for organizing shortcuts
- Search, sort, and filter controls on the incantations list
- Import/export with optional AES-256-GCM encryption (Grimoire Lock)
- Conflict detection and resolution during import
- Popup quick controls (enable/disable toggle, active count, open spellbook)
- Audit & Privacy tab explaining all permissions and data flow
- Dual trigger mode system: Prefix mode (`/shortcut` + Space/Enter) and Suffix mode (`shortcut/`)
- Configurable trigger keys (Space, Enter) for prefix mode
- Sensitive field exclusion (passwords, credit cards, SSN, OTP)
- Iframe safety gate blocking payment processors, auth widgets, and ad frames
- Content Security Policy enforcing zero external connections
