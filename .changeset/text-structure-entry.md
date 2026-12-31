---
"@mark1russell7/typeset": minor
---

The new entry `/structure` gives the type `Text` in the form of a type library: its domain, its codec, its join, its order, its length and its width. The length of a join is always a sum. The entry states when the width is a sum too, and it has a font with a ligature that refutes the law.

`Text.from` makes no tree now. The first operation that needs parts makes it, so a short text that a program only reads costs almost the same as a plain string. `Text` also has the new method `canConcat`.

**Breaking:** the first read of `width` measures the text, not `Text.from`. If the font changes between the two, the text has the width of the new font. An error of the width function also comes at that read.
