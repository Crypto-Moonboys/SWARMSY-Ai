"use strict";
// Fixed, data-only website Wiki repair rehearsal proposal. Never an authority or a command.
function rehearsalProposal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).sort().join(",") !== "revision,slot" ||
      !Number.isSafeInteger(input.revision) || input.revision < 1 ||
      !Number.isSafeInteger(input.slot) || input.slot < 1)
    throw new Error("Invalid proposal");
  return {version: 1, project: "website", repo: "Crypto-Moonboys/Crypto-Moonboys.github.io",
    kind: "wiki-link-rehearsal", revision: input.revision, slot: input.slot};
}
module.exports = {rehearsalProposal};
if (require.main === module) {
  const fs = require("node:fs");
  const buf = Buffer.alloc(257);
  let n = 0;
  while (n < buf.length) {
    const count = fs.readSync(0, buf, n, buf.length - n);
    if (!count) break;
    n += count;
  }
  if (n > 256) throw new Error("Oversized input");
  const raw = buf.subarray(0, n).toString("utf8");
  const input = JSON.parse(raw);
  if (JSON.stringify(input) !== raw) throw new Error("Noncanonical input");
  process.stdout.write(JSON.stringify(rehearsalProposal(input)) + "\n");
}
