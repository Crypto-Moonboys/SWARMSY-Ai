"use strict";
// Test-only authority. No production URL, credentials, migrations or Prisma client.
const { DatabaseSync } = require("node:sqlite");
const { createDispatch, registry } = require("../../utils/sparky/dispatch");
const { digest } = require("../../utils/sparky/dispatch/policy");

function fixture(path = ":memory:", serviceAuth) {
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS fixture(k TEXT PRIMARY KEY,v TEXT NOT NULL)",
  );
  const put = (key, value) =>
    db
      .prepare("INSERT OR REPLACE INTO fixture VALUES(?,?)")
      .run(key, JSON.stringify(value));
  const read = (key, fallback) =>
    JSON.parse(
      db.prepare("SELECT v FROM fixture WHERE k=?").get(key)?.v ?? "null",
    ) ?? fallback;
  const rows = (prefix) =>
    db
      .prepare("SELECT v FROM fixture WHERE k LIKE ?")
      .all(prefix + ":%")
      .map((r) => JSON.parse(r.v));
  const get = (key) => read("job:" + key);
  const fence = (resource) => read("fence:" + resource, 0);
  const roles = {
    caller: ["alice", "bob"],
    worker: ["node", "other"],
    control: ["gk"],
    gate: ["doctor"],
    verifier: ["witness"],
  };
  const owner = {
    atomic(fn) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = fn({
          now: read("now", 100000),
          auth: (who, role, binding) =>
            serviceAuth && role !== "caller"
              ? serviceAuth(who, role, read("now", 100000), binding)
              : roles[role].includes(who) && who,
          control: (scope) =>
            read("control:" + scope, { stopped: false, rev: 0 }),
          controls: (who) => who === "gk",
          seen: (id) => read("seen:" + id, false),
          setControl(scope, c) {
            put("control:" + scope, c);
            put("seen:" + c.id, true);
          },
          grant: (id) => read("grant:" + id),
          pending: () =>
            rows("job").filter(
              (j) =>
                [
                  "queued",
                  "leased",
                  "prepared",
                  "applying",
                  "reconciling",
                ].includes(j.state) || j.holdUntil > read("now", 100000),
            ),
          get,
          fence,
          nextFence(resource) {
            const next = fence(resource) + 1;
            put("fence:" + resource, next);
            return next;
          },
          lastSubject: (lane) => read("last:" + lane),
          setLast: (lane, subject) => put("last:" + lane, subject),
          capacity: (pool) =>
            read("capacity:" + pool, {
              available: true,
              parallel: 1,
              estimate: 100,
              maxWaiting: 6,
              expires: 900000,
            }),
          save: (j) => put("job:" + j.key, j),
          audit: (entry) =>
            put("audit:" + read("count", 0), entry) &&
            put("count", read("count", 0) + 1),
          validate: (j, ref, schema) =>
            ref === "proposal" && schema === registry[j.request.id].output,
          authorize: (who, j) =>
            who === "doctor" && read("approval") === j.intent,
          verifyReceipt: (who, j, ref) => {
            const r = read("receipt:" + ref);
            return who === "witness" &&
              r?.intent === j.intent &&
              r?.key === j.key
              ? r.outcome
              : "unknown";
          },
        });
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
  function issue(event = "turn", swarm = "waterfront.dialogue", fields = {}) {
    const rule = registry[swarm];
    const grant = swarm + ":" + event + ":" + (fields.subject ?? "alice");
    put("grant:" + grant, {
      swarm,
      event,
      input: "input",
      digest: digest(event),
      active: true,
      policy: 1,
      subject: "alice",
      tenant: "t",
      target: "all-city-bulls",
      speaker: "player",
      service: "node",
      owner: rule.owner,
      audience: "alice",
      visibility: rule.visibility,
      action: rule.skill,
      model: "fixture",
      node: "local-node",
      pool: "cpu",
      generation: "g1",
      revision: 1,
      controls: [0, 0, 0],
      deadline: 800000,
      expires: 900000,
      approved: true,
      provider: "local",
      externalFallback: false,
      localOnly: true,
      tools: [],
      spend: 0,
      validUntil: 900000,
      verifiedAt: 100000,
      memory: false,
      namespace: "leader",
      ...(swarm === "support.repair"
        ? {
            incident: "case-1",
            target: "case-1",
            speaker: "service",
            audience: "doctor",
            digest: digest("case-1"),
          }
        : {}),
      ...fields,
    });
    return {
      version: 1,
      event,
      input: "input",
      grant,
      id: swarm,
      correlation: "trace",
    };
  }
  const change = (q, patch) =>
    put("grant:" + q.grant, { ...read("grant:" + q.grant), ...patch });
  return {
    api: createDispatch(owner),
    // Test-only transaction joining the Telegram watermark and dispatch control.
    telegramTransaction(fn) {
      return owner.atomic(tx => fn({
        lastMessage: read("telegram:watermark", 0),
        revision: tx.control("moonboys.build").rev,
        pendingPlan: read("telegram:pending"),
        now: tx.now,
        commit(control, proof) {
          const api = createDispatch({atomic: work => work(tx)});
          api.control(proof, control.scope, control.revision, control.stopped, control.id);
          put("telegram:watermark", control.messageId);
          put("telegram:pending", null);
        },
      }));
    },
    issue,
    put,
    get,
    rows,
    read,
    change,
    time: (n) => put("now", n),
    close: () => db.close(),
  };
}
module.exports = { fixture };
