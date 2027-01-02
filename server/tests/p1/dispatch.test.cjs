"use strict";
const { test } = require("node:test");
const a = require("node:assert/strict");
const { Worker } = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { fixture } = require("./owner.cjs");
const { roster } = require("../../utils/sparky/dispatch/registry");
const { digest } = require("../../utils/sparky/dispatch/policy");

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p1-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "fixture.db");
}
function setup(t, file) {
  const f = fixture(file);
  t.after(f.close);
  return f;
}
function race(file, op, q) {
  return new Promise((ok, fail) => {
    const worker = new Worker(
      `
      const { parentPort, workerData:d } = require("node:worker_threads");
      const f = require(d.module).fixture(d.file);
      const result = d.op === "submit" ? f.api.submit("alice", d.q) : f.api.claim("node", "waterfront");
      f.close();
      parentPort.postMessage(result);
    `,
      {
        eval: true,
        workerData: { file, op, q, module: require.resolve("./owner.cjs") },
      },
    );
    worker.on("error", fail);
    worker.on("message", ok);
  });
}

test("four independent connections race admission and claim; restart reuses receipt", async (t) => {
  const file = scratch(t);
  const f = setup(t, file);
  const q = f.issue();
  const jobs = await Promise.all(
    Array.from({ length: 4 }, () => race(file, "submit", q)),
  );
  a.equal(new Set(jobs.map((x) => x.key)).size, 1);
  const winners = (
    await Promise.all(Array.from({ length: 4 }, () => race(file, "claim")))
  ).filter(Boolean);
  a.equal(winners.length, 1);
  f.api.finish("node", winners[0], "proposal");
  const after = setup(t, file);
  a.equal(after.api.submit("alice", q).state, "completed");
  a.equal(after.rows("job").length, 1);
  a.equal(after.rows("audit").length, 3);
  a.doesNotMatch(
    JSON.stringify(after.rows("audit")),
    /alice|input|proposal|token/,
  );
});

test("same event changed bytes conflicts; account and purpose cannot be forged", (t) => {
  const { api, issue, change } = setup(t);
  const q = issue(),
    j = api.submit("alice", q);
  a.throws(() => api.submit("bob", q));
  a.throws(() => api.cancel("bob", j.key));
  a.throws(() => api.submit("alice", { ...q, role: "admin" }));
  a.throws(() => api.submit("alice", { ...q, version: 2 }));
  change(q, { digest: digest("new") });
  a.throws(() => api.submit("alice", q), /conflict/);
  const b = issue("turn", q.id, { subject: "bob", audience: "bob" });
  a.notEqual(api.submit("bob", b).key, j.key);
});

test("restart before claim and after lease expiry preserves fence, deadline and attempts", (t) => {
  const file = scratch(t);
  const f = fixture(file);
  const q = f.issue("window", "world.plan", { slot: "window" });
  const job = f.api.submit("alice", q);
  f.close();
  const b = fixture(file);
  const first = b.api.claim("node", "waterfront");
  b.close();
  const c = setup(t, file);
  c.time(144999);
  a.equal(c.api.claim("node", "waterfront"), null);
  c.time(145000);
  const next = c.api.claim("node", "waterfront");
  a.ok(next.fence > first.fence);
  a.equal(next.deadline, first.deadline);
  a.throws(() => c.api.finish("node", first, "proposal"));
  a.throws(() => c.api.finish("other", next, "proposal"));
  a.throws(() => c.api.finish("node", next, "unauthorized"));
  a.equal(c.api.retry("node", next).state, "exhausted");
  a.equal(c.api.submit("alice", q).key, job.key);
  a.equal(c.api.claim("node", "waterfront"), null);
});

test("duplicate scheduled slot cannot become a fresh plan on revision change", (t) => {
  const f = setup(t);
  const q = f.issue("hour", "world.plan", { slot: "hour" });
  f.api.submit("alice", q);
  f.change(q, { revision: 2 });
  a.throws(() => f.api.submit("alice", q), /stale/);
  a.equal(f.rows("job").length, 1);
});

test("bounded backoff, fixed leases, deadline and queue pressure", (t) => {
  const f = setup(t);
  const q = f.issue("1");
  const j = f.api.submit("alice", q);
  const first = f.api.claim("node", "waterfront");
  a.throws(() => f.api.renew("node", first), /fixed/);
  f.api.retry("node", first);
  a.equal(f.api.claim("node", "waterfront"), null);
  f.time(100500);
  const second = f.api.claim("node", "waterfront");
  for (const n of ["2", "3"]) f.api.submit("alice", f.issue(n));
  a.deepEqual(f.api.submit("alice", f.issue("4")), {
    state: "busy",
    fallback: "scripted",
  });
  f.time(126001);
  a.throws(() => f.api.finish("node", second, "proposal"));
  const replacement = f.api.submit("alice", f.issue("5"));
  a.equal(f.api.claim("node", "waterfront"), null);
  a.equal(f.get(j.key).state, "expired");
  f.time(145500);
  a.equal(f.api.claim("node", "waterfront").key, replacement.key);
});

test("shared physical capacity, fair owner selection and expired evidence", (t) => {
  const f = setup(t);
  const send = (id, who) =>
    f.api.submit(
      who,
      f.issue(id, "moonpet.assist", {
        subject: who,
        audience: who,
        target: who + "-pet",
        petOwner: who,
        petId: who + "-pet",
      }),
    );
  send("one", "alice");
  const ticket = f.api.claim("node", "interactive");
  f.api.submit("alice", f.issue("hb", "hbw.tactics"));
  a.equal(f.api.claim("node", "tactical"), null);
  send("two", "alice");
  const b = send("three", "bob");
  f.api.finish("node", ticket, "proposal");
  a.equal(f.api.claim("node", "interactive").key, b.key);
  f.put("capacity:cpu", { available: false });
  a.throws(() => send("four", "bob"), /capacity/);
});

test("no route widening, paid fallback, legacy guest, or hidden tool grants", (t) => {
  const f = setup(t);
  for (const patch of [
    { provider: "gemini" },
    { provider: "workers-ai" },
    { externalFallback: true },
    { localOnly: false },
    { tools: ["shell"] },
    { spend: 1 },
    { validUntil: 100000 },
    { visibility: "private" },
    { target: "captain" },
    { target: "unknown" },
    { policy: 2 },
    { owner: "doctor" },
    { approved: false },
  ]) {
    a.throws(() =>
      f.api.submit("alice", f.issue("x", "waterfront.dialogue", patch)),
    );
  }
  a.equal(f.rows("job").length, 0);
  a.equal(roster("police-robot"), null);
  const record = {
    id: "police-robot",
    guest: false,
    retired: false,
    approved: true,
    revision: 1,
  };
  const q = f.issue("town", "waterfront.dialogue", {
    target: record.id,
    namespace: "town",
    record,
    rosterRevision: 1,
  });
  f.api.submit("alice", q);
  const ticket = f.api.claim("node", "waterfront");
  f.change(q, { record: { ...record, guest: true } });
  a.throws(() => f.api.context("node", ticket), /ineligible/);
});

test("speaker, memory generation and consent checked again before delivery", (t) => {
  const f = setup(t);
  const q = f.issue("turn", "waterfront.dialogue", {
    memory: true,
    memorySubject: "alice",
    memoryNPC: "all-city-bulls",
    memorySpeaker: "pet",
    memoryNamespace: "leader",
    memoryGeneration: "g1",
    rememberUntil: 150000,
  });
  a.throws(() => f.api.submit("alice", q));
  f.change(q, { memorySpeaker: "player" });
  f.api.submit("alice", q);
  const ticket = f.api.claim("node", "waterfront");
  f.change(q, { generation: "g2" });
  a.throws(() => f.api.context("node", ticket));
  a.throws(() => f.api.finish("node", ticket, "proposal"));
  a.equal(f.get(ticket.key).result, undefined);
});

test("canonical SPARKY session prefix and separate published-only SAM retrieval", (t) => {
  const f = setup(t);
  const q = f.issue("web", "sparky.web", {
    workspace: "sparky",
    session: "a".repeat(64),
  });
  f.api.submit("alice", q);
  const turn = f.api.claim("node", "interactive");
  a.equal(turn.session, "sparky-web:" + "a".repeat(64));
  f.api.finish("node", turn, "proposal");
  const read = f.issue("cite", "sam.published", {
    publisher: "moonboys",
    publication: "published",
    provider: "deterministic",
    feedRevision: "r",
    currentFeed: "r",
    freshUntil: 101000,
    source: "https://cryptomoonboys.com/wiki/example.html",
  });
  f.api.submit("alice", read);
  const citation = f.api.claim("node", "interactive");
  a.equal(citation.citation.revision, "r");
  f.change(read, { currentFeed: "r2" });
  a.throws(() => f.api.finish("node", citation, "proposal"));
  f.change(read, { currentFeed: "r", publication: "draft" });
  a.throws(() => f.api.submit("alice", read));
});

test("cancel and nested STOP invalidate prior leases and reject stale resume", (t) => {
  const f = setup(t);
  const j = f.api.submit("alice", f.issue());
  const claim = f.api.claim("node", "waterfront");
  a.equal(f.api.cancel("alice", j.key).state, "cancelled");
  a.throws(() => f.api.finish("node", claim, "proposal"));
  f.time(145000);
  const q = f.issue("retry");
  f.api.submit("alice", q);
  const ticket = f.api.claim("node", "waterfront");
  const stop = (...args) => f.api.control("gk", ...args);
  a.throws(() => f.api.control("alice", "all", 1, true, "bad"));
  stop(q.id, 1, true, "one");
  stop(q.id, 1, true, "one");
  stop("all", 1, true, "two");
  stop("all", 2, false, "three");
  a.throws(() => stop(q.id, 1, false, "old"));
  a.throws(() => f.api.submit("alice", q), /stopped/);
  stop(q.id, 2, false, "four");
  a.throws(() => f.api.submit("alice", q), /stale/);
  a.throws(() => f.api.finish("node", ticket, "proposal"));
});

function prepare(f) {
  const job = f.api.submit("alice", f.issue("report", "support.repair"));
  const ticket = f.api.claim("node", "background");
  f.api.prepare("node", ticket, "proposal");
  a.throws(() => f.api.begin("doctor", job.key), /no-grant/);
  f.put("approval", f.get(job.key).intent);
  return job;
}
test("STOP before gate denies handoff; prepared intent excludes replacement", (t) => {
  const f = setup(t),
    job = prepare(f);
  a.equal(
    f.api.submit("alice", f.issue("again", "support.repair", { revision: 2 }))
      .state,
    "hold",
  );
  f.api.control("gk", "support.repair", 1, true, "halt");
  a.throws(() => f.api.begin("doctor", job.key));
});
test("lost reply, process death, partition and STOP never cause a second dispatch", (t) => {
  const file = scratch(t),
    f = fixture(file),
    job = prepare(f);
  const sent = f.api.begin("doctor", job.key);
  f.close();
  const b = setup(t, file);
  b.time(150000);
  a.equal(b.api.claim("node", "background"), null);
  a.equal(b.get(job.key).state, "reconciling");
  b.api.control("gk", "all", 1, true, "stop");
  a.throws(() => b.api.begin("doctor", job.key));
  b.put("receipt:wrong", {
    key: sent.key,
    intent: "other",
    outcome: "confirmed",
  });
  a.equal(b.api.reconcile("witness", job.key, "wrong").state, "reconciling");
  b.put("receipt:ok", { ...sent, outcome: "confirmed" });
  a.equal(b.api.reconcile("witness", job.key, "ok").state, "confirmed");
  a.throws(() => b.api.reconcile("witness", job.key, "ok"));
});
