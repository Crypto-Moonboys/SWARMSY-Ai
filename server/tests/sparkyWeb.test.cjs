const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");

const source = readFileSync(
  join(__dirname, "../endpoints/sparkyWeb.js"),
  "utf8"
);
const token = "b".repeat(64);
const session = "a".repeat(64);
const publicSource = {
  title: "The Ninth Berth",
  url: "https://cryptomoonboys.com/wiki/the-ninth-berth.html",
  excerpt: "Public story excerpt",
};

function harness({ secret = token, canonical = true } = {}) {
  const state = { lookups: [], history: [], completions: [], writes: [] };
  const capabilities = {
    "node:crypto": require("node:crypto"),
    "../models/workspace": {
      Workspace: {
        get: async (query) => {
          state.lookups.push(query);
          return {
            id: 7,
            slug: "sparky",
            isCanonicalSparky: canonical,
            openAiHistory: 100,
          };
        },
      },
    },
    "../models/workspaceChats": {
      WorkspaceChats: {
        new: async (entry) => {
          state.writes.push(entry);
          return { chat: { id: 1 } };
        },
      },
    },
    "../utils/chats": {
      recentChatHistory: async (options) => {
        state.history.push(options);
        return { rawHistory: [], chatHistory: [] };
      },
    },
    "../utils/helpers": {
      stripThinkingFromText: (reply) => reply,
      resolveProviderConnector: async () => ({
        connector: {
          compressMessages: async (prompt) => prompt,
          getChatCompletion: async (prompt) => {
            state.completions.push(prompt);
            return { textResponse: "Workflow reply" };
          },
        },
      }),
    },
    "../utils/sparky": {
      SPARKY_WORKSPACE_SLUG: "sparky",
      getSparkySystemPrompt: () =>
        readFileSync(
          join(__dirname, "../sparky/packs/core/sparky-system-prompt.md"),
          "utf8"
        ),
      isCanonicalSparkyWorkspace: (workspace) => workspace.isCanonicalSparky,
    },
    "../utils/sparky/webSession": require("../utils/sparky/webSession"),
    "../utils/sparky/starterReplies": {
      getSparkyStarterReply: require("../utils/sparky/starterReplies")
        .getSparkyStarterReply,
    },
  };
  const loaded = { exports: {} };
  runInNewContext(source, {
    module: loaded,
    Buffer,
    require: (name) => {
      assert.ok(
        Object.hasOwn(capabilities, name),
        `Unexpected dependency: ${name}`
      );
      return capabilities[name];
    },
    process: { env: { SWARMSY_WEB_TOKEN: secret } },
  });
  let handlers;
  loaded.exports.sparkyWebEndpoints(
    {
      post: (path, ...registered) => {
        assert.equal(path, "/api/sparky-web/chat");
        handlers = registered;
      },
    },
    {
      json: ({ limit }) => {
        assert.equal(limit, "32kb");
        return (_request, _response, next) => next();
      },
    }
  );
  const send = async (body, authorization = `Bearer ${token}`) => {
    const result = { status: 200, headers: {} };
    const response = {
      set: (key, value) => {
        result.headers[key] = value;
      },
      status: (status) => {
        result.status = status;
        return response;
      },
      json: (data) => {
        result.body = data;
      },
    };
    const request = { body, get: () => authorization };
    await new Promise((resolve, reject) => {
      response.json = (data) => {
        result.body = data;
        resolve();
      };
      let index = 0;
      const next = () =>
        Promise.resolve(handlers[index++](request, response, next)).catch(
          reject
        );
      next();
    });
    return result;
  };
  return { state, send };
}

const request = (overrides = {}) => ({
  message: "Plan a campaign",
  session,
  sources: [],
  searchCanon: false,
  ...overrides,
});

test("requires the scoped secret before accepting any chat", async () => {
  const endpoint = harness();
  const result = await endpoint.send(request(), "Bearer invalid");
  assert.equal(result.status, 401);
  assert.equal(result.headers["Cache-Control"], "no-store");
  assert.equal(endpoint.state.lookups.length, 0);
  assert.equal((await harness({ secret: "" }).send(request())).status, 503);
});

test("pins the canonical workspace and retains only scoped conversation history", async () => {
  const endpoint = harness();
  const result = await endpoint.send(
    request({ message: "@agent /reset", workspace: "owner" })
  );
  assert.equal(result.body.reply, "Workflow reply");
  assert.equal(endpoint.state.lookups[0].slug, "sparky");
  assert.equal(endpoint.state.history[0].apiSessionId, `sparky-web:${session}`);
  assert.equal(endpoint.state.history[0].messageLimit, 20);
  assert.equal(endpoint.state.completions[0].userPrompt, "@agent /reset");
  assert.match(
    endpoint.state.completions[0].systemPrompt,
    /CURRENT PUBLIC WEBSITE CHAT[\s\S]+website's manual SPARKY workflow/
  );
  assert.equal(endpoint.state.writes[0].apiSessionId, `sparky-web:${session}`);
  assert.equal(
    (await harness({ canonical: false }).send(request())).status,
    503
  );
});

test("uses the existing starter workflow and supplies only approved public canon URLs", async () => {
  const endpoint = harness();
  const starter = await endpoint.send(
    request({ message: "Plan today’s local empire build." })
  );
  assert.match(starter.body.reply, /Street-To-Digital Proof Card/);
  assert.equal(endpoint.state.completions.length, 0);
  const privateSource = {
    ...publicSource,
    url: "https://brain.cryptomoonboys.com/api/context",
  };
  assert.equal(
    (
      await endpoint.send(
        request({ searchCanon: true, sources: [privateSource] })
      )
    ).status,
    400
  );
  assert.equal(
    (await endpoint.send(request({ sources: [publicSource] }))).status,
    400
  );
  const nftSource = {
    ...publicSource,
    url: "https://cryptomoonboys.com/data/nft-collections/gkniftyheads/templates.json",
  };
  const nft = await endpoint.send(
    request({ searchCanon: true, sources: [publicSource, nftSource] })
  );
  assert.equal(nft.status, 200);
  assert.equal(
    endpoint.state.completions[0].contextTexts[1],
    JSON.stringify(nftSource)
  );
  assert.equal(
    endpoint.state.completions[0].contextTexts[0],
    JSON.stringify(publicSource)
  );
  await endpoint.send(request({ searchCanon: true }));
  assert.match(
    endpoint.state.completions[1].systemPrompt,
    /no verified excerpts/i
  );
});

test("public website identity does not masquerade as a visitor's local AnythingLLM app", async () => {
  const endpoint = harness();
  for (const message of [
    "WHAT IS THIS WEBSITE",
    "What is this site?",
    "Am I inside AnythingLLM?",
  ]) {
    const result = await endpoint.send(request({ message }));
    assert.equal(result.status, 200);
    assert.match(result.body.reply, /Crypto Moonboys/);
    assert.match(
      result.body.reply,
      /not an AnythingLLM application on your computer/i
    );
    assert.match(result.body.reply, /cryptomoonboys.com\/ai-user.html/);
  }
  assert.equal(
    endpoint.state.completions.length,
    0,
    "site identity is deterministic and requires no model"
  );
  assert.equal(
    endpoint.state.writes.length,
    3,
    "same conversation record policy is retained"
  );
});

test("model-backed website messages override desktop-only SPARKY wording", async () => {
  const endpoint = harness();
  const response = await endpoint.send(
    request({ message: "Help me make an original character." })
  );
  assert.equal(response.status, 200);
  const system = endpoint.state.completions[0].systemPrompt;
  assert.match(system, /CURRENT PUBLIC WEBSITE CHAT/);
  assert.match(system, /not a local AnythingLLM app/);
  assert.match(system, /ai-user\.html/);
  assert.match(system, /no tools to publish/i);
});

test("website starter buttons never present the desktop /img tool or a large PFP questionnaire", async () => {
  const endpoint = harness();
  const toolMap = await endpoint.send(
    request({ message: "Map the tools, bots and automation needed." })
  );
  assert.equal(toolMap.status, 200);
  assert.match(toolMap.body.reply, /website SPARKY chat/i);
  assert.match(toolMap.body.reply, /ai-user\.html/);
  assert.doesNotMatch(
    toolMap.body.reply,
    /AnythingLLM \/img|Use AnythingLLM tools/
  );
  const pfp = await endpoint.send(
    request({ message: "I have a Moonboy/PFP to build." })
  );
  assert.match(pfp.body.reply, /ONE character/);
  assert.match(pfp.body.reply, /text, not image uploads/i);
  const brand = await endpoint.send(
    request({ message: "I have a brand, product or art project." })
  );
  assert.match(brand.body.reply, /do NOT need a Moonboy/i);
  assert.equal(endpoint.state.completions.length, 0);
});

test("desktop SPARKY starter retains local AnythingLLM identity when no website context is passed", () => {
  const { getSparkyStarterReply } = require("../utils/sparky/starterReplies");
  const desktop = { slug: "sparky" };
  assert.equal(getSparkyStarterReply(desktop, "WHAT IS THIS WEBSITE"), null);
  assert.equal(
    getSparkyStarterReply(desktop, "Am I inside AnythingLLM?"),
    null
  );
  assert.match(
    getSparkyStarterReply(
      desktop,
      "Map the tools, bots and automation needed."
    ),
    /AnythingLLM tools/
  );
  assert.match(
    getSparkyStarterReply(desktop, "I have a Moonboy/PFP to build."),
    /Character name/
  );
  assert.match(
    getSparkyStarterReply(desktop, "WHAT IS THIS WEBSITE", { website: true }),
    /website service/i
  );
  assert.match(
    getSparkyStarterReply(
      desktop,
      "Map the tools, bots and automation needed.",
      { website: true }
    ),
    /website SPARKY chat/i
  );
});

test("website chat uses a concise web-only creative prompt, never the desktop AnythingLLM pack", async () => {
  const endpoint = harness();
  const result = await endpoint.send(
    request({ message: "Build an original street-art character" })
  );
  assert.equal(result.status, 200);
  const prompt = endpoint.state.completions[0].systemPrompt;
  assert.match(prompt, /hands-on creative director/);
  assert.match(prompt, /keep their existing names and IP/i);
  assert.match(prompt, /not a desktop AI application/i);
  assert.match(prompt, /ai-user\.html/);
  assert.ok(
    prompt.length < 8_000,
    "web system prompt should not ship the long desktop-only packs"
  );
  assert.doesNotMatch(prompt, /## Creator Empire Blueprint/);
  assert.doesNotMatch(
    prompt,
    /You are SPARKY, the underground creator operating layer inside AnythingLLM/
  );
});
