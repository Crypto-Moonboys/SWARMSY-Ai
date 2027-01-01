const test = require("node:test");
const assert = require("node:assert/strict");
const {repairProposal} = require("./proposal.cjs");
test("creates inert fixed-scope proposal", () => {
  const p=repairProposal({summary:"Check trace",baseSha:"a".repeat(40),repo:"evil/repo",auto:true});
  assert.equal(p.project,"doctor");
  assert.equal(p.kind,"repair");
  assert.deepEqual(p.paths,["src/the_daddy/runtime/trace_summary.py"]);
  assert.equal(p.auto,undefined);
});
test("rejects nonspecific revision and invalid summary", () => {
  for (const input of [{summary:"",baseSha:"a".repeat(40)},{summary:"check",baseSha:"main"},
    {summary:"check\nscript",baseSha:"a".repeat(40)},{summary:"check",baseSha:"0".repeat(40)}])
    assert.throws(()=>repairProposal(input));
});
