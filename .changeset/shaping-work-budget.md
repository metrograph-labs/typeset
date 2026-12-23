---
"@mark1russell7/typeset": patch
---

The font model limits the work that a font file can ask for.
Before, a font of less than 1 KB with a lookup that starts itself two times stopped `measureWidth` without end.

- The nested lookups and the new glyphs of `GSUB` have a budget from the length of the text. When the budget ends, the other substitutions of the text do not occur.
- `apply` and `applyInfos` of a `SubstitutionLookup` have a new optional argument, the budget. The new function `shapingBudget` of `./fonts/inspect` gives it.
- `shapingRisks` reads each nested lookup of a kerning context one time for each depth and position. Its results do not change.
- `readFont` refuses a `cmap` whose ranges have more code points than Unicode, and `widthBound` refuses a Coverage table with more glyphs than a font.
- The reader of `kern` stops after a subtable with more pairs than its length holds.
- `measureWidth` and `glyphAdvances` accept a word of more than 100000 characters. Before, they threw a `RangeError`.
