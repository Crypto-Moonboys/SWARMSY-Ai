"use strict";
// Pure proposal builder, not an API endpoint, permission grant or dispatcher.
// The caller supplies the observed base SHA; Brain and Doctor independently validate.
function repairProposal({summary, baseSha}) {
  if (typeof summary !== "string" || !/^[\x20-\x7e]{1,300}$/.test(summary) || summary !== summary.trim())
    throw new Error("Invalid shadow summary");
  if (typeof baseSha !== "string" || !/^[a-f0-9]{40}$/.test(baseSha) || /^0+$/.test(baseSha))
    throw new Error("Invalid base SHA");
  return {version: 1, project: "doctor", kind: "repair", summary, base_sha: baseSha,
    paths: ["src/the_daddy/runtime/trace_summary.py"]};
}
module.exports = {repairProposal};
