# Drills

Real Python, tested in the page. Standard library only, no network, no files.

## A good drill

- 5 to 25 lines to write. One idea, one interface.
- The brief gives the exact inputs, outputs and edge rules. Being unsure of the *interface* teaches nothing.
- The function would be worth having. It is a small version of something real.
- It carries over. `provides = ["name"]` puts it into `kit`, and later drills write `from kit import name`. They get the learner's own passed code, or the reference if they skipped it.

## Tests are teaching

```toml
tests = '''
def test_fresh():
    """Each trial starts from a fresh world"""
    assert ..., "did the first trial change the world for the second?"
'''
```

- The docstring is what the learner reads as the name of the test. Write it as a fact about correct behaviour.
- The assertion message is a hint for someone who just failed. Show what you got, or name the usual cause. Do not state the fix.
- At least three tests: the normal case, an edge, and the mistake people really make. The third is the reason for the drill.
- Avoid tests that reject a correct solution of another shape. Test behaviour, not structure.
- Everything in the learner's code is available to the tests by name. Tests may be `async def`.

## The starter

Give the function names, arguments and any helper code, and nothing about the method. A cold rebuild starts from the same starter a week later, so it must be a fair start for someone who remembers the idea but not your naming.

## Hints and after

Three hints, each more specific, none of them code to paste. `after` connects the thing they built to where it lives in the real world.

## Traps in TOML

- Use literal strings `'''…'''` for code. Backslashes stay as written, so write `"\n"`, not `"\\n"`.
- Code cannot contain `'''`. Use `"""` for docstrings.
- Top-level keys come before the first table.

## Going live

A module may have one `[live]` block: a script that runs the learner's own functions with a real model. It gets `llm(messages)` (async), `emit(kind, text)` and `task`. Set `max_calls` low. Tools in a live script must be fakes, and the brief says that it uses the learner's Claude usage.
