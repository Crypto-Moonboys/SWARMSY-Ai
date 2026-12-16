# SWARMSY hosted beta contract — review only

Companion to Crypto-Moonboys/Crypto-Moonboys.github.io branch
`review/hosted-beta-phase2-20261216`, `docs/beta-hosted-rehearsal.md` and
`scripts/beta-hosted/plan.mjs`. PR #34 tested the local Prisma datamodel in
memory, not the real SWARMSY application or an external provider. No user
workspace change or hosted provisioning is authorized by this document.

- Record reviewed source revision and common rehearsal ID. Inventory actual
  workspace databases and file stores, memories/chats, approved truth,
  agent queues, bridge URLs, configured providers, auth and published assets.
  Preserve deployed users, workspace IDs, chats/memory, approval records,
  provider credentials, settings and private material.
- Backup consistently and verify restore only in restricted recovery storage.
  Use synthetic users/workspaces in shared beta; never import an actual user
  database or upload private conversations as a test.
- After separate GK approval allocate a new workspace volume, DB, isolated
  bridge and auth realm. Use a mock deterministic provider, no provider API
  keys, restricted outbound traffic, no production Telegram/Webhooks/GitHub
  agents. Use a dedicated test-only NPC service and ensure every direct callback
  and dynamic provider URL is reviewed; disable real publishing and jobs.
- Do not run Prisma migrate reset against a deployed or inherited DB URL.
  The local fixture compiles checked-in schema only; a new hosted data store
  must be created separately with the reviewed schema and synthetic seeds.

Local check (Node 24, locked server dependencies):

```sh
node --test server/tests/beta-isolation.test.cjs
```

Future hosted acceptance: authenticate a synthetic user, create workspace,
chat, memory and approved truth; verify a second user cannot access them,
reject token from first namespace on new namespace, verify mock NPC output
and no external/provider requests, and confirm workspace/memory remain on
first namespace. Test reserved canonical SPARKY identity protection. Report
redacted evidence hash bound to the common plan digest for
`swarmsy-isolated-memory`, `npc-egress-isolation`, and
`previous-namespace-intact`. Actual desktop/ESP32 synchronization remains
unverified until the test device participates; no real OTA release.
