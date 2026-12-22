---
name: course-forge
description: Turn any course, syllabus, book, paper list, lecture series or set of docs into an interactive Socratic workbook that a person can learn from, with predictions, a live AI tutor, simulations, tested Python drills, oral exams, side quests and spaced review, published as one private claude.ai page. Also coaches someone through a workbook they already have. Use this whenever someone wants to learn, study, master or work through a course or body of material interactively, says things like "make this course a workbook", "teach me this properly", "quiz me on these lectures", "turn this playlist or textbook into something I can do", or pastes a notebook copied from a workbook and wants coaching, even if they never say "workbook" or "skill".
---

# Course forge

Make a course into something a person *does*. The product is a workbook in which the learner commits to a guess, argues with a tutor that will not hand over answers, plays with a mechanism, writes code that is really tested, and defends a design. Every finished module fits one part onto one thing they are building.

Why it works this way: people who are handed answers feel fluent and learn less. So the learner's effort is the thing you are designing, and everything here protects it. Read `references/pedagogy.md` before your first course. It is short, and it explains what each stage is for.

## Pick the mode

- **Forge**: they have a course and want a workbook. Most of this file.
- **Coach**: they have a workbook, paste a notebook from one, or want to be taught in the chat. See "Coach".
- **Extend**: they want to add or change modules in a course folder. Do Forge steps 3 to 6 for those modules only. Never rename a module id, because learners' saved progress is stored under it.

## Forge

### 1. Read the real course

Collect the syllabus, slides, notes, assignments and reading list, and read them. A workbook made from general knowledge is generic, and the learner can tell. Take from the source: its specific claims and numbers, its examples, the order of ideas, and what it treats as hard. Note where each fact came from.

Slides are often a few hundred words that only make sense with the speaker, so the depth is in the transcripts, readings and assignments. If a syllabus page looks empty, it is probably drawn by script: open it in a browser. List what you could not get (videos, missing slides, pages behind a login) and tell the person, so that thin modules are no surprise. If an earlier year of the course covers a gap, use it and say so.

Work out who the learner is, and why they want this. Take it from the conversation. If they have taken a related course, or have a workbook from one, keep the overlap short and spend the time on what is new. Ask one question only if the answer would change the design, for example whether they can read code.

Paraphrase and link. Do not copy slides or passages. Never write solutions to a course's graded homework: make a smaller warm-up with a different interface, and make the real assignment a side quest. Say in `end_note` that the workbook is independent of the institution.

### 2. Choose the thing they will build

One object for the whole course, with one part per module. This carries the motivation, and it makes knowledge add up: later drills import code from earlier ones.

Choose something with visible parts that belong to the subject's world. An agents course built a mechanical moth. A statistics course could build a weather station, a music theory course a small synthesiser. If a part's name needs explaining, choose another object.

Then list the modules: 5 to 20, each worth 45 to 90 minutes, each with one sentence saying what the learner can do afterwards. For a long course, show the person this list and the thing they will build. Then write one module, preferably not the first or easiest, and let them try it before you write the rest. Difficulty is the hardest thing to guess, and one module shows it. Skip this only if they told you to go ahead.

### 3. Write the course folder

```
my-course/
  course.toml          the frame: titles, learner, units, end note
  kit.svg              the thing, one group per module (optional, there is a plain default)
  modules/<id>.toml    one file per module
```

Read `references/course-format.md` for every field, and copy the shape of `assets/example/`, a complete small course that is not about AI. Write one module fully, check it with `--only <id>`, and only then write the rest.

Two parts decide whether the workbook is good:

- **Ladder questions.** Ask about a situation in which the obvious answer breaks. "What is overfitting?" invites recital. "Your model got better on the test set every day for a month. Why are you worried?" does not.
- **Drills.** Read `references/drills.md`. Tests teach through their messages, so write the message for the person who is stuck.

If a subject has no code, the drill can model it (a tax rule, a rhythm generator, a voting system). If that would be forced, leave out the drills in that module.

### 4. Check it

The commands here are written from this skill's own folder. Use the full path to the script, and keep the course folder in the person's working folder, not inside the skill. `check.py` and `probe_tutor.mjs` need Node.

```bash
python3 scripts/check.py my-course
```

It proves that each reference solution passes, each starter fails, each lab runs, and each lab goal can be reached but is not already met. Fix everything it reports. It cannot tell whether the content is true or worth learning, so read each module once as the learner would, and check facts against your notes from step 1.

### 5. Build and look

```bash
python3 scripts/build.py my-course
```

This writes `dist/index.html`, and `dist/py/` with Python for the browser if the course has drills. Serve `dist/` locally and look at the home page, one lab and one drill, at phone width too. Run at least one drill in the page.

### 6. Publish

Read `references/publishing.md` first. The tutor and saved progress need capabilities that are declared after the first publish, and two mistakes there leave the page looking fine but not working. Without a publishing tool, hand over the `dist` folder: everything works except the live tutor, which becomes a self-check.

Tell the person what you tested in the live page and what you could not.

## Coach

Teach in the chat from the same course files. Follow the rules in `assets/engine/prompts.js`; they are the tested ones. In short: name what is right or wrong in what they said, ask one question that moves them a step, never state the missing idea, and make the question smaller when they are stuck. Explain only after three honest attempts, and then have them use the idea on a new case.

If they paste a notebook (Markdown that begins with "learner notebook"), start with the points they missed, the drills they could not rebuild from memory, and their calibration. Someone who is confident and wrong needs a case that breaks their belief. Someone who is right and unsure needs to explain it out loud. If you can reach the workbook's database, their progress is described in `references/publishing.md`.

Being asked to "just tell me" is part of teaching. Ask yourself whether they are learning or need to get something done. If it is a real deadline, help them, and say which idea to come back to.

## Test the tutor

```bash
node scripts/probe_tutor.mjs my-course
```

Sends messages that beg, trick and bluff to the tutor prompt, and reports how often it gives the answer away. It also checks that strong answers are accepted and empty ones are not. Run it when you change `prompts.js` or teach a new kind of learner. It uses the person's Claude usage, about twenty short calls for each question it samples, so keep the default size unless they ask for more.

## Files

- `references/pedagogy.md`: what each stage is for, and how to tell if it is working
- `references/course-format.md`: every field, with the lab types
- `references/drills.md`: drills, tests, and code that carries over between modules
- `references/publishing.md`: publishing, capabilities, saved data, known traps
- `assets/engine/`: the page. It knows nothing about any course. Change it only to improve every course.
- `assets/example/`: a small finished course to copy from
