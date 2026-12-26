"""Everything the app sends is something the server takes: every request in web/js is compared with the server's own description."""

import re
from pathlib import Path

JS = Path(__file__).resolve().parents[2] / "web" / "js"
CALL = re.compile(r"(?<![\w.])(getKept|get|post|put|del|call)\((?=[\"`])")
HOW = {"get": "GET", "getKept": "GET", "post": "POST", "put": "PUT", "del": "DELETE"}


def parts(s, i, end=")"):
    """The pieces between commas, from i to the bracket that closes, as they are written."""
    out, deep, a = [], 0, i
    while True:
        c = s[i]
        if c in "\"'`":
            i = after_text(s, i)
            continue
        if deep == 0 and c in "," + end:
            out.append(s[a:i].strip())
            a = i + 1
            if c == end:
                return [x for x in out if x]
        deep += (c in "([{") - (c in ")]}")
        i += 1


def after_text(s, i):
    q, i = s[i], i + 1
    while s[i] != q:
        if s[i] == "\\":
            i += 1
        elif q == "`" and s[i:i + 2] == "${":
            deep = 1
            i += 2
            while deep:
                deep += (s[i] == "{") - (s[i] == "}")
                i += 1
            continue
        i += 1
    return i + 1


def names(obj):
    """{ a, b: 1, ...(x && { c }) } gives {a, b} and says that there is more."""
    if not obj.startswith("{"):
        return set(), True
    bits = parts(obj, 1, "}")
    return {re.match(r"[\w$]+", b)[0] for b in bits if not b.startswith("...")}, any(b.startswith("...") for b in bits)


def requests():
    for f in sorted(p for p in JS.rglob("*.js") if p.name != "api.js"):  # api.js only passes on
        s = f.read_text(encoding="utf-8")
        for m in CALL.finditer(s):
            args, how = parts(s, m.end()), HOW.get(m[1])
            if m[1] == "call":
                how, args = args[0].strip('"'), args[1:]
                more = dict(re.match(r"(\w+)(?::\s*(.*))?$", b, re.S).groups() for b in parts(args[1], 1, "}")) if len(args) > 1 else {}
                args = [args[0], more.get("query" if how == "GET" else "body") or "{}"]
            path = args[0]
            if path[-1] not in "\"`":
                path = re.sub(r'"\s*\+\s*.*$', '${x}"', path)  # "/v1/teams/" + id
            yield f"{f.name}: {m[1]}({args[0]}", how, re.sub(r"\$\{[^}]*\}", "x", path.strip('"`')), args[1] if len(args) > 1 else "{}"


def deref(api, s):
    return api["components"]["schemas"][s["$ref"].split("/")[-1]] if "$ref" in s else s


def test_every_request_fits(world):
    api = world.app.openapi()
    paths = [(re.compile(re.sub(r"\{\w+\}", "[^/]+", p) + "$"), v) for p, v in api["paths"].items()]
    seen, wrong = 0, []
    for where, how, path, given in requests():
        if not path.startswith("/v1/"):
            continue
        seen += 1
        op = next((v[how.lower()] for p, v in sorted(paths, key=lambda x: "+" in x[0].pattern) if p.match(path) and how.lower() in v), None)
        if not op:
            wrong.append(f"{where}: the server has no {how} {path}")
            continue
        if how == "GET":
            takes = {p["name"]: p["required"] for p in op.get("parameters", []) if p["in"] == "query"}
            if given == "null":
                given = "{}"
        else:
            assert not [p for p in op.get("parameters", []) if p["in"] == "query"], f"{path}: what is sent belongs in the body"
            schema = deref(api, op.get("requestBody", {}).get("content", {}).get("application/json", {}).get("schema", {}))
            for part in schema.get("anyOf", []) or [schema]:
                if "properties" in deref(api, part):
                    schema = deref(api, part)
            takes = {k: k in schema.get("required", []) for k in schema.get("properties", {})}
        if given in ("null", "undefined"):
            wrong.append(f"{where}: sends nothing")
            continue
        has, more = names(given)
        if has - takes.keys():
            wrong.append(f"{where}: the server does not know {sorted(has - takes.keys())}")
        if not more and (missing := {k for k, must in takes.items() if must} - has):
            wrong.append(f"{where}: {sorted(missing)} is missing")
    assert not wrong, "\n".join(wrong)
    assert seen > 45, seen
