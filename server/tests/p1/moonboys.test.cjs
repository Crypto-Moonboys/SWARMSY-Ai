"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {fixture} = require("./owner.cjs");
const {digest} = require("../../utils/sparky/dispatch/policy");
const scope = "moonboys.build";
const games = ["meme-swarm-3008", "chain-maze", "forkfield", "bullrun-brick-smash", "snake",
  "block-topia-dropzone", "blocktopia", "kaiju", "dead-run", "nbg-london", "block-topia-rpg"];

function setup(t, i = 0) {
  const f = fixture();
  t.after(f.close);
  const briefs = games.map(game => ({game, brief:digest("fixture-brief", game)}));
  const plan = digest("brain-217", 800000, briefs.map(item=>[item.game,item.brief]));
  const fields = {tenant:"brain-217", target:games[i], builder:"GK-BUILDER-"+String(i+1).padStart(2,"0"),
    digest:plan, plan:briefs, brief:briefs[i].brief, goExpires:800000, controls:[0,1,0]};
  const q = f.issue("build-"+i, scope, fields);
  return {f, q, fields, plan, briefs, command:"go:"+plan};
}

test("default closed, wrong scope and ordinary caller cannot issue GO", t => {
  const {f,q,command} = setup(t);
  assert.throws(()=>f.api.submit("alice",q));
  assert.throws(()=>f.api.control("alice",scope,1,false,command));
  f.api.control("gk","brain.evidence",1,false,command);
  assert.throws(()=>f.api.submit("alice",q));
});

test("one GO schedules all eleven roles sequentially and STOP blocks the remainder", t => {
  const {f,plan,briefs,command} = setup(t);
  f.api.control("gk",scope,1,false,command);
  f.put("capacity:cpu",{available:true,parallel:1,estimate:100,maxWaiting:10,expires:900000});
  const requests = games.map((target,i)=>f.issue("build-"+i,scope,{tenant:"brain-217",target,
    builder:"GK-BUILDER-"+String(i+1).padStart(2,"0"),digest:plan,plan:briefs,brief:briefs[i].brief,goExpires:800000,controls:[0,1,0]}));
  for (const q of requests) assert.equal(f.api.submit("alice",q).state,"queued");
  assert.equal(f.api.submit("alice",requests[0]).state,"queued");
  const seen = new Set();
  for (let i=0;i<games.length;i++) {
    const ticket = f.api.claim("node","engineering");
    assert.equal(ticket.planDigest,plan);
    assert.equal(ticket.masterRevision,1);
    assert.equal(ticket.leaseUntil,130000);
    assert.equal(ticket.goExpires,800000);
    assert.equal(ticket.briefDigest,briefs.find(item=>item.game===ticket.game).brief);
    assert.equal(f.api.claim("node","engineering"),null);
    seen.add(ticket.game);
    if (i===games.length-1) {
      f.api.control("gk",scope,2,true,"stop-217");
      assert.throws(()=>f.api.context("node",ticket));
      assert.throws(()=>f.api.finish("node",ticket,"proposal"));
    } else {
      f.api.finish("node",ticket,"proposal");
    }
  }
  assert.equal(seen.size,11);
  assert.equal(f.api.claim("node","engineering"),null);
  for (const q of requests) assert.throws(()=>f.api.submit("alice",q));
  assert.throws(()=>f.api.control("gk",scope,1,false,command));
});

test("STOP cancels the queue and expiry ends the standing approval",t=>{
  const {f,q,fields,command}=setup(t);
  f.api.control("gk",scope,1,false,command);
  f.api.submit("alice",q);
  f.api.submit("alice",f.issue("next",scope,fields));
  const ticket=f.api.claim("node","engineering");
  f.api.control("gk",scope,2,true,"stop-217");
  assert.equal(f.rows("job").filter(j=>j.state==="blocked").length,2);
  assert.throws(()=>f.api.context("node",ticket));
  const other=setup(t);
  other.f.api.control("gk",scope,1,false,other.command);
  other.f.time(800000);
  assert.throws(()=>other.f.api.submit("alice",other.q));
});

test("substituted plans, incorrect role mapping, stale grants and fallback fail closed", t => {
  const {f,q,fields,command} = setup(t);
  f.api.control("gk",scope,1,false,command);
  for (const change of [{brief:digest("altered")},{plan:fields.plan.slice(1)},{digest:digest("changed")},{builder:"GK-BUILDER-02"},{target:"snake"},
    {goExpires:100000},{controls:[0,0,0]},{externalFallback:true},{spend:1}]) {
    f.change(q,{...fields,externalFallback:false,spend:0,...change});
    assert.throws(()=>f.api.submit("alice",q));
  }
});

test("signed control binds GO to one plan and revision, and STOP cannot become GO", t => {
  const {generateKeyPairSync, sign} = require("node:crypto");
  const {serviceVerifier} = require("../../utils/sparky/dispatch/authority");
  const {publicKey, privateKey} = generateKeyPairSync("ed25519");
  const verify = serviceVerifier({
    audience: "domain",
    lookup: () => ({active:true, key:publicKey, generation:"one"}),
  });
  const f = fixture(":memory:", verify);
  t.after(f.close);
  const command = "go:" + digest("fixture-plan");
  function proof(revision, stopped, id) {
    const fields = ["p1-service-v1","domain","owner","gk","control","one",100000,110000,
      "p1-build-control-v1",scope,revision,stopped,id];
    return {issuer:"owner",subject:"gk",generation:"one",issued:100000,expires:110000,
      signature:sign(null,Buffer.from(JSON.stringify(fields)),privateKey).toString("base64url")};
  }
  const go = proof(1,false,command);
  assert.throws(()=>f.api.control(go,scope,1,false,"go:"+digest("other")));
  assert.throws(()=>f.api.control(go,"all",1,false,command));
  assert.equal(f.api.control(go,scope,1,false,command).rev,1);
  assert.throws(()=>f.api.control(go,scope,2,false,command));
  const stop = proof(2,true,"stop-217");
  assert.throws(()=>f.api.control(stop,scope,2,false,"stop-217"));
  assert.equal(f.api.control(stop,scope,2,true,"stop-217").stopped,true);
  assert.throws(()=>f.api.control(go,scope,1,false,command));
});

test("fresh decision requires the current claim and its approved assignment", t => {
  const {generateKeyPairSync, randomBytes, sign, verify} = require("node:crypto");
  const {publicKey, privateKey} = generateKeyPairSync("ed25519");
  const {plan:entries,assignment} = require("./hbw-fixture.json");
  const f = fixture();
  t.after(f.close);
  const plan = digest("brain-217",800000,entries);
  assert.equal(plan,"e35699c2a1a33bfd7417cbc54bc5df7860901becac51aebe595349f2f12c668e");
  const q = f.issue("build-0",scope,{tenant:"brain-217",target:entries[0][0],builder:"GK-BUILDER-01",
    digest:plan,plan:entries.map(([game,brief])=>({game,brief})),brief:entries[0][1],goExpires:800000,controls:[0,1,0]});
  const command = "go:"+plan;
  f.api.control("gk",scope,1,false,command);
  f.api.submit("alice",q);
  const ticket = f.api.claim("node","engineering");
  // This synthetic fixture uses sorted keys throughout the canonical payload.
  function canonical(value) {
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().map(k => JSON.stringify(k)+":"+canonical(value[k])).join(",") + "}";
    }
    return JSON.stringify(value);
  }
  const hash = value => require("node:crypto").createHash("sha256").update(canonical(value)).digest("hex");
  const assignmentHash = hash(assignment);
  assert.equal(assignmentHash,"2e8786a2cb59f90813c58aa1e3e5b73bf98002418521fd81d6f9f59c5f407362");
  assert.equal(hash(assignment.input),assignment.job_id);
  assert.equal(ticket.briefDigest,hash(assignment.input.brief));
  assert.equal(ticket.game,assignment.input.brief.game_id);
  assert.equal(ticket.builder,assignment.input.brief.role);
  assert.equal(ticket.model,assignment.model);
  assert.equal(ticket.leaseUntil,assignment.expires_at);
  assert.equal(ticket.fence,assignment.lease_generation);
  const challenge = randomBytes(32).toString("hex");
  // The fixture owns the assignment and clock. Neither comes from the caller.
  function decision(nonce) {
    assert.match(nonce,/^[a-f0-9]{64}$/);
    const claim = f.api.context("node",ticket);
    const now = 100000;
    const expires = Math.min(now+5000,claim.leaseUntil,claim.goExpires);
    const payload = ["p1-hbw-v1",nonce,now,expires,claim.planDigest,claim.masterRevision,
      claim.game,claim.builder,claim.briefDigest,assignmentHash,claim.leaseUntil,claim.goExpires,claim.fence];
    const bytes = Buffer.from(JSON.stringify(payload));
    return {payload,signature:sign(null,bytes,privateKey).toString("base64url")};
  }
  const response = decision(challenge);
  const valid = payload => verify(null,Buffer.from(JSON.stringify(payload)),publicKey,
    Buffer.from(response.signature,"base64url"));
  assert.ok(valid(response.payload));
  for (const i of [1,3,4,5,6,7,8,9,10,11,12]) {
    const changed = response.payload.slice();
    changed[i] = "different";
    assert.equal(valid(changed),false);
  }
  f.api.control("gk",scope,2,true,"stop-217");
  assert.throws(()=>decision(randomBytes(32).toString("hex")));
});
