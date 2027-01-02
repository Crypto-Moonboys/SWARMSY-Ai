"use strict";
const { randomUUID } = require("node:crypto");
const { registry, lanes } = require("./registry");
const {
  digest,
  identifier,
  positive,
  requireThat,
  parse,
  resolve,
  projection,
} = require("./policy");

const uncertain = (job) =>
  job.state === "applying" || job.state === "reconciling";
const reserved = (job) => job.state === "prepared" || uncertain(job);
const view = (job) => ({
  key: job.key,
  state: job.state,
  attempt: job.attempt,
});
const active = (job) => job.state === "leased" || job.state === "queued";
// A cancelled/expired request can still occupy a physical model slot.
// The owner includes these reservations in pending() until lease expiry.
const occupying = (job, now) => job.state === "leased" || job.holdUntil > now;
const order = (a, b) =>
  a.priority - b.priority ||
  a.deadline - b.deadline ||
  a.created - b.created ||
  a.key.localeCompare(b.key);

function current(tx, job) {
  const ctx = resolve(tx, job.request, job.subject);
  requireThat(
    job.key === ctx.key && job.stamp === ctx.stamp && job.deadline > tx.now,
    "stale",
  );
  return ctx;
}

function transition(tx, job, state) {
  if (
    job.state === "leased" &&
    job.until > tx.now &&
    ["cancelled", "blocked", "expired"].includes(state)
  )
    job.holdUntil = job.until;
  job.state = state;
  if (state !== "leased") delete job.token;
  tx.save(job);
  tx.audit({
    id: job.key,
    state,
    attempt: job.attempt,
    fence: job.fence,
    at: tx.now,
    lane: job.lane,
    ageMs: tx.now - job.created,
    deadline: job.deadline,
    depth: tx.pending().filter((j) => j.lane === job.lane).length,
  });
  return view(job);
}

function recover(tx) {
  // The owner presents only non-terminal rows. Uncertain sends remain locked
  // even if their process disappears or all of their grants expire.
  for (const job of tx.pending()) {
    if (job.state === "applying" && job.until <= tx.now) {
      transition(tx, job, "reconciling");
    } else if (
      job.state === "prepared" &&
      (job.until <= tx.now || job.deadline <= tx.now)
    ) {
      transition(tx, job, "blocked");
    } else if (active(job)) {
      if (job.deadline <= tx.now) {
        transition(tx, job, "expired");
      } else {
        try {
          current(tx, job);
        } catch {
          transition(tx, job, "blocked");
          continue;
        }
        if (job.state === "leased" && job.until <= tx.now) {
          transition(
            tx,
            job,
            job.attempt < registry[job.request.id].attempts
              ? "queued"
              : "exhausted",
          );
        }
      }
    }
  }
}

function capacity(tx, pool) {
  const c = tx.capacity(pool);
  requireThat(
    c?.available === true &&
      positive(c.expires) &&
      c.expires > tx.now &&
      positive(c.parallel) &&
      positive(c.estimate) &&
      positive(c.maxWaiting),
    "capacity-unknown",
  );
  return c;
}

// A trusted domain host supplies a serializable, synchronous transaction.
// No thread, scheduler, model, network access, privileged executor or storage
// is created by this module. auth returns a principal, never a caller role.
function createDispatch(owner) {
  function act(proof, role, work, binding) {
    return owner.atomic((tx) => {
      requireThat(positive(tx.now), "clock");
      const who = tx.auth(proof, role, binding);
      requireThat(identifier(who), "unauthorized");
      return work(tx, who);
    });
  }
  function withLease(proof, ticket, op) {
    return act(proof, "worker", (tx, who) => {
      const job = tx.get(ticket.key);
      requireThat(
        job?.state === "leased" &&
          job.worker === who &&
          job.token === ticket.token &&
          job.fence === ticket.fence &&
          job.until > tx.now,
        "lost-lease",
      );
      const { g, rule } = current(tx, job);
      capacity(tx, job.pool);
      return op(tx, job, g, rule);
    });
  }
  return Object.freeze({
    submit(proof, raw) {
      const request = parse(raw);
      return act(proof, "caller", (tx, subject) => {
        recover(tx);
        const { key, resource, stamp, rule, g } = resolve(tx, request, subject);
        const old = tx.get(key);
        if (old) {
          requireThat(old.inputDigest === g.digest, "conflict");
          requireThat(old.stamp === stamp && old.subject === subject, "stale");
          return view(old);
        }
        const pending = tx.pending();
        if (pending.some((j) => j.resource === resource && reserved(j))) {
          return { state: "hold" };
        }
        const lane = rule.lane;
        const cap = capacity(tx, g.pool);
        const pool = pending.filter(
          (j) => j.pool === g.pool && (active(j) || occupying(j, tx.now)),
        );
        const peers = pending.filter((j) => j.lane === lane && active(j));
        const deadline = Math.min(tx.now + rule.ttl, g.deadline, g.expires);
        const full =
          lane === "waterfront"
            ? peers.filter((j) => j.request.id === rule.id).length >=
              (rule.id === "world.plan" ? 1 : 3)
            : peers.length >= lanes[lane].queue + lanes[lane].running;
        if (
          full ||
          pool.length >= cap.maxWaiting + cap.parallel ||
          tx.now + Math.ceil((pool.length + 1) / cap.parallel) * cap.estimate >=
            deadline
        ) {
          return { state: "busy", fallback: rule.fallback };
        }
        const job = {
          key,
          resource,
          request,
          subject,
          stamp,
          lane,
          deadline,
          pool: g.pool,
          priority: rule.priority,
          service: g.service,
          inputDigest: g.digest,
          created: tx.now,
          ready: tx.now,
          attempt: 0,
          fence: 0,
        };
        return transition(tx, job, "queued");
      });
    },

    claim(proof, lane) {
      return act(proof, "worker", (tx, who) => {
        requireThat(Object.hasOwn(lanes, lane));
        recover(tx);
        const rows = tx.pending();
        const running = rows.filter((j) => occupying(j, tx.now));
        if (
          running.filter((j) => j.lane === lane).length >= lanes[lane].running
        )
          return null;
        const waiting = rows.filter(
          (j) =>
            j.state === "queued" &&
            j.lane === lane &&
            j.service === who &&
            j.ready <= tx.now,
        );
        // Fair shares within a priority class. Waterfront keeps native FIFO.
        const last = tx.lastSubject(lane);
        waiting.sort((a, b) =>
          lane === "waterfront"
            ? a.priority - b.priority ||
              a.created - b.created ||
              a.key.localeCompare(b.key)
            : a.priority - b.priority ||
              Number(a.subject === last) - Number(b.subject === last) ||
              order(a, b),
        );
        for (const job of waiting) {
          if (
            rows.some(
              (j) =>
                j.resource === job.resource &&
                (reserved(j) || occupying(j, tx.now)),
            )
          )
            continue;
          const c = capacity(tx, job.pool);
          if (running.filter((j) => j.pool === job.pool).length >= c.parallel)
            continue;
          if (tx.now + c.estimate >= job.deadline) {
            transition(tx, job, "expired");
            continue;
          }
          const { g } = current(tx, job);
          job.attempt++;
          job.worker = who;
          job.token = randomUUID();
          job.fence = tx.nextFence(job.resource);
          job.until = tx.now + lanes[lane].lease;
          if (lane === "engineering") {
            job.until = Math.min(job.until, job.deadline, g.expires, g.validUntil, g.goExpires);
          }
          tx.setLast(lane, job.subject);
          transition(tx, job, "leased");
          return projection(job, g);
        }
        return null;
      });
    },

    context(proof, ticket) {
      return withLease(proof, ticket, (tx, job, g) => projection(job, g));
    },

    renew(proof, ticket) {
      return withLease(proof, ticket, (tx, job, g) => {
        requireThat(job.lane !== "waterfront", "fixed-lease");
        job.until = Math.min(
          job.deadline,
          g.expires,
          g.validUntil,
          tx.now + lanes[job.lane].lease,
        );
        tx.save(job);
        return job.until;
      });
    },

    retry(proof, ticket) {
      // Available only while no effect has been handed off.
      return withLease(proof, ticket, (tx, job, g, rule) => {
        const delay = Math.min(4000, 250 * 2 ** (job.attempt - 1));
        job.ready = tx.now + delay + Math.floor(Math.random() * delay);
        return transition(
          tx,
          job,
          job.attempt >= rule.attempts
            ? "exhausted"
            : job.ready + capacity(tx, job.pool).estimate >= job.deadline
              ? "expired"
              : "queued",
        );
      });
    },

    finish(proof, ticket, resultRef) {
      return withLease(proof, ticket, (tx, job, g, rule) => {
        requireThat(
          identifier(resultRef) &&
            tx.validate(job, resultRef, rule.output) === true,
          "invalid-output",
        );
        // Only a validated proposal reference can be recorded. No model writes.
        job.result = resultRef;
        return transition(tx, job, "completed");
      });
    },

    prepare(proof, ticket, resultRef) {
      return withLease(proof, ticket, (tx, job, g, rule) => {
        requireThat(
          rule.id === "support.repair" &&
            identifier(resultRef) &&
            tx.validate(job, resultRef, rule.output) === true,
          "invalid-proposal",
        );
        job.result = resultRef;
        job.intent = digest(job.key, job.fence, resultRef);
        return transition(tx, job, "prepared");
      });
    },

    begin(proof, key) {
      // Linearization point for a separately authorized Doctor proposal handoff.
      // Persist first. The native gate must recheck authority before actual I/O.
      return act(proof, "gate", (tx, who) => {
        const job = tx.get(key);
        requireThat(
          job?.state === "prepared" &&
            job.until > tx.now &&
            tx.fence(job.resource) === job.fence,
          "not-prepared",
        );
        const { g } = current(tx, job);
        requireThat(tx.authorize(who, job, g) === true, "no-grant");
        transition(tx, job, "applying");
        return { key, intent: job.intent, fence: job.fence };
      });
    },

    reconcile(proof, key, receipt) {
      return act(proof, "verifier", (tx, verifier) => {
        const job = tx.get(key);
        requireThat(job && uncertain(job), "no-intent");
        const evidence = tx.verifyReceipt(verifier, job, receipt);
        if (evidence === "confirmed") {
          job.receipt = receipt;
          return transition(tx, job, "confirmed");
        }
        // Even proven no-effect requires fresh authorization, never re-send.
        return transition(
          tx,
          job,
          evidence === "no-effect" ? "blocked" : "reconciling",
        );
      });
    },

    cancel(proof, key) {
      return act(proof, "caller", (tx, who) => {
        const job = tx.get(key);
        requireThat(job && job.subject === who);
        if (uncertain(job)) return transition(tx, job, "reconciling");
        if (!active(job) && job.state !== "prepared") return view(job);
        return transition(tx, job, "cancelled");
      });
    },

    control(proof, scope, revision, stopped, command) {
      return act(proof, "control", (tx, who) => {
        requireThat(
          (scope === "all" ||
            Object.hasOwn(registry, scope) ||
            /^resource:[a-f0-9]{64}$/.test(scope)) &&
            tx.controls(who, scope) === true &&
            (scope !== "moonboys.build" || (who === "gk" &&
              (stopped || /^go:[a-f0-9]{64}$/.test(command)))) &&
            typeof stopped === "boolean" &&
            identifier(command),
        );
        const prior = tx.control(scope);
        if (
          prior.rev === revision &&
          prior.id === command &&
          stopped === prior.stopped
        )
          return prior;
        requireThat(
          positive(revision) && !tx.seen(command) &&
            (revision === prior.rev + 1 ||
              (scope === "moonboys.build" && stopped && revision > prior.rev)),
          "stale-control",
        );
        const next = { rev: revision, stopped, id: command };
        tx.setControl(scope, next);
        for (const job of tx.pending()) {
          if (
            scope !== "all" &&
            scope !== job.request.id &&
            scope !== "resource:" + job.resource
          )
            continue;
          if (active(job) || reserved(job))
            transition(tx, job, uncertain(job) ? "reconciling" : "blocked");
        }
        return next;
      }, scope === "moonboys.build" ? [scope, revision, stopped, command] : undefined);
    },
  });
}

module.exports = { createDispatch, registry };
