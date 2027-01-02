"use strict";
const { digest, parse, resolve, requireThat, positive } = require("./policy");

// Existing native jobs are already leased. Do not submit them a second time.
// No network, credentials, additional lease or model selection from the prompt.
// A trusted adapter supplies the current native row, grant and control snapshots
// at both boundaries, and checks the same stamp at the final conditional write.
function waterfrontGuard(owner, workerProof) {
  function check(job, prior) {
    return owner.atomic((tx) => {
      const service = tx.auth(workerProof, "worker");
      requireThat(service && positive(tx.now));
      const row = tx.waterfront(job.id);
      requireThat(
        row &&
          row.id === job.id &&
          row.state === "leased" &&
          row.lease === job.lease &&
          row.kind === job.kind &&
          row.lease_until > tx.now &&
          row.expires_at > tx.now &&
          ["plan", "dialogue"].includes(row.kind),
        "lost-lease",
      );
      const request = parse(row.request);
      const { rule, g, key, stamp } = resolve(tx, request, row.subject);
      requireThat(
        row.admittedGeneration === g.generation &&
          row.admittedRevision === g.revision &&
          row.admittedGrant === request.grant,
        "stale",
      );
      const plan = job.kind === "plan";
      requireThat(
        rule.id === (plan ? "world.plan" : "waterfront.dialogue") &&
          g.target === row.npc &&
          g.namespace === "leader" &&
          g.service === service &&
          g.provider === "local" &&
          request.event === (plan ? String(row.slot) : row.id) &&
          g.digest === digest(job.messages) &&
          g.digest === digest(JSON.parse(row.messages)) &&
          g.memory === Boolean(row.memory_thread) &&
          (g.memory ? row.memory_thread === g.thread : true),
      );
      const capacity = tx.capacity(g.pool);
      requireThat(
        capacity?.available === true &&
          positive(capacity.parallel) &&
          positive(capacity.expires) &&
          positive(capacity.estimate) &&
          capacity.expires > tx.now &&
          (prior ||
            tx.now + capacity.estimate <
              Math.min(row.expires_at, row.lease_until, g.deadline)),
      );
      const guard = digest(key, stamp, row.id, row.lease, row.memory_thread);
      if (prior) requireThat(prior.guard === guard, "stale");
      return {
        guard,
        model: g.model,
        node: g.node,
        deadline: Math.min(
          row.lease_until,
          row.expires_at,
          g.deadline,
          g.expires,
          g.validUntil,
          capacity.expires,
        ),
      };
    });
  }
  return {
    before(job) {
      return check(job);
    },
    completion(job, prior, output) {
      requireThat(prior && typeof prior.guard === "string");
      const fresh = check(job, prior);
      const field = job.kind === "plan" ? "choice" : "reply";
      requireThat(
        output &&
          Object.keys(output).length === 1 &&
          Object.hasOwn(output, field) &&
          typeof output[field] === "string" &&
          output[field].trim() &&
          output[field].length <= (field === "choice" ? 80 : 400) &&
          !/[<>\x00-\x1f]|https?:|www\./iu.test(output[field]),
        "invalid-output",
      );
      return {
        guard: fresh.guard,
        body: {
          op: "complete",
          id: job.id,
          lease: job.lease,
          output: JSON.stringify({ [field]: output[field] }),
        },
      };
    },
  };
}
module.exports = { waterfrontGuard };
