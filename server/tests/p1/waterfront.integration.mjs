// Run from a pinned Moonboys checkout with the upstream test fixture installed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { waterfrontGuard } from "../../utils/sparky/dispatch/waterfront.js";
import { digest } from "../../utils/sparky/dispatch/policy.js";
import { roster } from "../../utils/sparky/dispatch/registry.js";

const native = (path) => import(pathToFileURL(resolve(path)).href);
const { fixture } = await native(
  "scripts/lib/telegram-website-auth-fixtures.mjs",
);
const { LEADERS } = await native("js/waterfront-faction-identities.mjs");
const { answerWaterfrontLife, handleWaterfrontBrain, readWaterfrontLife } =
  await native("workers/moonboys-api/routes/waterfront-npc-brain.js");

test("pinned atlas: 9 unchanged leaders, 26 candidates disabled by default, 24 guests and retired slot excluded", () => {
  assert.equal(Object.keys(LEADERS).length, 9);
  for (const id of Object.keys(LEADERS)) assert.equal(roster(id), "leader");
  const atlas = readFileSync(
    "games/block-topia/waterfront/harbor-art.js",
    "utf8",
  );
  const counts = [0, 0, 0];
  for (const [, header, cast] of atlas.matchAll(
    /file: "roamers-([^\n]+)cast: \[([\s\S]*?)\n  \] \}/g,
  )) {
    const guest = header.includes("guest: true");
    for (const [, id] of cast.matchAll(/^\s*\["([^"]+)"/gm)) {
      counts[Number(guest)]++;
      assert.equal(roster(id), null);
      const record = { id, guest, approved: true, retired: false, revision: 1 };
      assert.equal(roster(id, record), guest ? null : "town");
      if (guest) assert.equal(roster(id, { ...record, guest: false }), null);
    }
    counts[2] += (cast.match(/null, \/\/ Retired/g) ?? []).length;
  }
  assert.deepEqual(counts, [26, 24, 1]);
  assert.equal(roster(null), null);
});

test("Worker owns the only job; guard rejects stale scope, altered context and duplicate completion", async (t) => {
  const { env, sqlite } = fixture();
  t.after(() => sqlite.close());
  for (const name of [
    "130_clan_leader_lore",
    "150_waterfront_npc_life",
    "151_waterfront_npc_memory",
  ]) {
    sqlite.exec(
      readFileSync("workers/moonboys-api/migrations/" + name + ".sql", "utf8"),
    );
  }
  env.WATERFRONT_BRAIN_TOKEN = "isolated_fixture_only_no_remote_use_123";
  env.WATERFRONT_STORIES_ENABLED = "false";
  const now = () => Date.parse("2026-12-11T10:01:00Z");
  const call = async (body) => {
    const req = new Request(
      "https://api.example.test/blocktopia/waterfront/brain",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + env.WATERFRONT_BRAIN_TOKEN,
        },
        body: JSON.stringify(body),
      },
    );
    const res = await handleWaterfrontBrain(req, env, now);
    return { status: res.status, ...(await res.json()) };
  };
  const poll = () => call({ op: "next", plan: false });
  await poll();
  const before = await readWaterfrontLife(env, now());
  const npc = "all-city-bulls";
  let stopped = false,
    generation = "1",
    modelCalls = 0;
  const reply = await answerWaterfrontLife(
    env,
    npc,
    "What are you working on today?",
    {
      now,
      async sleep() {
        const { job } = await poll();
        assert.equal((await poll()).job, null);
        const snapshot = () =>
          sqlite
            .prepare("SELECT * FROM waterfront_npc_brain_jobs WHERE id=?")
            .get(job.id);
        const grant = {
          event: job.id,
          input: "scene",
          swarm: "waterfront.dialogue",
          subject: "player",
          owner: "moonboys",
          action: "speak",
          visibility: "scene",
          tenant: "town",
          target: npc,
          service: "node",
          speaker: "player",
          audience: "player",
          node: "brain",
          model: "fixture",
          pool: "cpu",
          revision: 1,
          namespace: "leader",
          provider: "local",
          localOnly: true,
          externalFallback: false,
          active: true,
          policy: 1,
          approved: true,
          digest: digest(job.messages),
          memory: false,
          spend: 0,
          tools: [],
          controls: [0, 0, 0],
          verifiedAt: now(),
          validUntil: now() + 30000,
          expires: now() + 30000,
          deadline: now() + 26000,
        };
        const guard = waterfrontGuard(
          {
            atomic: (fn) =>
              fn({
                now: now(),
                auth: (proof, role) =>
                  proof === "test" && role === "worker" && "node",
                control: () => ({ rev: 0, stopped }),
                grant: () => ({ ...grant, generation }),
                capacity: () => ({
                  available: true,
                  parallel: 1,
                  estimate: 100,
                  expires: now() + 26000,
                }),
                waterfront: (id) =>
                  id === job.id && {
                    ...snapshot(),
                    subject: "player",
                    admittedGeneration: "1",
                    admittedRevision: 1,
                    admittedGrant: "session",
                    request: {
                      id: grant.swarm,
                      event: id,
                      input: "scene",
                      version: 1,
                      grant: "session",
                      correlation: "trace",
                    },
                  },
              }),
          },
          "test",
        );
        assert.throws(() => guard.before({ ...job, messages: [] }));
        const ticket = guard.before(job);
        assert.equal(ticket.model, "fixture");
        modelCalls++;
        const answer = { reply: "Checking the relief load." };
        assert.throws(() =>
          guard.completion(job, ticket, { ...answer, tool: "write" }),
        );
        stopped = true;
        assert.throws(() => guard.completion(job, ticket, answer), /stopped/);
        stopped = false;
        generation = "2";
        assert.throws(() => guard.completion(job, ticket, answer), /stale/);
        assert.throws(() => guard.before(job), /stale/);
        // Restore the baseline fixture after the two independent denial probes.
        generation = "1";
        const { body } = guard.completion(job, ticket, answer);
        assert.equal((await call(body)).status, 200);
        assert.equal((await call(body)).status, 409);
        assert.throws(() => guard.before(job), /lost-lease/);
        assert.equal(
          sqlite
            .prepare("SELECT COUNT(*) n FROM waterfront_npc_brain_jobs")
            .get().n,
          1,
        );
      },
    },
  );
  assert.equal(reply.reply, "Checking the relief load.");
  assert.equal(modelCalls, 1);
  assert.deepEqual(
    (await readWaterfrontLife(env, now())).leaders,
    before.leaders,
  );
});
