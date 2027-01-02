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
