// HBW's native suite starts transient HTTP servers on OS-selected ports.
const net = require("node:net");
const ports = new Set();
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (port, host, ...args) {
  if (port !== 0 || host !== "127.0.0.1") throw Error("non-test listener");
  this.once("listening", () => {
    const p = this.address().port;
    ports.add(p);
    this.once("close", () => ports.delete(p));
  });
  return listen.call(this, port, host, ...args);
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (opts.host !== "127.0.0.1" || !ports.has(+opts.port))
    throw Error("non-test connection");
  return connect.apply(this, args);
};
const original = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const u = new URL(input.url ?? input);
  if (u.hostname !== "127.0.0.1" || !ports.has(+u.port))
    throw Error("non-test fetch");
  return original(input, { ...options, redirect: "error" });
};
