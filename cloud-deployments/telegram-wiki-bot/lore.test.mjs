import test from 'node:test';
import assert from 'node:assert/strict';
import { approve, draft, localDraft, prompt } from './lore-draft.mjs';
import { approvedLore } from './lore-calendar.mjs';
import worker from './worker.mjs';

const day = '2026-12-23';
const text = 'A lamp at the pier blinked twice. Nobody saw who lit it.';
const post = draft(day, text);

test('manual and local drafts cannot publish themselves and require matching review', () => {
  assert.match(prompt(day, 'The pier'), /Final Fork unresolved/);
  assert.equal(approvedLore(JSON.stringify(post), day), '');
  assert.throws(() => approve({}, { ...post, day: '2026-12-24' }, post.digest));
  assert.throws(() => approve({}, { ...post, text: text + ' Changed.' }, post.digest));
  const calendar = approve({}, post, post.digest);
  assert.throws(() => approve(calendar, post, post.digest));
  assert.equal(approvedLore(JSON.stringify(calendar), day), text);
  assert.equal(approvedLore(JSON.stringify(calendar), '2026-12-24'), '');
});

test('only valid, short, distinct plain-text calendar entries can appear', () => {
  for (const bad of [text + '\n/test', 'https://invalid.example', '@somebody check this', '<b>not safe</b>', 'x'.repeat(551)]) {
    assert.throws(() => draft(day, bad));
  }
  assert.throws(() => draft('2026-02-30', text));
  assert.equal(approvedLore('{', day), '');
  assert.equal(approvedLore(JSON.stringify({ [day]: text, '2026-12-24': text.toUpperCase() }), day), '');
});

test('optional local drafting uses loopback without credentials, redirects or failover', async () => {
  let calls = 0;
  const result = await localDraft(day, 'A pier', async (url, options) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
    return Response.json({ done: true, message: { content: text } });
  });
  assert.deepEqual(result, post);
  await assert.rejects(localDraft(day, 'A pier', async () => { calls++; return new Response(null, { status: 503 }); }));
  assert.equal(calls, 2);
});

test('the existing cron sends one approved entry to the verified group and falls back to the welcome', async t => {
  const sent = [];
  let group = '-777';
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = new URL(url);
    if (u.hostname === 'cryptomoonboys.com') return new Response(null, { status: 503 });
    assert.equal(u.hostname, 'api.telegram.org');
    if (u.pathname.endsWith('/getChat')) return Response.json({ ok: true, result: { id: group, type: 'supergroup' } });
    if (u.pathname.endsWith('/getStickerSet')) return Response.json({ ok: false });
    assert.ok(u.pathname.endsWith('/sendMessage'));
    sent.push(JSON.parse(opts.body));
    return Response.json({ ok: true, result: { message_id: sent.length } });
  });
  const env = { TELEGRAM_GROUP_CHAT_ID: '-777', TELEGRAM_COMMUNITY_BOT_TOKEN: 'fixture',
    TELEGRAM_APPROVED_LORE: JSON.stringify(approve({}, post, post.digest)) };
  const run = date => worker.scheduled({ cron: '0 19 * * *', scheduledTime: Date.parse(date + 'T19:00:00Z') }, env);
  await run(day);
  await run('2026-12-24');
  assert.equal(sent.length, 2);
  assert.equal(sent[0].chat_id, '-777');
  assert.ok(sent[0].text.includes(text));
  assert.ok(!sent[1].text.includes(text));
  assert.match(sent[1].text, /Welcome/);
  group = '-778';
  await assert.rejects(run(day), /community mismatch/);
  assert.equal(sent.length, 2);
});
