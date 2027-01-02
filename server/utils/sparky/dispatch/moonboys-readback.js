"use strict";
// Offline readback validation only. Does not authenticate a live director,
// sign GO, allocate work, contact models, or mount any production endpoint.
const { createHash } = require("node:crypto");
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const roles = Object.freeze([
  ["SWARMSY","director"],
  ["GK-BUILDER-01","meme-swarm-3008"],
  ["GK-BUILDER-02","chain-maze"],
  ["GK-BUILDER-03","forkfield"],
  ["GK-BUILDER-04","bullrun-brick-smash"],
  ["GK-BUILDER-05","snake"],
  ["GK-BUILDER-06","block-topia-dropzone"],
  ["GK-BUILDER-07","blocktopia"],
  ["GK-BUILDER-08","kaiju"],
  ["GK-BUILDER-09","dead-run"],
  ["GK-BUILDER-10","nbg-london"],
  ["GK-BUILDER-11","block-topia-rpg"],
].map(Object.freeze));
const pilot = "block-topia-dropzone";
function need(ok, code) { if (!ok) throw Error(code); }
function shape(x, keys) {
  return x && Object.getPrototypeOf(x) === Object.prototype &&
    Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
}
function line(x) {
  return typeof x === "string" && x.trim() === x && x.length >= 1 && x.length <= 2400;
}
function list(x, empty=false) {
  return Array.isArray(x) && x.length <= 20 && (empty || x.length > 0) &&
    Array.from(x).every(line);
}
function prepareBrief(brief) {
  need(shape(brief,["revision","pilot","packages"]) &&
    typeof brief.revision === "string" && /^[A-Z0-9-]{1,64}$/.test(brief.revision) &&
    brief.pilot === pilot && Array.isArray(brief.packages) &&
    brief.packages.length === roles.length, "brief-shape");
  const packages = roles.map(([role,id],i) => {
    const p = brief.packages[i];
    need(shape(p,["role","id","scope","tests"]) &&
      p.role === role && p.id === id && line(p.scope) && list(p.tests), "brief-package");
    return {role,id,scope:p.scope,tests:[...p.tests]};
  });
  const body = {revision:brief.revision,pilot,packages};
  return { ...body, digest:hash(body) };
}
function evaluateReadback(brief,reply) {
  const checked = prepareBrief(brief);
  need(shape(reply,["revision","digest","packages"]) &&
    reply.revision === checked.revision && reply.digest === checked.digest &&
    Array.isArray(reply.packages) && reply.packages.length === roles.length,
    "readback-brief-mismatch");
  const rows = checked.packages.map((p,i)=>{
    const r = reply.packages[i];
    need(shape(r,["role","id","briefHash","decision","breakdown","tests","blockers"]) &&
      r.role === p.role && r.id === p.id && r.briefHash === hash(p) &&
      ["OK","NO"].includes(r.decision) && list(r.breakdown) && list(r.tests) &&
      p.tests.every(test => r.tests.includes(test)) && list(r.blockers,true),
      "readback-package");
    need(r.decision === "OK" ? r.blockers.length === 0 : r.blockers.length > 0,
      "readback-decision");
    return {role:r.role,id:r.id,decision:r.decision,breakdown:[...r.breakdown],
      tests:[...r.tests],blockers:[...r.blockers]};
  });
  // A structured OK is not proof of identity, host readiness or owner approval.
  // No dispatch interface exists here; even an all-OK result is rehearsal only.
  return {mode:"rehearsal-only",revision:checked.revision,briefDigest:checked.digest,
    decision:rows.every(r=>r.decision==="OK")?"OK":"NO",packages:rows,
    pilot,liveAcknowledgementVerified:false,goEnabled:false,dispatchEnabled:false,
    ownerApprovalRequired:true,realIssuance:false,realTransactions:false};
}
module.exports = { roles, pilot, prepareBrief, evaluateReadback, packageHash:hash };
