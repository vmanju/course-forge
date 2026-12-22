# course-forge

A Claude skill that turns any course, book or pile of notes into a workbook you *do*, not one you read. A live tutor asks questions and is told never to hand you the answer.

<img src="docs/moth.svg" alt="The Moth, a mechanical moth with all 17 parts fitted" width="560">

The first workbook is a companion to Stanford's CS329Z, Engineering AI Agents. You build one agent, the Moth, and every finished module fits a part onto it.

## What a module asks of you

| Stage | You |
|---|---|
| **Predict** | commit to an answer, and say how sure you are |
| **Discuss** | argue it out with a Socratic tutor |
| **Lab** | play with a mechanism until you hit its goals |
| **Build** | write Python that is tested in the page |
| **Defend** | sit a short oral exam |
| **Explore** | try it on something real |

Then it checks what stayed. What you got wrong comes back as a card that you answer in writing, and a week after you pass a drill you write it again from a bare outline. A notebook tracks what you missed and how well your confidence matches your results.

Why so much friction? People who are handed answers feel fluent and learn less. [The reasoning is here](skills/course-forge/references/pedagogy.md).

## Install

In Claude Code:

```
/plugin marketplace add vmanju/course-forge
/plugin install course-forge@course-forge
```

You need Python 3.11 or newer, and Node for the checks.

## Turn a course into a workbook

After installing, open Claude Code in a new, empty folder and give it the link:

> Use course-forge to turn this course into a workbook for me: [link]

Claude reads the course site and what it links to: slides, transcripts, readings, homework. If something needs a login, download it yourself and put it in the folder. No website? Notes, slides or a book PDF in the folder work too.

**Every course gets its own thing to build.** The Moth belongs to the CS329Z workbook. Claude picks something that fits your subject: a sourdough course might fill a jar, a software course might build a factory. You earn one part for each module.

What happens next:

1. **Claude shows you a plan**: the list of modules, and the thing you will build. Say what you already know, what you want to get good at, and whether the build sounds fun.
2. **It writes one module, and you try it.** Say what was too easy, too hard or vague. That is much cheaper to fix now than in fifteen modules.
3. **It writes the rest**, runs the checks and fixes what they find.
4. **You use it.** Ask Claude to put the workbook on claude.ai as a private artifact. The live tutor, and progress saved to your account, only work there. The tutor uses your own Claude usage.

Later, paste your notebook from the workbook into Claude and ask to be coached on your gaps, or ask for more modules.

**Before you share a workbook** made from someone else's course, check their licence or ask them. Link to their slides and homework, and do not copy them.

## Try the CS329Z workbook

```bash
git clone https://github.com/vmanju/course-forge
cd course-forge
python3 skills/course-forge/scripts/build.py courses/cs329z
python3 -m http.server 8000 --bind 127.0.0.1 --directory courses/cs329z/dist
```

Open http://localhost:8000. The first build downloads 12 MB of Python for the browser and checks it against fixed checksums. Opened this way, you check your own answers. For the live tutor and saved progress, ask Claude to publish the `dist` folder as an artifact on claude.ai.

## Make or improve a course

A course is a folder of text files: one `course.toml`, an optional drawing, and one TOML file for each module. The [format](skills/course-forge/references/course-format.md) is short, and there is a [small example](skills/course-forge/assets/example) about voting.

```bash
python3 skills/course-forge/scripts/check.py courses/cs329z
```

The checker proves that every reference solution passes, every empty starter fails, and every lab goal can be reached. Pull requests run it too.

New courses are welcome under `courses/`. Write in your own words, link to the source, and never include solutions to graded homework.

To test whether the tutor still keeps answers to itself (this uses your Claude usage):

```bash
node skills/course-forge/scripts/probe_tutor.mjs courses/cs329z
```

## Status

Early. The drills, labs and tutor instructions are tested, but nobody has yet taken a full course with it. If a question is too easy, too hard or wrong, please open an issue.

## Credits and licence

The code and workbook text are under the [MIT licence](LICENSE).

`courses/cs329z` is an independent study companion to the public [CS329Z](https://cs329z.stanford.edu/) site. It is not affiliated with or endorsed by Stanford. The course, its slides and its homework belong to their authors and are linked, not included.

The page loads [Pyodide](https://pyodide.org/), [CodeMirror](https://codemirror.net/5/) and Google Fonts from their public hosts, each under its own licence.

Written with Claude.
