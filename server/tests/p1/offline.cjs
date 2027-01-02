// Tests can provide explicit doubles, but accidental network calls are errors.
const deny = () => {
  throw new Error("network disabled in isolated P1 suite");
};
globalThis.fetch = deny;
require("node:net").Socket.prototype.connect = deny;
require("node:tls").connect = deny;
require("node:module").syncBuiltinESMExports();
