"use strict";

// Read the current owner decision on demand. No cache, redirects or fallback.
const endpoint = "https://api.cryptomoonboys.com/internal/moonboys-build-control";
const hex = /^[a-f0-9]{64}$/;
async function readMoonboysControl(token, request = fetch) {
  if (typeof token !== "string" || !hex.test(token)) throw Error("Invalid control credential");
  const response = await request(endpoint, {
    method: "GET", redirect: "error", cache: "no-store",
    headers: {"X-Moonboys-Control-Token":token, Accept:"application/json"},
    signal: AbortSignal.timeout(4000),
  });
  if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw Error("Moonboys control unavailable");
  }
  const raw = await response.text();
  if (raw.length > 512) throw Error("Invalid control response");
  const state = JSON.parse(raw);
  if (!state || Object.keys(state).sort().join(",") !== "expires,plan,revision" ||
      !Number.isSafeInteger(state.revision) || state.revision < 0 ||
      !Number.isSafeInteger(state.expires) ||
      (state.plan === null ? state.expires !== 0 :
        typeof state.plan !== "string" || !hex.test(state.plan) || state.revision < 1 || state.expires <= 0)) {
    throw Error("Invalid control response");
  }
  return state;
}

async function requireCurrentPlan(token, claim, request = fetch, clock = Date.now) {
  const state = await readMoonboysControl(token, request);
  const now = clock();
  if (!Number.isSafeInteger(now) || state.plan === null || state.plan !== claim.planDigest ||
      state.revision !== claim.masterRevision || state.expires !== claim.goExpires ||
      state.expires <= now || !Number.isSafeInteger(claim.leaseUntil) || claim.leaseUntil <= now) {
    throw Error("Moonboys plan closed");
  }
  return true;
}

module.exports = {readMoonboysControl,requireCurrentPlan};
