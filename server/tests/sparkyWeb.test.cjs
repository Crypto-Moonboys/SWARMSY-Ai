const test = require("node:test");
const assert = require("node:assert/strict");
const { sparkyWebEndpoints } = require("../endpoints/sparkyWeb");

test("the former public bridge rejects even authenticated clients without reading messages", () => {
  let handler;
  sparkyWebEndpoints({
    post(path, fn) {
      assert.equal(path, "/api/sparky-web/chat");
      handler = fn;
    },
  });
  const request = new Proxy(
    {},
    {
      get() {
        assert.fail("unexpected request access");
      },
    }
  );
  const result = handler(request, {
    set(key, value) {
      assert.equal(key, "Cache-Control");
      assert.equal(value, "no-store");
    },
    status(code) {
      assert.equal(code, 410);
      return this;
    },
    json(data) {
      return data;
    },
  });
  assert.deepEqual(result, { error: "web_chat_retired" });
});
