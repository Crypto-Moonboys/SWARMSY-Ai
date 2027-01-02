"use strict";

// Read the current owner decision on demand. No cache, redirects or fallback.
const endpoint = "https://api.cryptomoonboys.com/internal/moonboys-build-control";
const hex = /^[a-f0-9]{64}$/;
async function readMoonboysControl(token, request = fetch) {
  if (typeof token !== "string" || !hex.test(token)) throw Error("Invalid control credential");
  const response = await request(endpoint, {
    method: "GET", redirect: "error", cache: "no-store",
    headers: {"X-Moonboys-Control-Token":token, Accept:"application/json"},
    signal: AbortSignal.timeout(4000),
  });
  if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw Error("Moonboys control unavailable");
  }
  const raw = await response.text();
  if (raw.length > 512) throw Error("Invalid control response");
  const state = JSON.parse(raw);
  if (!state || Object.keys(state).sort().join(",") !== "expires,plan,revision" ||
      !Number.isSafeInteger(state.revision) || state.revision < 0 ||
      !Number.isSafeInteger(state.expires) ||
      (state.plan === null ? state.expires !== 0 :
        typeof state.plan !== "string" || !hex.test(state.plan) || state.revision < 1 || state.expires <= 0)) {
    throw Error("Invalid control response");
  }
  return state;
}

async function requireCurrentPlan(token, claim, request = fetch, clock = Date.now) {
  const state = await readMoonboysControl(token, request);
  const now = clock();
  if (!Number.isSafeInteger(now) || state.plan === null || state.plan !== claim.planDigest ||
      state.revision !== claim.masterRevision || state.expires !== claim.goExpires ||
      state.expires <= now || !Number.isSafeInteger(claim.leaseUntil) || claim.leaseUntil <= now) {
    throw Error("Moonboys plan closed");
  }
  return true;
}

// This is the engineering entry point. The trusted owner supplies the signed
// control proof and the local transaction. Raw dispatch stays inside the host.
function createMoonboysCoordinator({dispatch,token,authorize,request=fetch,clock=Date.now}) {
  const scope = "moonboys.build";
  async function refresh() {
    const started = clock();
    const state = await readMoonboysControl(token,request);
    const now = clock();
    if (!Number.isSafeInteger(now)) throw Error("Invalid clock");
    if (state.revision === 0) throw Error("Moonboys plan closed");
    const stopped = state.plan === null || state.expires <= now;
    const id = stopped ? "stop:" + state.revision : "go:" + state.plan;
    const decision = {scope,revision:state.revision,stopped,id};
    const proof = await authorize(Object.freeze(decision));
    if (stopped) {
      dispatch.control(proof,scope,state.revision,true,id);
      throw Error("Moonboys plan closed");
    }
    const latest = await readMoonboysControl(token,request);
    const checked = clock();
    if (latest.plan === null && latest.revision === state.revision + 1) {
      const stop = Object.freeze({scope,revision:latest.revision,stopped:true,id:"stop:"+latest.revision});
      const stopProof = await authorize(stop);
      dispatch.control(stopProof,scope,stop.revision,true,stop.id);
    }
    if (!Number.isSafeInteger(started) || !Number.isSafeInteger(checked) ||
        started > now || now > checked || checked - started >= 5000 ||
        latest.plan !== state.plan || latest.revision !== state.revision ||
        latest.expires !== state.expires || state.expires <= checked) {
      throw Error("Moonboys plan closed");
    }
    dispatch.control(proof,scope,state.revision,false,id);
    return state;
  }
  async function withTicket(ticket,operation) {
    const state = await refresh();
    if (!Number.isSafeInteger(ticket.leaseUntil) || state.plan !== ticket.planDigest || state.revision !== ticket.masterRevision ||
        state.expires !== ticket.goExpires || ticket.leaseUntil <= clock()) {
      throw Error("Moonboys plan closed");
    }
    return operation();
  }
  return Object.freeze({
    async submit(proof,raw) {
      if (raw?.id !== scope) throw Error("Unexpected scope");
      await refresh();
      return dispatch.submit(proof,raw);
    },
    async claim(proof) {
      await refresh();
      return dispatch.claim(proof,"engineering");
    },
    context: (proof,ticket) => withTicket(ticket,()=>dispatch.context(proof,ticket)),
    renew: (proof,ticket) => withTicket(ticket,()=>{
      const leaseUntil = dispatch.renew(proof,ticket);
      return {...ticket,leaseUntil};
    }),
    finish: (proof,ticket,result) => withTicket(ticket,()=>dispatch.finish(proof,ticket,result)),
    retry: (proof,ticket) => withTicket(ticket,()=>dispatch.retry(proof,ticket)),
  });
}

module.exports = {readMoonboysControl,requireCurrentPlan,createMoonboysCoordinator};
