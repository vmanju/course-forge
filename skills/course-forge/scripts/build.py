#!/usr/bin/env python3
"""Turn a course folder into a workbook: dist/index.html, plus dist/py/ with Python for the browser.

    python3 build.py <course-folder> [-o out.html]

Needs Python 3.11 or newer. The first build downloads 12 MB of Pyodide from its official CDN and checks
it against the checksums below; later builds reuse it."""
import argparse, hashlib, html, json, pathlib, shutil, sys, tomllib, urllib.request

PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/"  # engine.js names the same version
PY_FILES = {
    "pyodide.asm.wasm": "a50dd1843f805a0b7c45b61037ee0d7b26dfe85efe0e18ef95a34ad24e401f5f",
    "python_stdlib.zip": "16611534726e5d8ac2bd8f926410b2dcb8d6f49aa24913463533b457a2115c16",
    "pyodide-lock.json": "9c45b916001a750f4102fc287494f3eab215909c7535c626a20db80fd6333e2c",
}
CACHE = pathlib.Path.home() / ".cache" / "course-forge" / "pyodide-0.27.7"
ENGINE = pathlib.Path(__file__).resolve().parent.parent / "assets" / "engine"


def load(folder, partial=False):
    folder = pathlib.Path(folder)
    course = tomllib.loads((folder / "course.toml").read_text())
    order = [i for u in course["units"] for i in u["modules"]]
    course["modules"] = []
    for mid in order:
        path = folder / "modules" / f"{mid}.toml"
        if not path.exists() and partial:
            continue
        if not path.exists():
            sys.exit(f"course.toml lists '{mid}' but {path} does not exist")
        try:
            m = tomllib.loads(path.read_text())
        except tomllib.TOMLDecodeError as e:
            sys.exit(f"{path}: {e}")
        course["modules"].append({"id": mid, "drill": [], **m})
    return course


def labs_js(course):
    """Lab code is written into the page as real functions, so no eval is needed."""
    out = []
    for m in course["modules"]:
        lab = m["lab"]
        if lab["type"] == "explore":
            goals = ",".join(f"(p,r)=>({g['check']})" for g in lab["goal"])
            out.append(f"{json.dumps(m['id'])}:{{compute(p){{\n{lab['compute'].strip()}\n}},goals:[{goals}]}}")
        elif lab["type"] == "craft":
            fns = ",\n".join(f"(text)=>{{\n{r['check'].strip()}\n}}" for r in lab["round"])
            out.append(f"{json.dumps(m['id'])}:{{checks:[{fns}]}}")
    return "{\n" + ",\n".join(out) + "\n}"


def public(course):
    """What the page needs as data: everything except lab code, which is already in the page."""
    c = json.loads(json.dumps(course, default=str))
    for m in c["modules"]:
        m["lab"].pop("compute", None)
        for g in m["lab"].get("goal", []) + m["lab"].get("round", []):
            g.pop("check", None)
    return c


def default_kit(course):
    """A plain parts frame, for a course that ships no kit.svg."""
    ms, cols = course["modules"], 5
    rows = -(-len(ms) // cols)
    g = [f'<svg viewBox="0 0 600 {rows * 96 + 28}" role="group" aria-label="Parts">']
    g.append(f'<rect x="6" y="6" width="588" height="{rows * 96 + 16}" rx="12" fill="none" stroke="#fff" stroke-width="3"/>')
    for i, m in enumerate(ms):
        x, y = 24 + (i % cols) * 113, 24 + (i // cols) * 96
        g.append(f'<g data-part="{m["id"]}" data-c="{["#fff", "#ffd21f", "#ff8a7a", "#a9c4ff"][i % 4]}"><rect class="b" x="{x}" y="{y}" width="98" height="78" rx="{8 + (i * 7) % 28}"/></g>')
    return "".join(g) + "</svg>"


def python_files(dest):
    """Put Python's data files beside the page, because claude.ai pages may not fetch them from a CDN."""
    good = lambda p, want: p.exists() and hashlib.sha256(p.read_bytes()).hexdigest() == want
    for name, want in PY_FILES.items():
        if good(dest / name, want):
            continue
        cached = CACHE / name
        if not good(cached, want):
            CACHE.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(PYODIDE + name, timeout=60) as r:
                data = r.read()
            if hashlib.sha256(data).hexdigest() != want:
                sys.exit(f"{name} from {PYODIDE} does not match its checksum, so it was not used")
            cached.write_bytes(data)
        dest.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(cached, dest / name)


def build(folder, out=None):
    folder = pathlib.Path(folder)
    course = load(folder)
    read = lambda n: (ENGINE / n).read_text()
    kit = folder / "kit.svg"
    theme = course.get("theme", {})
    data = json.dumps(public(course), ensure_ascii=False).replace("<", "\\u003c")
    fill = {
        "TITLE": html.escape(course["title"]), "SEARCH": html.escape(course["search"], quote=True), "CSS": read("engine.css"),
        "THEME": ":root{" + ";".join(f"--{k}:{v}" for k, v in theme.items()) + "}" if theme else "",
        "KIT": kit.read_text() if kit.exists() else default_kit(course), "COURSE": data, "RUNNER": read("runner.py"),
        "PROMPTS": read("prompts.js"), "LABS": labs_js(course), "JS": read("engine.js"),
    }
    page = read("engine.html")
    for part in ("RUNNER", "PROMPTS", "LABS", "JS"):
        if "</script" in fill[part].lower():
            sys.exit(f"{part} contains '</script', which would end the page's script early")
    # One pass over the template, so text inside a course can never be mistaken for a slot.
    pieces = []
    for i, chunk in enumerate(page.split("{{")):
        if i == 0:
            pieces.append(chunk)
        else:
            key, rest = chunk.split("}}", 1)
            pieces += [fill[key], rest]
    out = pathlib.Path(out) if out else folder / "dist" / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(pieces))
    return out, course


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("course")
    a.add_argument("-o", "--out")
    a = a.parse_args()
    path, c = build(a.course, a.out)
    if any(m["drill"] for m in c["modules"]):
        python_files(path.parent / "py")
    print(f"{path}  {path.stat().st_size // 1024} KB, {len(c['modules'])} modules")
