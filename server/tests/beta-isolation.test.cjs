const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");

// Compile only the checked-in Prisma datamodel, not any real database.
// No prisma reset, seed singleton, app startup, environment URL, or remote agent.
function schemaSql(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "swarmsy-beta-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const schema = path.join(directory, "schema.prisma");
  fs.copyFileSync(path.join(__dirname, "../prisma/schema.prisma"), schema);
  return execFileSync(
    process.execPath,
    [
      require.resolve("prisma/build/index.js"),
      "migrate",
      "diff",
      "--from-empty",
      "--to-schema-datamodel",
      schema,
      "--script",
    ],
    {
      cwd: directory,
      encoding: "utf8",
      timeout: 30000,
      env: {
        PATH: process.env.PATH,
        HOME: directory,
        USERPROFILE: directory,
        SystemRoot: process.env.SystemRoot,
        PRISMA_HIDE_UPDATE_MESSAGE: "1",
        PRISMA_TELEMETRY_INFORMATION: "none",
      },
    }
  );
}

function fresh(t, sql) {
  const db = new DatabaseSync(":memory:", {
    enableForeignKeyConstraints: true,
  });
  t.after(() => db.close());
  db.exec(sql);
  return db;
}

test(
  "SWARMSY schema rehearses clean workspace, chat, approved truth and memory without touching an existing namespace",
  { timeout: 60000 },
  (t) => {
    const sql = schemaSql(t);
    const first = fresh(t, sql);
    const run = "beta-" + randomUUID();
    const id = first
      .prepare(
        "INSERT INTO users(username,password,lastUpdatedAt) VALUES (?, 'not-a-password', CURRENT_TIMESTAMP) RETURNING id"
      )
      .get(run).id;
    const workspace = first
      .prepare(
        "INSERT INTO workspaces(name,slug,lastUpdatedAt) VALUES ('User workspace','sparky',CURRENT_TIMESTAMP) RETURNING id,isCanonicalSparky"
      )
      .get();
    assert.equal(
      workspace.isCanonicalSparky,
      0,
      "Reserved slug alone does not make a user workspace canonical"
    );
    assert.throws(
      () =>
        first
          .prepare(
            "INSERT INTO workspaces(name,slug,isCanonicalSparky,lastUpdatedAt) VALUES ('SPARKY','sparky',1,CURRENT_TIMESTAMP)"
          )
          .run(),
      /UNIQUE/
    );
    first
      .prepare(
        "INSERT INTO memories(user_id,workspace_id,scope,content,updated_at) VALUES (?,?,'workspace',?,CURRENT_TIMESTAMP)"
      )
      .run(id, workspace.id, run);
    first
      .prepare(
        "INSERT INTO sparky_truths(workspaceId,userId,truth,lastUpdatedAt) VALUES (?,?,?,CURRENT_TIMESTAMP)"
      )
      .run(workspace.id, id, run);
    first
      .prepare(
        "INSERT INTO workspace_chats(workspaceId,user_id,prompt,response,lastUpdatedAt) VALUES (?,?,?,'fixture response',CURRENT_TIMESTAMP)"
      )
      .run(workspace.id, id, run);
    const second = fresh(t, sql);
    for (const table of [
      "users",
      "workspaces",
      "memories",
      "sparky_truths",
      "workspace_chats",
      "api_keys",
      "system_settings",
    ]) {
      assert.equal(
        second.prepare("SELECT count(*) n FROM " + table).get().n,
        0,
        table
      );
    }
    assert.equal(
      first.prepare("SELECT content FROM memories").get().content,
      run
    );
    assert.equal(
      first.prepare("SELECT truth FROM sparky_truths").get().truth,
      run
    );
    assert.equal(
      first.prepare("SELECT prompt FROM workspace_chats").get().prompt,
      run
    );
    assert.deepEqual(first.prepare("PRAGMA foreign_key_check").all(), []);
    assert.deepEqual(second.prepare("PRAGMA foreign_key_check").all(), []);
  }
);
