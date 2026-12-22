# Course format

`scripts/check.py` enforces everything on this page. Text fields accept light Markdown: bold, italics, code, https links, lists, fenced blocks.

## course.toml

| Key | What it is |
|---|---|
| `id` | Letters, digits, hyphens. Progress is saved under it, so never change it |
| `title`, `short` | Page title, and the short name in the menu |
| `tagline` | Two or three sentences under the title |
| `thing` | The object they build, one word if possible |
| `learner` | Who this is for. The tutor reads it |
| `search` | Under 600 characters on what the page is, with nothing personal |
| `path_title`, `path_note` | Heading and note above the module list |
| `end_title`, `end_note` | Where this leads, and the note on independence |
| `[[units]]` | `title`, and `modules = ["id", …]` in order |
| `[theme]` | Optional CSS variables, such as `field = "light-dark(#1746c9,#16318c)"` |

## kit.svg

One `<g data-part="moduleid" data-c="#colour">` for each module. Shapes with class `b` are outlined until the module is finished, and then filled with `data-c`. Lines with class `d` show only on finished parts. `data-n="dx,dy"` moves the number away from the centre. Without this file a plain frame of parts is drawn.

```svg
<svg viewBox="0 0 600 420" role="group" aria-label="The jar and its parts">
  <g data-part="jar" data-c="#a9c4ff">
    <path class="b" d="M200 80h200v240q0 40-40 40h-120q-40 0-40-40z"/>
    <path class="d" d="M220 140h30M220 200h30"/>
  </g>
</svg>
```

It sits on the coloured header, about 500px wide, and each part is a button: make every part at least 40 units across, keep parts from covering each other, and use light fills, because the number on a finished part is dark. Draw something recognisable from its outline alone. The page adds numbers, names and clicks.

## modules/&lt;id&gt;.toml

Ids are letters and digits only, because they become page addresses. `home`, `review`, `notebook` and `rebuild` are taken.

```toml
title = "…"            # what it is about, in plain words
part = "Heart"         # the part they earn
from = "Lecture 6"     # where it comes from in the course
minutes = 80
promise = "…"          # one sentence: what they can do afterwards

[predict]
setup = "…"
question = "…"
kind = "number"        # or "choice"
unit = "%"             # number: also answer, tolerance
answer = 43            # choice: options = [...], answer = index from 0
tolerance = 6
reveal = '''…'''

[[ladder]]             # two or more, normally three
ask = "…?"             # must contain a question
listen_for = ["…"]     # 2 to 5
trap = "…"
nudge = "…"
idea = '''…'''

[lab]                  # see below

[[drill]]              # optional, see drills.md
title = "…"
provides = ["name"]
brief = '''…'''
starter = '''…'''
solution = '''…'''
tests = '''…'''
hints = ["…", "…", "…"]
after = "…"

[live]                 # optional: title, button, brief, task, max_calls, script

[oral]
scene = "…"
question = "…"
rubric = ["…"]         # 3 to 6

[[quest]]
title = "…"
time = "60 min"
brief = "…"
proof = "…"            # the one line they log

[[card]]               # three or more. Learners write the answer and it is graded, so keep it to one idea
q = "…"
a = "…"

[[source]]
label = "…"
url = "https://…"
why = "(…)"            # optional
```

## Labs

All have `type`, `title`, `brief`, `debrief`.

**explore** is a simulation.

- `compute`: the body of a JavaScript function of `p` (the settings), which returns any of:
  - `stats: [[label, value]]`
  - `bars: [[label, share 0..1, text, tone]]`, with tone 0 (neutral), 1, 2 or 3
  - `line: { xlab, y, x: [], series: [[name, []]], mark, max, fmt: '%' }`, up to three series
  - `rows`: a table, first row as header
  - `say`: a sentence
  - and any extra values that the goals need
- `[[lab.param]]`: `id`, `label`, `value`, and either `min`, `max`, `step`, `unit`, or `kind = "toggle"`, or `kind = "choice"` with `options`, or `kind = "text"` with `tries = [...]` (sample inputs for the checker).
- `[[lab.goal]]`: `text`, and `check`, a JavaScript expression over `p` and `r` (the returned object). Must be false at the start, and reachable.

**craft** asks for text that gets past a checker. `[[lab.round]]`: `title`, `prompt`, `starter`, `example` (an answer that passes), and `check`, the body of a JavaScript function of `text` which returns `{ ok, msg, log? }`. A failing `msg` should behave like the real system would.

**sort** asks for judgement. `buckets = [...]`, and `[[lab.item]]` with `text`, `bucket`, `why` (shown when right) and `hint` (shown when wrong, without the answer).
