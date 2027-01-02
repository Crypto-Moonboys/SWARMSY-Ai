# P1 isolated dispatch library

This code is unmounted. There is no app import, timer, scheduled job, deployment, real model connection, database migration or production credential. The registry is deny-by-default. Its limits are fixture ceilings, not measurements. Do not connect the test owner to a real service.

## Entry points

- `registry.js` contains twelve immutable profiles, the existing nine leader IDs and 26 first-party candidates. No resident is automatically approved. The 24 guests, retired slot and unknown IDs are excluded.
- `policy.js` validates a reference-only v1 request and re-resolves the authoritative domain grant, consent, audience, provider, state, scope revisions and local budget. Public SPARKY projections reuse the existing web session prefix. Project data, SAM editorial drafts and player memory require separate authority. The library cannot execute tools.
- `index.js` exports `createDispatch(owner)` for domain-owned operations. All mutations are synchronous under the supplied transaction. Claim returns a short-lived ticket. Context and completion revalidate it. Do not expose an internal lease token, raw request, context or principal in telemetry.
- `waterfront.js` handles an already leased native job without resubmitting it. It checks an authoritative admission snapshot, roster, context digest and current lease before and after isolated generation. A caller must discard stale output. The final write still belongs to the authenticated Worker. Do not send the guard to the existing wire API. A future native owner must enforce it together with the final state comparison. The current Worker does not persist every P1 field.
- `authority.js` verifies short-lived audience- and role-bound service assertions with a pinned public key. This is service identity, not a release signature or a per-operation authorization. Keep existing native signers, session checks and approval gates intact.

## Owner contract and limits

Use one authoritative owner for an effect. The owner supplies serializable `atomic(fn)`, owner time, validated role and identity, current grants and scope revisions, operation lookup/save, monotone resource fences, scoped approval and receipt verification. Read the example in `server/tests/p1/owner.cjs` for the shape only. Its synthetic identities and SQLite fixture are test doubles. Production authentication, admission snapshots, receipts and permission checks are not implemented by that fixture.

`pending()` must include all unfinished operations and cancelled or expired reservations until the native lease clears. The owner must atomically reserve shared capacity for all participants and report a conservative completion estimate. Independent copies cannot enforce cross-host budgets. The isolated controller models a shared transaction. Do not infer remote failover safety. Shared STOP is effective only at the owner that persisted it. A live dispatcher must wait for each affected owner's acknowledgement and report unreachable owners.

A completed result is a domain-validated proposal reference. Only the support profile can prepare an intent and cross the separately approved handoff boundary. There is no sender here. The actual gate must serialize STOP against the final send, use exact native approvals and prevent further dispatch of unresolved effects. A confirmed receipt may settle after STOP. An unverified send stays in reconciliation. The job lifecycle does not perform a merge, release, payment or automatic escalation.

## Isolated verification

Node 24 with built-in SQLite is sufficient for the standalone tests. From the SWARMSY server directory run

```sh
node --require ./tests/p1/offline.cjs --test tests/p1/*.test.cjs
```

The cross-repository test runs from the pinned Moonboys test checkout with its locked dependencies installed. Pass the absolute paths of `tests/p1/offline.cjs` and `tests/p1/waterfront.integration.mjs` from this server directory to Node using the same flags. It uses the real Worker code with in-memory D1 fixtures, a synthetic control/grant snapshot and a fixed reply. No actual NPC, account or model is contacted.

The separate HBW compatibility suite uses `loopback.cjs` to constrain the test gateway to its own OS-selected ports. Brain fencing uses temporary SQLite files. Passing isolated tests does not establish live provider configuration, delivery, cross-host fencing, production capacity or deployment parity. P0.4 and P0.5 restrictions still apply.


## Moonboys standing plan review

The engineering scope starts closed. GK can approve an ordered 11-game plan with one signed GO command bound to its digest, revision and expiration. The scheduler accepts one local job at a time. STOP revokes outstanding claims and blocks queued work. The owner must enforce the signed command binding, and a fresh authenticated Worker decision must match the plan, expiration and revision before each operation. The reader is independent of the existing Swarm and Doctor controls.

This is isolated library code. A production owner, signed handoff, pinned credentials and live revocation enforcement are still required. The in-memory and disposable SQLite fixtures use synthetic identities only. No production configuration is included.

## GK brief readback rehearsal (MB11-R2)

The director and eleven builder scopes are recorded in
`server/tests/p1/moonboys-brief-r2.json`. Dropzone is the first pilot.
`moonboys-readback.js` validates an exact versioned 12-package response,
including individual OK/NO decisions, required tests and blockers. This is
an offline contract only: it neither authenticates SWARMSY nor permits GO.
All responses explicitly retain disabled dispatch and transaction flags.
The fixture exercises the existing control layer with a disposable synthetic
owner and Dropzone lease, and verifies STOP denies completion. This is not
a production signer, Telegram endpoint, durable readback record, or builder
runtime. A live owner must independently authenticate SWARMSY and bind the
exact acknowledged brief to the established native approval path before GO
can be offered. Never treat synthetic OK as actual readiness.
