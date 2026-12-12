# HisaabPro — Keyboard Shortcuts Reference

All shortcuts are managed centrally in `src/ui/shortcuts/defaults.ts` via `ShortcutRegistry`.
Custom overrides can be stored under `hisaabpro.shortcutOverrides` in `localStorage`.

## Default Mapping (Tally-Style)

| Action                 | Default Key(s)         | Safe Alternate(s) | Category      | Browser Conflict / Notes                                                                                           |
| ---------------------- | ---------------------- | ----------------- | ------------- | ------------------------------------------------------------------------------------------------------------------ |
| Contra Voucher         | `F4`                   | `Alt+4`           | Vouchers      | Works cleanly.                                                                                                     |
| Payment Voucher        | `F5`                   | `Alt+5`           | Vouchers      | `F5` normally reloads browser; intercepted with `preventDefault()` + `stopPropagation()` in capture phase.         |
| Receipt Voucher        | `F6`                   | `Alt+6`           | Vouchers      | `F6` may focus browser address bar in some desktop browsers; use `Alt+6` if OS/browser grabs `F6` before the page. |
| Journal Voucher        | `F7`                   | `Alt+7`           | Vouchers      | `F7` toggles caret browsing in Chrome/Firefox; intercepted with `preventDefault()`.                                |
| Sales Voucher          | `F8`                   | `Alt+8`           | Vouchers      | Works cleanly.                                                                                                     |
| Purchase Voucher       | `F9`                   | `Alt+9`           | Vouchers      | Works cleanly.                                                                                                     |
| Credit Note            | `Ctrl+F8`              | `Alt+Shift+8`     | Vouchers      | Works cleanly in Chromium; alternate provided for laptops with locked Fn keys.                                     |
| Debit Note             | `Ctrl+F9`              | `Alt+Shift+9`     | Vouchers      | Works cleanly in Chromium; alternate provided for laptops with locked Fn keys.                                     |
| Stock Journal          | `Alt+F7`               | —                 | Vouchers      | Used for godown-to-godown stock transfers and consumption/production adjustments.                                  |
| Create Master / Item   | `Alt+C`                | —                 | Entry Actions | Intercepted globally (`preventDefault()`).                                                                         |
| Go To Screen           | `Alt+G`                | —                 | Navigation    | Opens searchable Go-To screen jumper (`ArrowUp`/`ArrowDown`/`Enter`).                                              |
| Back / Close Overlay   | `Esc`                  | —                 | Navigation    | Closes open modal first, otherwise navigates back in history.                                                      |
| Delete (Soft-Delete)   | `Alt+D`                | `Alt+Shift+D`     | Entry Actions | In Chrome/Edge `Alt+D` can focus the address bar; `Alt+Shift+D` is provided as a reliable fallback.                |
| Cancel Voucher         | `Alt+X`                | —                 | Entry Actions | Intercepted globally (`preventDefault()`).                                                                         |
| Accept / Save          | `Ctrl+A`, `Ctrl+Enter` | `Ctrl+Enter`      | Entry Actions | Inside text inputs (`<input>`, `<textarea>`), `Ctrl+A` preserves native Select All; `Ctrl+Enter` works everywhere. |
| Shortcuts Help Overlay | `Ctrl+/`, `?`          | —                 | General       | `?` is ignored while typing inside editable fields; `Ctrl+/` works everywhere outside browser-reserved overrides.  |

## Notes on Input Fields & Browser Testing

- Single printable keys (like `?`) and `Ctrl+A` never hijack typing/selection when focus is inside `<input>`, `<textarea>`, `<select>`, or `contentEditable` elements.
- Function keys (`F4`–`F9`), `Ctrl+F8`/`Ctrl+F9`, `Ctrl+Enter`, and `Esc` remain active across the app.
- Verified in Chromium via Playwright: `F4`–`F9`, `Ctrl+F8`, `Ctrl+F9`, `Alt+G`, `Ctrl+/`, `?`, `Ctrl+Enter`, and `Esc` all intercept cleanly with `preventDefault()`. Safe `Alt+4`–`Alt+9` and `Alt+Shift+D` alternates remain active for browser/OS environments that intercept `F6` or `Alt+D` at the chrome level.
