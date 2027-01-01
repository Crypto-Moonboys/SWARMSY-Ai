const test = require("node:test");
const assert = require("node:assert/strict");
const {repairProposal} = require("./proposal.cjs");
test("creates inert fixed-scope proposal", () => {
  const p=repairProposal({summary:"Check trace",baseSha:"a".repeat(40)});
  assert.equal(p.project,"doctor");
  assert.equal(p.kind,"repair");
  assert.deepEqual(p.paths,["src/the_daddy/runtime/trace_summary.py"]);
  assert.equal(p.auto,undefined);
  assert.throws(()=>repairProposal({summary:"check",baseSha:"a".repeat(40),repo:"evil/repo",auto:true}));
});
test("rejects nonspecific revision and invalid summary", () => {
  for (const input of [{summary:"",baseSha:"a".repeat(40)},{summary:"check",baseSha:"main"},
    {summary:"check\nscript",baseSha:"a".repeat(40)},{summary:"check",baseSha:"0".repeat(40)}])
    assert.throws(()=>repairProposal(input));
});

test("local stdin CLI refuses ambiguity and extra fields", () => {
  const {spawnSync}=require("node:child_process");
  const path=require("node:path").join(__dirname,"proposal.cjs");
  const send=input=>spawnSync(process.execPath,[path],{input,encoding:"utf8"});
  assert.equal(send(JSON.stringify({summary:"Check trace",baseSha:"a".repeat(40)})).status,0);
  for (const input of [
    '{"summary":"x","summary":"y","baseSha":"'+"a".repeat(40)+'"}',
    JSON.stringify({summary:"x",baseSha:"a".repeat(40),auto:true}),"x".repeat(4097),
  ]) assert.notEqual(send(input).status,0);
});
