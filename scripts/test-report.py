# /// script
# requires-python = ">=3.10"
# dependencies = ["xlsxwriter", "openpyxl"]
# ///
"""Builds tests/test-cases.xlsx from the last test and mutation runs. Run: npm run test:report"""
import json, re, sys, warnings
from collections import Counter
from datetime import datetime
from pathlib import Path
import openpyxl, xlsxwriter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "tests/.results"
OUT = ROOT / "tests/test-cases.xlsx"

if (OUT.parent / f".~lock.{OUT.name}#").exists() or (OUT.parent / f"~${OUT.name}").exists():
    sys.exit(f"{OUT.name} is open in another program. Close it first, so no unsaved edit is lost.")
warnings.simplefilter("ignore")  # openpyxl cannot read data bars, which only the rebuilt sheets have
# The Limits sheet is edited by hand, so what is in the file wins over the LIMITS list below.
old = openpyxl.load_workbook(OUT) if OUT.exists() else None
mine = old["Limits"] if old and "Limits" in old.sheetnames else None

run = json.loads((RES / "vitest.json").read_text())
mut = json.loads((RES / "mutation.json").read_text())
bugs = json.loads((ROOT / "tests/bugs.json").read_text())

# test.fails passes in the report because it is expected to fail, so the sheet must say so.
gaps = {m for f in (ROOT / "tests").rglob("*.test.ts") for m in re.findall(r"test\.fails\(\s*['\"`]([A-Z]+-\d+)", f.read_text())}
cases = []
for f in run["testResults"]:
    path = Path(f["name"]).relative_to(ROOT).as_posix()
    for t in f["assertionResults"]:
        parts = t["title"].split(" | ")
        tid, given, want = parts[0], " | ".join(parts[1:-1]), parts[-1]
        anc = t["ancestorTitles"]
        status = "Known gap" if tid in gaps else {"passed": "Pass", "failed": "FAIL"}.get(t["status"], "Skipped")
        why = re.sub(r"\x1b\[\d+m", "", t["failureMessages"][0]).split("\n")[0].replace(" // Object.is equality", "") if t["failureMessages"] else ""
        cases.append(dict(id=tid, area=anc[0], group=anc[1] if len(anc) > 1 else "general", given=given, want=want, status=status, ms=round(t.get("duration") or 0), file=path, why=why, level="Unit" if "/unit/" in path else "Integration"))
cases.sort(key=lambda c: (c["id"].split("-")[0], int(c["id"].split("-")[1])))

by_id = {c["id"]: c for c in cases}
owner = Counter(i for b in bugs for i in b["tests"])
problems = [f"id used twice: {i}" for i, n in Counter(c["id"] for c in cases).items() if n > 1]
problems += [f"red test without a bug: {c['id']}" for c in cases if c["status"] == "FAIL" and not owner[c["id"]]]
problems += [f"bug test not found or in 2 bugs: {i}" for i, n in owner.items() if i not in by_id or n > 1]
if problems:
    sys.exit("\n".join(problems))
bug_of = {i: n for n, b in enumerate(bugs, 1) for i in b["tests"]}

wb = xlsxwriter.Workbook(OUT, {"strings_to_formulas": False, "strings_to_urls": False})
wb.set_calc_mode("auto")
BASE = {"font_name": "Arial", "font_size": 10, "valign": "top"}
F = lambda **k: wb.add_format({**BASE, **k})
text, wrap, mid, num, pct = F(), F(text_wrap=True), F(align="center"), F(num_format="#,##0"), F(num_format="0.0%")
bold, title, note = F(bold=True), F(bold=True, font_size=16, font_color="#A3122A"), F(font_color="#666666", text_wrap=True)
head = F(bold=True, bg_color="#A3122A", font_color="#FFFFFF", text_wrap=True, valign="vcenter")
head_c = F(bold=True, bg_color="#A3122A", font_color="#FFFFFF", text_wrap=True, valign="vcenter", align="center")
head_r = F(bold=True, bg_color="#A3122A", font_color="#FFFFFF", text_wrap=True, valign="vcenter", align="right")
CENTER = {"Bug no.", "Red tests", "Time (ms)", "Line"}
total_n, total_p, total_t = F(bold=True, top=1, num_format="#,##0"), F(bold=True, top=1, num_format="0.0%"), F(bold=True, top=1)
good, bad, warn = F(font_color="#1E6B34", bg_color="#DCEFE0"), F(bold=True, font_color="#A3122A", bg_color="#FBD5DC"), F(font_color="#7A5A00", bg_color="#FFF0C2")

def sheet(name, cols, tab=None, numbers=False):
    ws = wb.add_worksheet(name)
    ws.hide_gridlines(2)
    if tab: ws.set_tab_color(tab)
    for i, (label, width, _) in enumerate(cols):
        ws.set_column(i, i, width)
        ws.write(0, i, label, head_c if label in CENTER else head_r if numbers and i else head)
    ws.set_row(0, 22)
    ws.freeze_panes(1, 1)
    ws.set_landscape(); ws.fit_to_pages(1, 0); ws.repeat_rows(0)
    return ws

def color_status(ws, rng):
    for word, fmt in (("FAIL", bad), ("Pass", good), ("Known gap", warn)):
        ws.conditional_format(rng, {"type": "cell", "criteria": "==", "value": f'"{word}"', "format": fmt})

summary = wb.add_worksheet("Summary")

CASE = [("ID", 9, "id"), ("Feature", 24, "area"), ("Group", 26, "group"), ("Input / situation", 52, "given"), ("Expected result", 46, "want"), ("Result", 11, "status"), ("Bug no.", 8, None), ("What happened instead", 52, "why"), ("Time (ms)", 9, "ms"), ("File", 36, "file")]
size = {}
for level, tab in (("Unit", "#5E9E6E"), ("Integration", "#4472C4")):
    ws = sheet(f"{level} tests", CASE, tab)
    rows = [c for c in cases if c["level"] == level]
    size[level] = len(rows) + 1
    for r, c in enumerate(rows, 1):
        for i, (_, _, key) in enumerate(CASE):
            v = bug_of.get(c["id"], "") if key is None else c[key]
            ws.write(r, i, v, mid if key in ("ms", None) else wrap if i in (3, 4, 7) else text)
    ws.autofilter(0, 0, len(rows), len(CASE) - 1)
    color_status(ws, f"F2:F{len(rows) + 1}")

BUG = [("Bug no.", 8, 0), ("Severity", 12, 0), ("What is wrong", 48, 0), ("Red tests", 9, 0), ("Test IDs", 24, 0), ("Example input", 40, 0), ("Expected", 36, 0), ("What happened before the fix", 48, 0), ("Where it was", 27, 0), ("Cause", 52, 0), ("State", 10, 0)]
ws = sheet("Bugs", BUG, "#D7263D")
for n, b in enumerate(bugs, 1):
    red = [i for i in b["tests"] if by_id[i]["status"] == "FAIL"]
    c = by_id[(red or b["tests"])[0]]
    vals = [n, b["severity"], b["title"], len(red), ", ".join(b["tests"]), c["given"], c["want"], b["was"], b["where"], b["cause"], "Open" if red else "Fixed"]
    for i, v in enumerate(vals):
        ws.write(n, i, v, mid if i in (0, 3) else wrap)
ws.autofilter(0, 0, len(bugs), len(BUG) - 1)
ws.conditional_format(f"K2:K{len(bugs) + 1}", {"type": "cell", "criteria": "==", "value": '"Open"', "format": bad})
ws.conditional_format(f"K2:K{len(bugs) + 1}", {"type": "cell", "criteria": "==", "value": '"Fixed"', "format": good})
nopen = sum(any(by_id[i]["status"] == "FAIL" for i in b["tests"]) for b in bugs)

MUT = [("Source file", 30, 0), ("Changes made", 10, 0), ("Caught by a test", 10, 0), ("Caught by timeout", 10, 0), ("Not caught", 10, 0), ("No test runs it", 10, 0), ("Not valid", 10, 0), ("Score", 9, 0)]
ws = sheet("Mutation tests", MUT, "#F08FA8", numbers=True)
mrows = []
for path, f in sorted(mut["files"].items()):
    s = Counter(m["status"] for m in f["mutants"])
    mrows.append((path, s["Killed"], s["Timeout"], s["Survived"], s["NoCoverage"], s["CompileError"] + s["RuntimeError"] + s["Ignored"]))
for r, (path, k, t, sv, nc, iv) in enumerate(mrows, 1):
    x = r + 1
    ws.write(r, 0, path, text)
    ws.write_formula(r, 1, f"=SUM(C{x}:G{x})", num, k + t + sv + nc + iv)
    for i, v in enumerate((k, t, sv, nc, iv), 2): ws.write(r, i, v, num)
    ws.write_formula(r, 7, f"=IFERROR((C{x}+D{x})/SUM(C{x}:F{x}),0)", pct, (k + t) / max(1, k + t + sv + nc))
L = len(mrows) + 1
ws.write(L, 0, "Total", total_t)
for i in range(1, 7):
    col = "ABCDEFG"[i]
    ws.write_formula(L, i, f"=SUM({col}2:{col}{L})", total_n, sum(sum(r[1:]) if i == 1 else r[i - 1] for r in mrows))
K, T, S, N = (sum(r[i] for r in mrows) for i in (1, 2, 3, 4))
score = (K + T) / (K + T + S + N)
ws.write_formula(L, 7, f"=IFERROR((C{L + 1}+D{L + 1})/SUM(C{L + 1}:F{L + 1}),0)", total_p, score)
ws.conditional_format(f"H2:H{L}", {"type": "data_bar", "bar_color": "#F8C8D4", "min_type": "num", "min_value": 0, "max_type": "num", "max_value": 1})
ws.merge_range(L + 2, 0, L + 4, 7, "Stryker changes 1 small thing in the code at a time and runs the tests. A change that no test notices shows a hole in the tests. Score = caught / (caught + not caught + no test).", note)

LEFT = [("Source file", 28, 0), ("Line", 7, 0), ("Kind of change", 22, 0), ("Original code", 60, 0), ("Changed to", 46, 0), ("Why it is left", 16, 0)]
ws = sheet("Mutants left", LEFT, "#F8C8D4")
r = 0
def cut(src, loc):
    ls = src.split("\n")[loc["start"]["line"] - 1 : loc["end"]["line"]]
    ls[-1] = ls[-1][: loc["end"]["column"] - 1]
    ls[0] = ls[0][loc["start"]["column"] - 1 :]
    return " ".join(x.strip() for x in ls)[:300]
for path, f in sorted(mut["files"].items()):
    for m in sorted(f["mutants"], key=lambda m: m["location"]["start"]["line"]):
        if m["status"] not in ("Survived", "NoCoverage"): continue
        r += 1
        for i, v in enumerate((path, m["location"]["start"]["line"], re.sub(r"(?<=[a-z])(?=[A-Z])", " ", m["mutatorName"]), cut(f["source"], m["location"]), m.get("replacement", "")[:300], "Not caught" if m["status"] == "Survived" else "No test runs it")):
            ws.write(r, i, v, mid if i == 1 else wrap)
ws.autofilter(0, 0, max(r, 1), len(LEFT) - 1)

LIMITS = [
    ("Known gap", "Landscape PDF pages made by turning the page (LaTeX, Excel) give \"No text found\". Test TXT-39 records it. The code comment in readPage calls it a known limit."),
    ("Pending", "Merge and split refuse a PDF that opens without a password but has an owner password. PDF to images works on the same file."),
    ("Pending", "The error for a locked PDF is developer text: \"PDFDocument.load(..., { ignoreEncryption: true })\" or an internal session id."),
    ("Pending", "Form fields are plain text after a merge: the typed value stays visible (MRG-56), but the field can no longer be edited."),
    ("Pending", "CSV files saved in an old Windows encoding lose their accents (café becomes caf�). UTF-8 and UTF-16 with a BOM are read correctly."),
    ("Not tested", "Firefox and Safari. All browser tests run in Chromium only."),
    ("Not tested", "Real documents. Every sample is made in code, so odd files from scanners, old Office versions or other PDF tools can still find new bugs."),
    ("Not tested", "Very large files (hundreds of MB, thousands of pages), low memory phones, and the offline service worker."),
    ("Not tested", "Drawing, highlight, text and redaction tools in the PDF viewer. Only page tools, undo and save are covered."),
    ("Mutation scope", "Not mutated: Svelte screens, src/lo.ts (LibreOffice), confetti and the AVIF worker. Screen and LibreOffice tests do not run in the mutation pass."),
    ("Mutation scope", "src/viewers/md.ts line 5 (linkify) is shown as not caught, but MHT-02 does fail when the option is turned off by hand. The file loads once per test file, so Stryker ran only the first test that loads it."),
    ("Mutation scope", "Tests that fail today are skipped in the mutation pass, because Stryker needs a green start. The score will change when the bugs are fixed."),
]
ws = sheet("Limits", [("Type", 18, 0), ("What this test set does not prove", 120, 0)], "#FFD66B")
if mine:
    rgb = lambda c: "#" + c.rgb[2:] if c is not None and isinstance(c.rgb, str) and c.rgb[:2] == "FF" else None
    for col, d in mine.column_dimensions.items(): ws.set_column(f"{col}:{col}", d.width - 0.7109375)  # the writer adds this padding back
    for row in mine.iter_rows():
        for c in row:
            look = {"bold": c.font.b, "italic": c.font.i, "font_strikeout": c.font.strike, "font_color": rgb(c.font.color), "bg_color": rgb(c.fill.fgColor) if c.fill.fill_type else None}
            if c.value is not None or c.fill.fill_type: ws.write(c.row - 1, c.column - 1, c.value, head if c.row == 1 else F(text_wrap=True, **{k: v for k, v in look.items() if v}))
else:
    for r, row in enumerate(LIMITS, 1):
        for i, v in enumerate(row): ws.write(r, i, v, wrap)

# Summary, written last because it needs the sizes of the other sheets.
ws = summary
ws.hide_gridlines(2); ws.set_tab_color("#A3122A")
ws.set_column(0, 0, 38); ws.set_column(1, 6, 13)
ws.write(0, 0, "locadocs test cases", title); ws.set_row(0, 24)
when = datetime.fromtimestamp(run["startTime"] / 1000)
reds = sum(c["status"] == "FAIL" for c in cases)
ws.merge_range(1, 0, 1, 6, f"Test run {when:%Y-%m-%d %H:%M}. {len(cases)} tests, {reds} red, {nopen} open bugs, {len(bugs) - nopen} fixed, mutation score {score:.1%}.", note)
def table(r, first, labels, keyf):
    for i, h in enumerate((first, "Tests", "Pass", "FAIL", "Known gap", "Pass rate")): ws.write(r, i, h, head_r if i else head)
    top = r + 1
    for label in labels:
        r += 1
        x = r + 1
        ws.write(r, 0, label, text)
        mine = [c for c in cases if keyf(c) == label]
        def count(status):
            parts = []
            for lv in ("Unit", "Integration"):
                if first == "Level" and lv != label: continue
                s, n = f"'{lv} tests'!", size[lv]
                parts.append(f'COUNTIF({s}$F$2:$F${n},"{status}")' if first == "Level" else f'COUNTIFS({s}$B$2:$B${n},$A{x},{s}$F$2:$F${n},"{status}")')
            return "=" + "+".join(parts)
        for i, st in enumerate(("Pass", "FAIL", "Known gap"), 2):
            ws.write_formula(r, i, count(st), num, sum(c["status"] == st for c in mine))
        ws.write_formula(r, 1, f"=SUM(C{x}:E{x})", num, len(mine))
        ws.write_formula(r, 5, f"=IFERROR(C{x}/B{x},0)", pct, sum(c["status"] == "Pass" for c in mine) / len(mine))
    r += 1
    x = r + 1
    ws.write(r, 0, "Total", total_t)
    for i, st in enumerate((None, "Pass", "FAIL", "Known gap"), 1):
        col = "ABCDE"[i]
        ws.write_formula(r, i, f"=SUM({col}{top + 1}:{col}{r})", total_n, sum(st in (None, c["status"]) for c in cases))
    ws.write_formula(r, 5, f"=IFERROR(C{x}/B{x},0)", total_p, sum(c["status"] == "Pass" for c in cases) / len(cases))
    ws.conditional_format(top, 3, r - 1, 3, {"type": "cell", "criteria": ">", "value": 0, "format": bad})
    return r + 2
r = table(3, "Level", ["Unit", "Integration"], lambda c: c["level"])
r = table(r, "Feature", list(dict.fromkeys(sorted(c["area"] for c in cases))), lambda c: c["area"])
for i, h in enumerate(("Mutation", "Changes", "Caught", "Left", "", "Score")): ws.write(r, i, h, head_r if i else head)
ws.write(r + 1, 0, "All mutated files", text)
ws.write_formula(r + 1, 1, f"=SUM('Mutation tests'!C{L + 1}:F{L + 1})", num, K + T + S + N)
ws.write_formula(r + 1, 2, f"='Mutation tests'!C{L + 1}+'Mutation tests'!D{L + 1}", num, K + T)
ws.write_formula(r + 1, 3, f"='Mutation tests'!E{L + 1}+'Mutation tests'!F{L + 1}", num, S + N)
ws.write_formula(r + 1, 5, f"='Mutation tests'!H{L + 1}", pct, score)
r += 3
ws.write(r, 0, "How to run again", bold)
for i, line in enumerate(("npm run test:json: runs every test and keeps the result", "npm run test:mutation: runs the mutation tests", "npm run test:report: builds this file from both results"), 1):
    ws.write(r + i, 0, line, text)
r += 5
ws.write(r, 0, "Sheets", bold)
for i, line in enumerate(("Unit tests, Integration tests: 1 row per test case, with the result of this run", "Bugs: every bug these tests found, what the app did before, and if it is fixed", "Mutation tests, Mutants left: how strong the tests are, and what they miss", "Limits: what this test set does not prove"), 1):
    ws.write(r + i, 0, line, text)
ws.set_landscape(); ws.fit_to_pages(1, 0)
wb.close()
print(f"{OUT.relative_to(ROOT)}: {len(cases)} tests, {reds} red, {nopen} open bugs, mutation {score:.1%}, {S + N} mutants left")
