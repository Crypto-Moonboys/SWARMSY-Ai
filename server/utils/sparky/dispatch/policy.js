"use strict";
const { createHash } = require("node:crypto");
const { SPARKY_WEB_SESSION_PREFIX } = require("../webSession");
const { registry, roster } = require("./registry");

const digest = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const identifier = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value);
const positive = (n) => Number.isSafeInteger(n) && n > 0;

function requireThat(ok, code = "denied") {
  if (!ok) throw new Error(code);
}

// The wire request contains references only. The domain resolves principal,
// consent, content digest, model placement and current resource revision.
function parse(request) {
  const fields = ["version", "id", "event", "grant", "input", "correlation"];
  requireThat(
    request &&
      Object.getPrototypeOf(request) === Object.prototype &&
      Object.keys(request).length === fields.length &&
      fields.every(
        (k) =>
          Object.hasOwn(request, k) &&
          (k === "version" ? request[k] === 1 : identifier(request[k])),
      ) &&
      Object.hasOwn(registry, request.id),
    "invalid-envelope",
  );
  return Object.fromEntries(fields.map((k) => [k, request[k]]));
}

const gameIds = Object.freeze([
  "meme-swarm-3008", "chain-maze", "forkfield", "bullrun-brick-smash", "snake",
  "block-topia-dropzone", "blocktopia", "kaiju", "dead-run", "nbg-london", "block-topia-rpg",
]);

function resolve(tx, request, principal) {
  const rule = registry[request.id];
  const g = tx.grant(request.grant);
  requireThat(
    g &&
      g.active === true &&
      g.policy === rule.policy &&
      g.subject === principal &&
      g.owner === rule.owner &&
      g.swarm === rule.id &&
      g.action === rule.skill &&
      g.visibility === rule.visibility &&
      g.input === request.input &&
      g.event === request.event &&
      [
        principal,
        g.tenant,
        g.target,
        g.service,
        g.speaker,
        g.audience,
        g.generation,
        g.node,
        g.model,
        g.pool,
      ].every(identifier) &&
      /^[0-9a-f]{64}$/.test(g.digest) &&
      positive(g.revision) &&
      positive(g.expires) &&
      tx.now < g.expires &&
      positive(g.deadline) &&
      g.deadline > tx.now &&
      g.spend === 0 &&
      Array.isArray(g.tools) &&
      g.tools.length === 0 &&
      g.approved === true &&
      g.verifiedAt <= tx.now &&
      positive(g.verifiedAt) &&
      tx.now < g.validUntil &&
      positive(g.validUntil),
  );
  requireThat(
    ["deterministic", "local"].includes(g.provider) &&
      g.localOnly === true &&
      g.externalFallback === false,
    "provider-denied",
  );
  if (rule.id === "sparky.web") {
    requireThat(
      g.workspace === "sparky" &&
        g.audience === principal &&
        typeof g.session === "string" &&
        /^[a-f0-9]{64}$/.test(g.session),
    );
  }
  if (rule.id === "sparky.creator")
    requireThat(
      g.projectConsent === true &&
        identifier(g.workspace) &&
        g.audience === principal,
    );
  if (rule.id === "moonpet.assist")
    requireThat(
      g.audience === principal &&
        g.petOwner === principal &&
        g.petId === g.target,
    );
  if (rule.id === "sam.published") {
    requireThat(
      g.provider === "deterministic" &&
        g.publication === "published" &&
        g.publisher === "moonboys" &&
        g.feedRevision === g.currentFeed &&
        identifier(g.feedRevision) &&
        g.freshUntil > tx.now &&
        positive(g.freshUntil) &&
        /^https:\/\/cryptomoonboys\.com\/wiki\/[a-z0-9-]+\.html$/.test(
          g.source,
        ),
    );
  }
  if (rule.lane === "waterfront") {
    const group = roster(g.target, g.record);
    requireThat(group && group === g.namespace, "ineligible-npc");
    if (group === "town") requireThat(g.rosterRevision === g.record.revision);
    if (g.memory !== false) {
      requireThat(
        g.memory === true &&
          rule.id === "waterfront.dialogue" &&
          g.audience === principal &&
          g.memorySubject === principal &&
          g.memoryNPC === g.target &&
          g.memorySpeaker === g.speaker &&
          g.memoryNamespace === group &&
          g.memoryGeneration === g.generation &&
          positive(g.rememberUntil) &&
          tx.now < g.rememberUntil &&
          g.rememberUntil - tx.now <= 90 * 86400000,
      );
    }
    if (rule.id === "world.plan") {
      requireThat(identifier(g.slot) && request.event === g.slot);
    }
  }

  const isRepair = rule.id === "support.repair";
  if (isRepair)
    requireThat(
      identifier(g.incident) &&
        g.target === g.incident &&
        g.audience === "doctor" &&
        g.speaker === "service",
      "incident-scope",
    );
  const resource = digest(
    rule.owner,
    g.tenant,
    rule.lane === "waterfront" ? g.namespace : "",
    g.target,
  );
  // A slot belongs to the resident even if a retry observes a later state revision.
  const key =
    rule.id === "world.plan"
      ? digest(resource, rule.id, g.slot)
      : isRepair
        ? digest(resource, rule.id, g.revision)
        : digest(
            resource,
            principal,
            g.speaker,
            rule.id,
            request.event,
            g.revision,
          );
  const scopes = ["all", rule.id, "resource:" + resource];
  const controls = scopes.map((scope) => tx.control(scope));
  requireThat(
    controls.every(
      (c) =>
        c && c.stopped === false && Number.isSafeInteger(c.rev) && c.rev >= 0,
    ),
    "stopped",
  );
  requireThat(
    Array.isArray(g.controls) &&
      g.controls.length === controls.length &&
      controls.every((c, i) => c.rev === g.controls[i]),
    "stale-control-grant",
  );
  if (rule.id === "moonboys.build") {
    const index = gameIds.indexOf(g.target);
    // The domain owner supplies an ordered set of approved brief hashes.
    // The command binds the entire set, its expiration and the issue scope.
    const plan = g.plan;
    requireThat(
      Array.isArray(plan) && plan.length === gameIds.length &&
      plan.every((item, i) => item?.game === gameIds[i] &&
        typeof item.brief === "string" && /^[a-f0-9]{64}$/.test(item.brief)) &&
      g.digest === digest("brain-217", g.goExpires, plan.map(item => [item.game, item.brief])) &&
      index >= 0 && g.brief === plan[index].brief &&
      g.builder === "GK-BUILDER-" + String(index + 1).padStart(2, "0") &&
      g.tenant === "brain-217" && g.provider === "local" &&
      controls[1].rev > 0 && controls[1].id === "go:" + g.digest &&
      positive(g.goExpires) && g.goExpires > tx.now && g.goExpires >= g.deadline,
      "master-go-required",
    );
  }
  const stamp = digest(
    g.digest,
    g.builder,
    g.goExpires,
    g.revision,
    g.generation,
    g.policy,
    g.service,
    g.audience,
    g.speaker,
    g.provider,
    g.model,
    g.node,
    g.pool,
    g.session,
    g.workspace,
    g.memory,
    g.source,
    g.feedRevision,
    g.rosterRevision,
    g.thread,
    controls.map((c) => c.rev),
  );
  return { rule, g, key, resource, stamp };
}

function projection(job, g) {
  const out = {
    key: job.key,
    fence: job.fence,
    token: job.token,
    input: job.request.input,
    action: registry[job.request.id].skill,
    deadline: job.deadline,
    model: g.model,
    node: g.node,
    provider: g.provider,
    spend: 0,
  };
  if (job.request.id === "moonboys.build") {
    out.builder = g.builder;
    out.game = g.target;
    out.planDigest = g.digest;
    out.briefDigest = g.brief;
    out.masterRevision = g.controls[1];
    out.leaseUntil = job.until;
    out.goExpires = g.goExpires;
  }
  if (job.request.id === "sparky.web")
    out.session = SPARKY_WEB_SESSION_PREFIX + g.session;
  if (job.request.id === "sam.published") {
    out.citation = {
      url: g.source,
      revision: g.feedRevision,
      digest: g.digest,
    };
  }
  return out;
}

module.exports = {
  digest,
  identifier,
  positive,
  requireThat,
  parse,
  resolve,
  projection,
};
