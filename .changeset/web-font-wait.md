---
"@mark1russell7/typeset": patch
---

The new entry `./web-fonts` has the wait of a page for its web fonts.

- `waitForWebFonts` waits for the style sheets that a page loads late, and then for each font. Its result is `loaded`, `late` or `failed`, with the error.
- `onWebFonts` calls the page for each load of new fonts, so the page measures its text again.
- `measuresBeforeFonts` finds a page that measures its text with no wait, from the text of its files.
