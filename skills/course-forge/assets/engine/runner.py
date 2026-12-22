# Runs drill code against its tests. The same file runs in the browser (Pyodide) and in check.py.
import sys, types, io, json, traceback, inspect, contextlib


def _load(name, src, extra=None):
    m = types.ModuleType(name)
    m.__dict__.update(extra or {})
    sys.modules[name] = m
    exec(compile(src, name + ".py", "exec"), m.__dict__)
    return m


def _kit(parts):
    """parts: [{"provides": [...], "code": str, "fallback": str}] become one importable module, `kit`."""
    kit = types.ModuleType("kit")
    sys.modules["kit"] = kit
    for i, p in enumerate(parts):
        names, got = p["provides"], None
        for src in (p.get("code"), p["fallback"]):
            if not src:
                continue
            try:
                got = _load(f"_kit{i}", src)
                if all(hasattr(got, n) for n in names):
                    break
            except Exception:
                got = None
        for n in names:
            setattr(kit, n, getattr(got, n))
    return kit


def _explain(e):
    tb = traceback.extract_tb(e.__traceback__)
    mine = [f for f in tb if f.filename == "part.py"]
    where = f" (your line {mine[-1].lineno})" if mine else ""
    if isinstance(e, AssertionError):
        return (str(e) or "The check failed.") + where
    if isinstance(e, NotImplementedError):
        return "Not written yet." + where
    return f"{type(e).__name__}: {e}{where}"


async def run_tests(payload):
    p = json.loads(payload)
    out, res = io.StringIO(), {"tests": [], "error": None}
    with contextlib.redirect_stdout(out):
        try:
            _kit(p.get("kit", []))
            part = _load("part", p["code"])
        except SyntaxError as e:
            res["error"] = f"Python could not read the code: {e.msg} (line {e.lineno})"
        except Exception as e:
            res["error"] = _explain(e)
        else:
            shared = {k: v for k, v in part.__dict__.items() if not k.startswith("__")}
            t = _load("tests", p["tests"], shared)
            for name, fn in list(t.__dict__.items()):
                if not name.startswith("test_") or not callable(fn):
                    continue
                row = {"name": (fn.__doc__ or name[5:].replace("_", " ")).strip(), "ok": True, "msg": ""}
                try:
                    r = fn()
                    if inspect.isawaitable(r):
                        await r
                except Exception as e:
                    row.update(ok=False, msg=_explain(e))
                res["tests"].append(row)
    res["stdout"] = out.getvalue()[-4000:]
    return json.dumps(res)


async def run_live(payload, ask, emit):
    """Run a module's live script with the learner's parts. `ask` reaches a real model."""
    p = json.loads(payload)

    async def llm(messages):
        return str(await ask(json.dumps(messages)))

    def say(kind, text):
        emit(str(kind), str(text))

    try:
        _kit(p.get("kit", []))
        src = "async def _main():\n" + "\n".join("    " + l for l in p["script"].splitlines())
        m = _load("live", src, {"llm": llm, "emit": say, "task": p["task"]})
        await m._main()
        return json.dumps({"error": None})
    except Exception as e:
        return json.dumps({"error": _explain(e)})
