---
description: Record a bug in the bug log, then find its cause before fixing
argument-hint: <what went wrong>
---

Bug report: $ARGUMENTS

1. Add an entry at the top of `.claude/bugs/bug-log.md` using its template, with the next BUG number. Fill in what you know; ask the owner for steps to reproduce and the protocol log if missing.
2. Find the feature doc it belongs to and read its Files and Regression checklist.
3. Find the cause before changing code: reproduce it, read the code and logs, and form one testable explanation at a time.
4. Write a test that fails because of the bug.
5. Tell the owner the cause and the fix you propose. Wait for an OK.
6. After the fix: the new test passes, the regression checklist passes, and the bug entry, feature doc and progress.md are updated.
