"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {roles,pilot,prepareBrief,evaluateReadback,packageHash}=require("../../utils/sparky/dispatch/moonboys-readback");
const scopes=[
  "Coordinate GK's exact brief and collect receipts; no autonomous scope expansion.",
  "Wave, boss, cannon, mobile frame performance.",
  "Maze reachability, surge chains, bot respawns.",
  "Splitting hazards, collision, attack waves.",
  "Brick collisions, combos, bonus drops.",
  "Rapid turn reversal, streaks, existing draft 2769.",
  "Held input on blur, pause and reset; preview and line clears; existing draft 2771.",
  "Dungeon controls, daily reset, encounter.",
  "Preserve card and round on retry; existing draft 2770.",
  "Synthetic GPS, permission timeout and server settlement; existing draft 2773.",
  "Preserve fixed-seed ranked replay, tagging and obstacles.",
  "Preserve gate, reconnect and authoritative multiplayer state; land/NPC practice only."
];
const make=()=>({revision:"MB11-R2",pilot,packages:roles.map(([role,id],i)=>({
  role,id,scope:scopes[i],tests:i===0?["readback","GO remains closed"]:["desktop","mobile portrait","mobile landscape","practice rewards","sprite receipt"]
}))});
const reply=b=>({revision:b.revision,digest:prepareBrief(b).digest,
  packages:b.packages.map(p=>({role:p.role,id:p.id,briefHash:packageHash(p),decision:"OK",
    breakdown:["Review "+p.scope],tests:[...p.tests],blockers:[]}))});
test("all 12 readbacks, Dropzone pilot, no live acknowledgement or GO",()=>{
  const b=make(),r=evaluateReadback(b,reply(b));
  assert.equal(r.packages.length,12); assert.equal(r.decision,"OK");
  assert.equal(r.pilot,pilot);assert.equal(r.goEnabled,false);
  assert.equal(r.dispatchEnabled,false);assert.equal(r.liveAcknowledgementVerified,false);
  assert.equal(r.realIssuance,false);assert.equal(r.realTransactions,false);
});
test("NO requires concrete blockers; all-OK never authorizes dispatch",()=>{
  const b=make(),r=reply(b);r.packages[6].decision="NO";
  assert.throws(()=>evaluateReadback(b,r),/readback-decision/);
  r.packages[6].blockers=["Sprite access not established"];
  assert.equal(evaluateReadback(b,r).decision,"NO");
  r.packages[6].decision="OK";
  assert.throws(()=>evaluateReadback(b,r),/readback-decision/);
  r.packages[6].blockers=[];assert.equal(evaluateReadback(b,r).goEnabled,false);
});
test("scope changes, old digest, omitted role, role swap, extra GO fields fail",()=>{
  const b=make(),r=reply(b);
  const changed=make();changed.packages[6].scope+=" Changed.";
  assert.throws(()=>evaluateReadback(changed,r),/mismatch/);
  const old=make();old.revision="MB11-R1";
  assert.throws(()=>evaluateReadback(old,r),/mismatch/);
  const partial=reply(b);partial.packages.pop();
  assert.throws(()=>evaluateReadback(b,partial));
  const swap=reply(b);[swap.packages[1],swap.packages[6]]=[swap.packages[6],swap.packages[1]];
  assert.throws(()=>evaluateReadback(b,swap));
  assert.throws(()=>evaluateReadback(b,{...r,GO:true}));
  const wrong=reply(b);wrong.packages[6].briefHash="0".repeat(64);
  assert.throws(()=>evaluateReadback(b,wrong));
});
test("required tests cannot be removed; sparse and noncanonical inputs rejected",()=>{
  const b=make(),r=reply(b);r.packages[6].tests.pop();
  assert.throws(()=>evaluateReadback(b,r));
  const sparse=make(); delete sparse.packages[6];assert.throws(()=>prepareBrief(sparse));
  const wrongPilot={...b,pilot:"snake"};assert.throws(()=>prepareBrief(wrongPilot));
  const fake=reply(b); fake.packages[6].blockers=Array(1);assert.throws(()=>evaluateReadback(b,fake));
});
test("revised brief can be read back after NO but stays closed",()=>{
  const b=make(),r=reply(b);r.packages[6].decision="NO";r.packages[6].blockers=["Review incomplete"];
  assert.equal(evaluateReadback(b,r).decision,"NO");
  const next=make();next.revision="MB11-R3";next.packages[6].scope+=" Recheck displayed controls.";
  assert.throws(()=>evaluateReadback(next,r));
  assert.equal(evaluateReadback(next,reply(next)).goEnabled,false);
});
test("audited 12-package revision and Dropzone-first control rehearsal",t=>{
  const b=require("./moonboys-brief-r2.json"),prepared=prepareBrief(b);
  const r=evaluateReadback(b,reply(b));
  assert.equal(r.packages[6].id,pilot);
  assert.equal(r.goEnabled,false);
  const {fixture}=require("./owner.cjs");
  const {digest}=require("../../utils/sparky/dispatch/policy");
  const f=fixture();t.after(f.close);
  // This is synthetic transport/authority; not a production HBW assignment.
  const plan=prepared.packages.slice(1).map(p=>({game:p.id,brief:digest("readback-fixture",prepared.digest,packageHash(p))}));
  const id=digest("brain-217",800000,plan.map(p=>[p.game,p.brief]));
  const q=f.issue("dropzone-pilot","moonboys.build",{tenant:"brain-217",target:pilot,
    builder:"GK-BUILDER-06",digest:id,plan,brief:plan[5].brief,goExpires:800000,controls:[0,1,0]});
  assert.throws(()=>f.api.submit("alice",q)); // OK did not confer authority.
  assert.throws(()=>f.api.control("alice","moonboys.build",1,false,"go:"+id));
  f.api.control("gk","moonboys.build",1,false,"go:"+id); // disposable fixture ONLY
  assert.equal(f.api.submit("alice",q).state,"queued");
  const ticket=f.api.claim("node","engineering");
  assert.equal(ticket.game,pilot);assert.equal(ticket.builder,"GK-BUILDER-06");
  assert.equal(f.api.claim("node","engineering"),null);
  f.api.control("gk","moonboys.build",2,true,"stop-pilot");
  assert.throws(()=>f.api.finish("node",ticket,"proposal"));
  assert.equal(f.api.claim("node","engineering"),null);
});
