"use strict";
const { verify } = require("node:crypto");
const { identifier, positive, requireThat } = require("./policy");

// Optional executor-side verifier for isolated service assertions. Native
// Telegram, Doctor and HBW credentials remain at their existing boundaries.
function serviceVerifier({ audience, lookup }) {
  requireThat(identifier(audience) && typeof lookup === "function");
  return function authenticate(proof, role, now, binding) {
    requireThat(["worker", "gate", "verifier", "control"].includes(role));
    const { issuer, subject, expires, issued, signature, generation } = proof;
    const pin = lookup(issuer, subject, role);
    requireThat(
      pin?.active === true &&
        pin.key?.type === "public" &&
        pin.key.asymmetricKeyType === "ed25519" &&
        pin.generation === generation &&
        [issuer, subject, generation].every(identifier) &&
        positive(issued) &&
        positive(now) &&
        positive(expires) &&
        issued <= now &&
        now < expires &&
        expires - issued <= 30000 &&
        typeof signature === "string" &&
        /^[A-Za-z0-9_-]{86}$/.test(signature),
      "invalid-service",
    );
    if (binding !== undefined) {
      requireThat(role === "control" && Array.isArray(binding) &&
        binding[0] === "moonboys.build", "invalid-control-binding");
    }
    const message = JSON.stringify([
      "p1-service-v1",
      audience,
      issuer,
      subject,
      role,
      generation,
      issued,
      expires,
      ...(binding === undefined ? [] : ["p1-build-control-v1", ...binding]),
    ]);
    requireThat(
      verify(
        null,
        Buffer.from(message),
        pin.key,
        Buffer.from(signature, "base64url"),
      ),
      "invalid-service",
    );
    return subject;
  };
}
module.exports = { serviceVerifier };
