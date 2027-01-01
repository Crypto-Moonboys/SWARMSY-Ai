"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
const {healthProposal} = require("./proposal.cjs");
test("fixed public task and no authority", () => {
  assert.deepEqual(healthProposal({revision: 7, slot: 42}), {
    version:1, project:"website", repo:"Crypto-Moonboys/Crypto-Moonboys.github.io",
    kind:"public-health", revision:7, slot:42
  });
});
test("reject arbitrary scopes, URLs, commands and invalid revisions", () => {
  for (const value of [null, [], {}, {revision:1,slot:2,repo:"CARP-KINGS"},
    {revision:1,slot:2,url:"http://localhost"}, {revision:1,slot:2,command:"id"},
    {revision:0,slot:2}, {revision:1.5,slot:2}, {revision:true,slot:2},
    {revision:1,slot:9007199254740992}]) assert.throws(() => healthProposal(value));
});
test("CLI rejects duplicate and oversized input", () => {
  const run = input => spawnSync(process.execPath, [path.join(__dirname,"proposal.cjs")], {input,encoding:"utf8"});
  assert.equal(run('{"revision":1,"slot":2}').status,0);
  assert.notEqual(run('{"revision":1,"revision":2,"slot":2}').status,0);
  assert.notEqual(run(" ".repeat(257)).status,0);
});
