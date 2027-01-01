"use strict";
// Pure proposal builder, not an API endpoint, permission grant or dispatcher.
// The caller supplies the observed base SHA; Brain and Doctor independently validate.
function repairProposal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).sort().join(",") !== "baseSha,summary")
    throw new Error("Unexpected proposal fields");
  const {summary, baseSha} = input;
  if (typeof summary !== "string" || !/^[\x20-\x7e]{1,300}$/.test(summary) || summary !== summary.trim())
    throw new Error("Invalid shadow summary");
  if (typeof baseSha !== "string" || !/^[a-f0-9]{40}$/.test(baseSha) || /^0+$/.test(baseSha))
    throw new Error("Invalid base SHA");
  return {version: 1, project: "doctor", kind: "repair", summary, base_sha: baseSha,
    paths: ["src/the_daddy/runtime/trace_summary.py"]};
}
module.exports = {repairProposal};


// Local CLI only. Bounded stdin; no route, timer, model or credentials.
if (require.main === module) {
  const fs = require("node:fs");
  const buf = Buffer.alloc(4097);
  let n = 0;
  while (n < buf.length) {
    const read = fs.readSync(0, buf, n, buf.length - n);
    if (!read) break;
    n += read;
  }
  if (n > 4096) throw new Error("Oversized proposal");
  const raw = buf.subarray(0, n).toString("utf8");
  // Canonical input is required by the trusted harness. Reject ambiguous
  // duplicate keys rather than accepting JSON.parse's last-key-wins behavior.
  const input = JSON.parse(raw);
  if (JSON.stringify(input) !== raw.trim()) throw new Error("Noncanonical input");
  process.stdout.write(JSON.stringify(repairProposal(input)) + "\n");
}
