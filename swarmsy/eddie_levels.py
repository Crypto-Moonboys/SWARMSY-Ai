#!/usr/bin/env python3
"""SWARMSY one-leader job. No server deployment, score API, or executable model output."""
import fcntl
import json
import os
from pathlib import Path
import shutil
import tempfile
import urllib.request

SOURCE = Path(__file__).resolve().parent / "testingone"
ROOT = Path(os.environ.get("STATE_DIRECTORY", "."))
BASE = "d0f3e3ed01d58cf4a79d24549f8497500c6517a6"
MODEL = "qwen3:4b-instruct"
LEVELS = [("Stencil Alley", "left and right alley ambushes", 1),
          ("Rivet Viaduct", "crossfire and weaving under a moving train", 3)]


def design(name, mood, previous):
    # Ten minutes, two thirty-second waves per minute. Only integers reach the engine.
    schema = {"type": "object", "properties": {
        "patterns": {"type": "array", "minItems": 20, "maxItems": 20,
                     "items": {"type": "integer", "enum": [0, 1, 2, 3, 4]}}},
        "required": ["patterns"], "additionalProperties": False}
    prompt = ("You are Eddie Stax, GraffPUNKS wall keeper. Keep the street's memory visible. "
              "Protect the Paint Path in Queens 3008. Design TESTINGONE level " + name +
              ". Theme: " + mood + ". Choose a signature formation for EACH of 20 waves. "
              "0 centre, 1 left, 2 right, 3 weave, 4 pincer. Vary the formations, "
              "give players breathing space, end with a fierce final minute. "
              "Avoid repeating this earlier level: " + json.dumps(previous))
    data = json.dumps({"model": MODEL, "stream": False, "format": schema,
                       "messages": [{"role": "user", "content": prompt}],
                       "options": {"num_thread": 2, "num_ctx": 2048, "num_predict": 180,
                                   "temperature": 0.65}}).encode()
    req = urllib.request.Request("http://127.0.0.1:11434/api/chat", data,
                                 {"Content-Type": "application/json"})
    class LocalOnly(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None

    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), LocalOnly())
    with client.open(req, timeout=120) as response:
        reply = json.loads(response.read(32768))
    seq = json.loads(reply["message"]["content"])["patterns"]
    if (reply.get("done") is not True or type(seq) is not list or len(seq) != 20
            or any(type(x) is not int or not 0 <= x <= 4 for x in seq)
            or len(set(seq)) < 3 or seq == previous):
        raise ValueError("Expected twenty varied legal formation choices")
    return seq


def edit(folder, filename, edits):
    path = folder / filename
    text = path.read_text()
    for old, new in edits:
        if old not in text:
            raise ValueError("Source layout changed in " + filename)
        text = text.replace(old, new)
    path.write_text(text)


def build(number, name, offset, seq):
    with tempfile.TemporaryDirectory(dir=ROOT) as staging:
        draft = Path(staging) / "game"
        shutil.copytree(SOURCE, draft)
        edit(draft, "engine.js", [
            ("const pattern = f % 5;", "const signature = " + json.dumps(seq) +
             "[n - 1];\n  const pattern = f === 0 ? 0 : f % 3 === 0 ? (signature + " +
             str(offset) + ") % 5 : signature;")])
        edit(draft, "game.js", [
            ("async function api(path, data) {\n  const response = await fetch('./api/' + path, {\n    signal: AbortSignal.timeout(4500),\n    cache: 'no-store',\n    ...(data && {\n      method: 'POST',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify(data),\n    }),\n  });\n  const value = await response.json();\n  if (!response.ok)\n    throw Object.assign(new Error(value.error), { status: response.status, retry: value.retryMs });\n  return value;\n}", "async function api() { throw new Error('Offline level'); }"),
            ("'testingone-' + key", "'eddie-" + str(number) + "-' + key"),
            ("wtf = false;", "wtf = true;"),
            ("'Play WTF mode'", repr("Play " + name))])
        edit(draft, "index.html", [
            ("<title>TESTINGONE · Block Topia</title>", "<title>TESTINGONE · " + name + "</title>"),
            ('id="classic"', 'id="classic" disabled style="display:none"'),
            ('aria-label="Play WTF mode"', 'aria-label="Play ' + name + '"')])
        (draft / "level.json").write_text(json.dumps(dict(leader="Eddie Stax", model=MODEL,
            source=BASE, name=name, patterns=seq, seconds=600, bits=1, ranked=False)))
        draft.rename(ROOT / ("level-" + str(number)))


if __name__ == "__main__":
    lock = (ROOT / ".eddie.lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    previous = []
    for number, (name, mood, offset) in enumerate(LEVELS, 2):
        manifest = ROOT / ("level-" + str(number)) / "level.json"
        if not manifest.exists():
            choices = design(name, mood, previous)
            build(number, name, offset, choices)
        previous = json.loads(manifest.read_text())["patterns"]
        print("Eddie Stax draft ready", name, manifest, flush=True)

