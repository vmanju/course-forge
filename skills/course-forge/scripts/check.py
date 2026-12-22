#!/usr/bin/env python3
"""Check a course folder before anyone learns from it.

    python3 check.py <course-folder> [--only module-id]

Structure, then proof: every reference solution passes its tests, every starter fails them, every lab
runs, and no lab goal is already met when the lab opens. Drills run in parallel, each in its own process."""
import argparse, concurrent.futures as cf, json, os, pathlib, shutil, subprocess, sys, tempfile

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import build as B

NEED = {"title": str, "part": str, "from": str, "minutes": int, "promise": str, "predict": dict, "ladder": list, "lab": dict, "drill": list, "oral": dict, "quest": list, "card": list, "source": list}
RUN = """import asyncio,sys,json
exec(open(sys.argv[1]).read())
print(asyncio.run(run_tests(open(sys.argv[2]).read())))"""


def structure(c):
    bad = []
    for k in ("id", "title", "short", "tagline", "thing", "learner", "search", "path_title", "path_note", "end_title", "end_note"):
        if not c.get(k):
            bad.append(f"course.toml: '{k}' is missing")
    if len(c.get("search", "")) > 600:
        bad.append("course.toml: 'search' is over 600 characters")
    seen = {}
    for m in c["modules"]:
        w = m["id"]
        say = lambda t: bad.append(f"{w}: {t}")
        if not w.isalnum():
            say("module ids use letters and digits only, because they become page addresses")
        if w in ("home", "review", "notebook", "rebuild"):
            say("this id is a page of the workbook itself, so choose another")
        for k, t in NEED.items():
            if k not in m:
                say(f"'{k}' is missing")
            elif not isinstance(m[k], t):
                say(f"'{k}' should be a {t.__name__}")
        if any(x.startswith(w + ":") and "missing" in x for x in bad):
            continue
        p = m["predict"]
        if p["kind"] == "choice" and not 0 <= p["answer"] < len(p["options"]):
            say("predict.answer is not one of the options")
        if p["kind"] == "number" and "tolerance" not in p:
            say("predict needs a tolerance")
        if len(m["ladder"]) < 2:
            say("needs at least two ladder questions")
        for i, q in enumerate(m["ladder"], 1):
            for k in ("ask", "listen_for", "trap", "idea"):
                if not q.get(k):
                    say(f"ladder {i}: '{k}' is missing")
            if not 2 <= len(q.get("listen_for", [])) <= 5:
                say(f"ladder {i}: give 2 to 5 listen_for points")
            if "?" not in q.get("ask", ""):
                say(f"ladder {i}: the prompt does not ask a question")
        if not 3 <= len(m["oral"]["rubric"]) <= 6:
            say("oral.rubric needs 3 to 6 points")
        if len(m["card"]) < 3:
            say("needs at least three review cards")
        if not m["quest"]:
            say("needs at least one side quest")
        for s in m["source"]:
            if not s["url"].startswith("https://"):
                say(f"source is not an https link: {s['url']}")
        lab = m["lab"]
        for k in ("title", "brief", "debrief", "type"):
            if not lab.get(k):
                say(f"lab.{k} is missing")
        if lab.get("type") == "sort":
            for it in lab["item"]:
                if it["bucket"] not in lab["buckets"]:
                    say(f"lab item is in an unknown bucket: {it['bucket']}")
        for i, d in enumerate(m["drill"], 1):
            for k in ("title", "brief", "starter", "tests", "solution", "hints", "provides", "after"):
                if not d.get(k):
                    say(f"drill {i}: '{k}' is missing")
            for n in d.get("provides", []):
                if n in seen:
                    say(f"drill {i}: '{n}' is already provided by {seen[n]}")
                seen[n] = w
            if d.get("tests", "").count("def test_") < 3:
                say(f"drill {i}: write at least three tests")
    return bad


def drill(job):
    name, payload, want = job
    with tempfile.TemporaryDirectory() as t:
        t = pathlib.Path(t)
        (t / "run.py").write_text(RUN)
        (t / "p.json").write_text(json.dumps(payload))
        try:
            r = subprocess.run([sys.executable, "-I", str(t / "run.py"), str(B.ENGINE / "runner.py"), str(t / "p.json")], capture_output=True, text=True, timeout=20)
        except subprocess.TimeoutExpired:
            return f"{name}: ran for 20 seconds without finishing"
    if r.returncode:
        return f"{name}: the runner crashed: {r.stderr.strip()[-300:]}"
    d = json.loads(r.stdout.strip().splitlines()[-1])
    fails = [x for x in d["tests"] if not x["ok"]]
    if want == "pass" and (d["error"] or fails or not d["tests"]):
        return f"{name}: reference solution fails. {d['error'] or [(x['name'], x['msg']) for x in fails]}"
    if want == "fail" and not d["error"] and not fails:
        return f"{name}: the untouched starter already passes every test"


def drills(c, only):
    kit, jobs = [], []
    for m in c["modules"]:
        for i, d in enumerate(m["drill"], 1):
            for code, want in ((d["solution"], "pass"), (d["starter"], "fail")):
                if not only or m["id"] == only:
                    jobs.append((f"{m['id']} drill {i}", {"kit": list(kit), "code": code, "tests": d["tests"]}, want))
            kit.append({"provides": d["provides"], "code": "", "fallback": d["solution"]})
    with cf.ThreadPoolExecutor(min(6, os.cpu_count() or 2)) as ex:
        return [x for x in ex.map(drill, jobs) if x], len(jobs)


LABTEST = """
const LABS=%s,C=%s;let bad=[];
for(const m of C.modules){const L=m.lab,F=LABS[m.id];try{
 if(L.type==='explore'){const p=Object.fromEntries(L.param.map(q=>[q.id,q.value]));const r=F.compute(p);
  if(!(r.stats||r.bars||r.line||r.rows))bad.push(m.id+': lab draws nothing');
  F.goals.forEach((g,i)=>{if(g(p,r))bad.push(m.id+': lab goal '+(i+1)+' is met before the learner touches anything')});
  const span=q=>q.kind==='toggle'?[true,false]:q.kind==='choice'?q.options:q.kind==='text'?[q.value,...(q.tries||[])]:(()=>{const n=Math.round((q.max-q.min)/q.step),m=Math.min(n,40);return[...new Set([q.value,...Array.from({length:m+1},(_,i)=>+(q.min+Math.round(n*i/m)*q.step).toFixed(6))])]})();
  const met=F.goals.map(()=>false);const S=L.param.map(span);let n=S.reduce((a,s)=>a*s.length,1),cap=60000;
  for(let k=0;k<Math.min(n,cap);k++){let z=n>cap?Math.floor(Math.random()*n):k;const q={};L.param.forEach((a,i)=>{q[a.id]=S[i][z%%S[i].length];z=Math.floor(z/S[i].length)});const o=F.compute(q);
   for(const b of o.bars||[])if(typeof b[1]!=='number'||isNaN(b[1])){bad.push(m.id+': bar "'+b[0]+'" is not a number');k=1e9;break}
   F.goals.forEach((g,i)=>{if(g(q,o))met[i]=true});if(met.every(Boolean)&&k>300)break}
  met.forEach((v,i)=>{if(!v)bad.push(m.id+': no setting found that meets lab goal '+(i+1))});
 }else if(L.type==='craft'){L.round.forEach((r,i)=>{const v=F.checks[i](r.starter||'');if(v.ok)bad.push(m.id+': craft round '+(i+1)+' accepts its own starter');
  if(!r.example)bad.push(m.id+': craft round '+(i+1)+' needs an example answer');else{const w=F.checks[i](r.example);if(!w.ok)bad.push(m.id+': craft round '+(i+1)+' rejects its example: '+w.msg)}})}
}catch(e){bad.push(m.id+': lab crashed: '+e.message)}}
console.log(JSON.stringify(bad));
"""


def labs(c):
    if not shutil.which("node"):
        return ["labs were NOT checked: node is not installed"]
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
        f.write(LABTEST % (B.labs_js(c), json.dumps(c, default=str)))
    try:
        r = subprocess.run(["node", f.name], capture_output=True, text=True, timeout=90)
        return json.loads(r.stdout) if r.returncode == 0 else [f"labs: {r.stderr.strip()[-600:]}"]
    finally:
        os.unlink(f.name)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("course")
    a.add_argument("--only", help="check one module, even if others are not written yet")
    a = a.parse_args()
    c = B.load(a.course, partial=bool(a.only))
    if a.only and a.only not in [m['id'] for m in c['modules']]:
        sys.exit(f"there is no module '{a.only}' in course.toml, or its file is missing")
    bad = structure(c)
    n = 0
    if not bad:
        with cf.ThreadPoolExecutor(2) as ex:
            fl, fd = ex.submit(labs, c), ex.submit(drills, c, a.only)
            d, n = fd.result()
            bad = d + fl.result()
    kit = pathlib.Path(a.course) / "kit.svg"
    if kit.exists():
        bad += [f"kit.svg has no part for '{m['id']}'" for m in c["modules"] if f'data-part="{m["id"]}"' not in kit.read_text()]
    print("\n".join("✗ " + b for b in bad) or f"✓ {len(c['modules'])} modules, {n} drill runs, {len(c['modules'])} labs: all checks pass")
    sys.exit(bool(bad))
