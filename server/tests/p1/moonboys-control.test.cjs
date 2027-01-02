"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readMoonboysControl,requireCurrentPlan} = require("../../utils/sparky/dispatch/moonboys-control");
const credential = "a".repeat(64);
const plan = "b".repeat(64);
const claim = {planDigest:plan,masterRevision:1,goExpires:800000,leaseUntil:130000};
const ok = {plan,revision:1,expires:800000};

test("a fresh owner decision is required on every check",async()=>{
  let state = ok;
  const request = async(url,options)=>{
    assert.equal(url,"https://api.cryptomoonboys.com/internal/moonboys-build-control");
    assert.equal(options.redirect,"error");
    assert.equal(options.cache,"no-store");
    assert.equal(options.headers["X-Moonboys-Control-Token"],credential);
    return Response.json(state);
  };
  const check = (now=100000)=>requireCurrentPlan(credential,claim,request,()=>now);
  assert.equal(await check(),true);
  await assert.rejects(check(130000));
  for (state of [{...ok,revision:2},{...ok,expires:900000},{...ok,plan:credential},
    {revision:2,plan:null,expires:0}]) await assert.rejects(check());
});

test("unavailable, untrusted and malformed control responses fail closed",async()=>{
  await assert.rejects(readMoonboysControl("invalid"));
  for (const response of [new Response("",{status:503}),Response.json({...ok,extra:true}),
    Response.json({...ok,revision:0}),Response.json({...ok,plan:null}),Response.json(null),
    new Response("x".repeat(513),{headers:{"Content-Type":"application/json"}})]) {
    await assert.rejects(readMoonboysControl(credential,async()=>response));
  }
  await assert.rejects(readMoonboysControl(credential,async()=>{throw Error("unavailable");}));
});

test("coordinator refreshes the owner decision and blocks leases on remote STOP",async t=>{
  const {fixture} = require("./owner.cjs");
  const {digest} = require("../../utils/sparky/dispatch/policy");
  const {createMoonboysCoordinator} = require("../../utils/sparky/dispatch/moonboys-control");
  const {plan:entries} = require("./hbw-fixture.json");
  const f=fixture();
  t.after(f.close);
  const expires=110000;
  const hash=digest("brain-217",expires,entries);
  const fields={target:entries[0][0],brief:entries[0][1],tenant:"brain-217",
    builder:"GK-BUILDER-01",digest:hash,plan:entries.map(([game,brief])=>({game,brief})),
    deadline:expires,goExpires:expires,validUntil:105000,controls:[0,1,0]};
  const q=f.issue("first","moonboys.build",fields);
  let state={plan:hash,revision:1,expires};
  let count=0;
  let duringSigning=false;
  let now=100000;
  let signingDelay=0;
  const api=createMoonboysCoordinator({dispatch:f.api,token:credential,authorize:async decision=>{
    now+=signingDelay;
    if (duringSigning && !decision.stopped) state={plan:null,revision:2,expires:0};
    return "gk";
  },
    clock:()=>now,request:async()=>{count++;return Response.json(state);}});
  await api.submit("alice",q);
  const ticket=await api.claim("node");
  assert.equal(ticket.leaseUntil,105000);
  assert.equal((await api.context("node",ticket)).planDigest,hash);
  assert.equal((await api.renew("node",ticket)).leaseUntil,105000);
  assert.equal(count,8);
  signingDelay=5000;
  await assert.rejects(api.finish("node",ticket,"proposal"));
  assert.equal(f.get(ticket.key).state,"leased");
  signingDelay=0;
  now=100000;
  duringSigning=true;
  await assert.rejects(api.finish("node",ticket,"proposal"));
  assert.equal(f.get(ticket.key).state,"blocked");
  await assert.rejects(api.context("node",ticket));
  await assert.rejects(api.claim("node"));
  await assert.rejects(api.submit("alice",q));
  duringSigning=false;
  state={plan:hash,revision:1,expires};
  await assert.rejects(api.claim("node"));
  assert.equal(count,17);
});

test("STOP during the first GO records the newer revision without admitting the old plan",async t=>{
  const {fixture} = require("./owner.cjs");
  const {createMoonboysCoordinator} = require("../../utils/sparky/dispatch/moonboys-control");
  const f=fixture();
  t.after(f.close);
  let state=ok;
  const api=createMoonboysCoordinator({dispatch:f.api,token:credential,clock:()=>100000,
    request:async()=>Response.json(state),authorize:async decision=>{
      if (!decision.stopped) state={plan:null,revision:2,expires:0};
      return "gk";
    }});
  await assert.rejects(api.claim("node"));
  assert.deepEqual(f.read("control:moonboys.build"),{rev:2,stopped:true,id:"stop:2"});
  await assert.rejects(api.claim("node"));
  assert.throws(()=>f.api.control("gk","moonboys.build",1,false,"go:"+plan));
  assert.throws(()=>f.api.control("gk","moonboys.build",4,false,"go:"+credential));
  assert.throws(()=>f.api.control("gk","brain.evidence",2,true,"stop:other"));
  assert.equal(f.api.control("gk","moonboys.build",3,false,"go:"+credential).rev,3);
});
