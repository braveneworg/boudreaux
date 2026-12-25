# A scripted edit asserts each anchor once

A change to several files at once is quicker written as a short script
that replaces one stretch of text with another. On 2026-12-24 such a
script cut `board-report-dialog.tsx` from the start of its `send` function
to the end of the file. It took the stretch between two anchors:

```python
old = s[s.index("  const send = async"): s.index("  return (\n    <>") if "  return (\n    <>" in s else None]
```

The second anchor was not in the file, so the slice ran to the end, and
the replacement wrote one function where the function and all of the
component's markup had been. The typecheck said `'}' expected`, and the
file was restored from `HEAD` and edited again. Had the missing half been
valid on its own, nothing would have said so until a spec did.

## Rules

- Every anchor a scripted edit depends on is asserted to be in the file
  exactly once before anything is written:
  `assert s.count(old) == 1, old`. A fallback for an anchor that is not
  there (`else None`, `.find` and its `-1`, a `replace` that matches
  nothing) turns a wrong guess about the file into a wrong edit.
- Replace the exact text that changes, not everything between two
  landmarks. A stretch between landmarks holds whatever is there, read or
  not.
- Read `git diff --stat` after the script. A file that lost a hundred
  lines to a ten-line change shows there first.
- See also
  [scope a mechanical rewrite to the symbol it targets](scope-a-mechanical-rewrite-to-its-symbol.md).
