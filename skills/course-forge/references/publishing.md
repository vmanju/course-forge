# Publishing to claude.ai

The page is private to its owner until they share it.

1. Publish **all** of `dist/`: `index.html` and the files in `dist/py/`, with their folder. Use a tool that sends files from disk, because Python is 12 MB. Give the course title and a one-word icon.
2. Declare what the page may use: `{"sample": {}, "db": {}, "user": {}}`. The tutor needs `sample`, saved progress needs `db` and `user`. This is a separate step after the first publish, and later publishes keep it.
3. Open the live page. The menu bar should read "Tutor is on. Saved to your account." on a wide screen. Run one drill there.

## Traps

- **Working locally proves little.** claude.ai blocks requests that a local page may make. It allows scripts from a CDN but not data, which is why Python travels in `py/`. If drills hang at "Starting Python", those files are missing.
- **"Self-check mode"** means that the page cannot reach Claude: it is not declared, not allowed by the person, or the page was opened outside claude.ai.
- **Shared by public link**, visitors do not get `python_stdlib.zip`, so drills will not run for them. People invited by name with permission to comment or edit do get it.
- The first question to the tutor asks the learner for permission. That is expected.
- A new version reloads the page for anyone who has it open. Drafts are saved as they type.

## Saved data

Private to each learner, in the page's database:

- `data/users/<user id>/meta`: `cards` (the review box and due date for each card), `t`
- `data/users/<user id>/m-<module id>`: `predict` (`value`, `conf`, `right`), `ladder.<n>` (`log`, `verdict`, `hit`, `closed`), `lab`, `d<n>` for drills (`code`, `good`, `tries`, `hints`, `passed`), `oral` (`log`, `verdict`, `hit`), `quest`

Read it only when the learner asks for coaching. Without database access, ask them to press "Copy notebook as Markdown" on the Notebook page and paste it.

## Changing a course that someone is using

Keep the course id, the module ids, and the order of ladder questions, drills and quests, because progress is stored by position. Add new ones at the end.
