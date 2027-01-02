"use strict";
const test = require("node:test");
const a = require("node:assert/strict");
const { generateKeyPairSync, sign } = require("node:crypto");
const { fixture } = require("./owner.cjs");
const { serviceVerifier } = require("../../utils/sparky/dispatch/authority");
const { registry } = require("../../utils/sparky/dispatch");

test("report, owner dispatch and monitor resolve to one authorized Doctor case", (t) => {
  const f = fixture();
  t.after(f.close);
  const keys = ["player-report", "owner", "hourly"].map(
    (channel) => f.api.submit("alice", f.issue(channel, "support.repair")).key,
  );
  a.equal(new Set(keys).size, 1);
  a.equal(f.rows("job").length, 1);
  a.throws(
    () =>
      f.api.submit(
        "bob",
        f.issue("private", "support.repair", { subject: "bob" }),
      ),
    /stale/,
  );
  a.throws(() =>
    f.api.submit(
      "alice",
      f.issue("invented", "support.repair", { incident: "wrong" }),
    ),
  );
});

test("short-lived service identity binds issuer, node, audience, role and generation", (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pin = { active: true, key: publicKey, generation: "one" };
  const verify = serviceVerifier({
    audience: "domain",
    lookup: (issuer) => issuer === "owner" && pin,
  });
  const f = fixture(":memory:", verify);
  t.after(f.close);
  const proof = {
    issuer: "owner",
    subject: "node",
    generation: "one",
    issued: 100000,
    expires: 110000,
  };
  function signed(audience, role) {
    const fields = [
      "p1-service-v1",
      audience,
      "owner",
      "node",
      role,
      "one",
      100000,
      110000,
    ];
    return {
      ...proof,
      signature: sign(
        null,
        Buffer.from(JSON.stringify(fields)),
        privateKey,
      ).toString("base64url"),
    };
  }
  const q = f.issue();
  f.api.submit("alice", q);
  const claim = (p) => f.api.claim(p, "waterfront");
  a.throws(() => claim(signed("other", "worker")));
  a.throws(() => claim(signed("domain", "control")));
  const p = signed("domain", "worker");
  a.throws(() => claim({ ...p, subject: "other" }));
  const ticket = claim(p);
  a.ok(ticket);
  pin.active = false;
  a.throws(() => f.api.context(p, ticket));
  pin.active = true;
  f.time(110000);
  a.throws(() => f.api.finish(p, ticket, "proposal"));
});

test("one SPARKY persona, no default activation, no implicit project or pet access", (t) => {
  const f = fixture();
  t.after(f.close);
  a.equal(Object.keys(registry).length, 12);
  for (const r of Object.values(registry)) {
    a.equal(r.enabledByDefault, false);
    a.equal(r.tools.length, 0);
    a.equal(r.spend, 0);
    a.ok(Object.isFrozen(r));
  }
  a.equal(registry["sparky.web"].persona, registry["sparky.creator"].persona);
  for (const [id, fields] of [
    ["sparky.creator", { workspace: "private" }],
    ["sparky.web", { workspace: "private", session: "a".repeat(64) }],
    ["moonpet.assist", { target: "pet", petId: "pet", petOwner: "bob" }],
    ["moonpet.assist", { target: "pet", petId: "other", petOwner: "alice" }],
    ["sam.published", { publication: "draft" }],
  ])
    a.throws(() => f.api.submit("alice", f.issue("test", id, fields)));
});

test("resource-only STOP, renewal, no cancellation spill and no late STOP replay", (t) => {
  const f = fixture();
  t.after(f.close);
  const q = f.issue("x", "carp.observe", { target: "dock" });
  const r = f.issue("y", "carp.observe", { target: "pier" });
  const j = f.api.submit("alice", q);
  const ticket = f.api.claim("node", "interactive");
  a.equal(f.api.renew("node", ticket), ticket.deadline);
  f.time(104000);
  const other = f.api.submit("alice", r);
  const resource = "resource:" + f.get(j.key).resource;
  f.api.control("gk", resource, 1, true, "hold-dock");
  a.equal(f.get(j.key).state, "blocked");
  a.equal(f.get(other.key).state, "queued");
  a.throws(() => f.api.context("node", ticket));
  f.api.control("gk", resource, 2, false, "resume-dock");
  a.throws(() => f.api.control("gk", resource, 3, true, "hold-dock"));
  a.throws(() => f.api.submit("alice", q), /stale/);
  f.time(110000);
  a.equal(f.api.claim("node", "interactive").key, other.key);
});

test("partitioned capacity, late lease renewal and old recipient fail closed", (t) => {
  const f = fixture();
  t.after(f.close);
  const q = f.issue("1", "support.repair");
  f.api.submit("alice", q);
  const ticket = f.api.claim("node", "background");
  f.put("capacity:cpu", { available: false });
  a.throws(() => f.api.context("node", ticket));
  f.time(130000);
  a.throws(() => f.api.renew("node", ticket));
  a.throws(() => f.api.claim("node", "background"));
  f.put("capacity:cpu", {
    available: true,
    expires: 140000,
    parallel: 1,
    estimate: 100,
    maxWaiting: 2,
  });
  const second = f.api.claim("node", "background");
  a.ok(second.fence > ticket.fence);
  f.change(q, { service: "other" });
  a.throws(() => f.api.prepare("node", second, "proposal"));
});

test("no unscoped receipt or retry after confirmed no-effect", (t) => {
  const f = fixture();
  t.after(f.close);
  const q = f.issue("x", "support.repair");
  const j = f.api.submit("alice", q);
  const ticket = f.api.claim("node", "background");
  f.api.prepare("node", ticket, "proposal");
  f.put("approval", f.get(j.key).intent);
  const sent = f.api.begin("doctor", j.key);
  a.equal(f.api.cancel("alice", j.key).state, "reconciling");
  a.throws(() => f.api.retry("node", ticket));
  f.put("receipt:absent", { ...sent, outcome: "no-effect" });
  a.throws(() => f.api.reconcile("alice", j.key, "absent"));
  a.equal(f.api.reconcile("witness", j.key, "absent").state, "blocked");
  a.equal(f.api.submit("alice", q).state, "blocked");
  a.equal(f.api.claim("node", "background"), null);
});
