"use strict";

// Policy data only. Entries require explicit grants in a domain adapter.
const leaders = new Set([
  "all-city-bulls",
  "nomad-bears",
  "hard-fork-rockers",
  "rugpull-miners",
  "crypto-moongirls",
  "blockchain-furies",
  "graffpunks",
  "crypto-stoned-boys",
  "blockstars",
]);
const candidates = new Set([
  "police-robot",
  "police-car",
  "police-bike",
  "electric-blue",
  "electric-green",
  "boombox",
  "samurai",
  "burglar-bear",
  "sailor-bear",
  "allcity-bulls-mech",
  "blockstars-mech",
  "blockchain-furies-mech",
  "graffpunks-mech",
  "hodl-mech",
  "hard-fork-rockers-mech",
  "moongirls-mech",
  "nomad-bears-block-mech",
  "no-ball-games-mech",
  "graffiti-kings-mech",
  "jamaican-bear",
  "camo-bear",
  "gentleman-bear",
  "graff-bear",
  "posh-bear",
  "st-patricks-bear",
  "straight-outta-ghetto-bear",
]);

// Limits are upper bounds for the isolated profile. A domain may lower them.
const lanes = {
  engineering: { running: 1, queue: 10, lease: 30000 },
  waterfront: { running: 1, queue: 3, lease: 45000 },
  tactical: { running: 1, queue: 4, lease: 5000 },
  interactive: { running: 1, queue: 3, lease: 15000 },
  background: { running: 1, queue: 2, lease: 30000 },
};
const registry = {};
function register(id, owner, skill, visibility, lane, ttl, priority, fallback) {
  registry[id] = Object.freeze({
    id,
    owner,
    skill,
    visibility,
    lane,
    ttl,
    priority,
    fallback,
    version: 1,
    policy: 1,
    attempts: 2,
    spend: 0,
    enabledByDefault: false,
    roles: Object.freeze(["caller", "worker"]),
    tools: Object.freeze([]),
    persona: id.startsWith("sparky.") ? "sparky" : null,
    output: skill + ".proposal.v1",
    input: skill + ".ref.v1",
  });
}
register(
  "sparky.web",
  "workspace",
  "reply",
  "session",
  "interactive",
  26000,
  1,
  "unavailable",
);
register(
  "sparky.creator",
  "workspace",
  "draft",
  "project",
  "background",
  60000,
  3,
  "defer",
);
register(
  "sam.published",
  "moonboys",
  "cite",
  "published",
  "interactive",
  8000,
  1,
  "unavailable",
);
register(
  "sam.editorial",
  "sam",
  "review",
  "editorial",
  "background",
  60000,
  3,
  "defer",
);
register(
  "waterfront.dialogue",
  "moonboys",
  "speak",
  "scene",
  "waterfront",
  26000,
  1,
  "scripted",
);
register(
  "world.plan",
  "moonboys",
  "plan",
  "scene",
  "waterfront",
  300000,
  2,
  "skip",
);
register(
  "moonpet.assist",
  "moonboys",
  "moonpet.propose",
  "pet",
  "interactive",
  26000,
  1,
  "unavailable",
);
register(
  "carp.observe",
  "carp",
  "observe",
  "scene",
  "interactive",
  10000,
  2,
  "scripted",
);
register(
  "hbw.tactics",
  "hbw",
  "legal-order",
  "visible-turn",
  "tactical",
  5000,
  0,
  "domain-controller",
);
register(
  "support.repair",
  "doctor",
  "propose-fix",
  "case",
  "background",
  90000,
  3,
  "hold",
);
register(
  "brain.evidence",
  "brain",
  "observe-receipt",
  "masked",
  "background",
  30000,
  3,
  "defer",
);
// Review only. A scoped GO is required in addition to a domain grant.
register("moonboys.build", "moonboys", "game-draft", "project", "engineering", 900000, 3, "hold");
Object.values(lanes).forEach(Object.freeze);
Object.freeze(lanes);
Object.freeze(registry);

function roster(npc, record) {
  if (leaders.has(npc)) return "leader";
  if (
    candidates.has(npc) &&
    record?.approved === true &&
    record.guest === false &&
    record.retired === false &&
    record.id === npc &&
    Number.isSafeInteger(record.revision) &&
    record.revision > 0
  )
    return "town";
  return null;
}

module.exports = { registry, lanes, roster };
