# SWARMSY Telegram Wiki bot

The `swarmsy-telegram` Cloudflare Worker serves the GKniftyHEADS Telegram group. Ask with `/ask@FCUKDABOT Who are the Nomad Bears?`, or reply directly to a bot answer. Group chatter and private chats are ignored. A direct reply should include enough context to stand on its own.

Every outgoing reply, help message, and daily welcome uses the Moonboy Builder portrait and up to four distinct emojis from the GKMoonboys pack. Wiki links use compact numbered citations. Long answers are clipped to the Telegram photo caption limit. If Telegram rejects the custom emoji, the bot retries the photo with a standard moon emoji. Text delivery is a fallback when an image cannot be rendered or Telegram definitively rejects it.

A service binding calls `moonboys-api` at `POST /swarmsy/wiki-search`, the same public-Wiki endpoint used by the website. The bot includes up to three official source links. The matching Moonboys change makes this a published-excerpt lookup. Release that endpoint first so old deployments cannot generate answers. The bot has no inference fallback.

## Deployment settings

| Setting | Value |
| --- | --- |
| Worker | `swarmsy-telegram` |
| Entry module | `worker.mjs` |
| Images binding | `IMAGES` |
| Cron trigger | `0 19 * * *` (daily at 19:00 UTC) |
| Service binding | `MOONBOYS_API` → `moonboys-api` |
| Variable | `TELEGRAM_WEBHOOK_URL` → `https://swarmsy-telegram.sercullen.workers.dev/telegram/webhook` |
| Secret | `TELEGRAM_COMMUNITY_BOT_TOKEN` → existing @FCUKDABOT token from BotFather |
| Secret | `TELEGRAM_WEBHOOK_SECRET` → random Telegram-compatible secret |
| Secret | `SETUP_SECRET` → separate random operator secret |
| Optional variable | `TELEGRAM_GROUP_CHAT_ID` → exact group ID if the group is private or changes username |

Once the bot is in the group and the secrets are deployed, authenticate to `GET /setup` with the `X-Swarmsy-Setup-Secret` header to check bot identity, group membership, and webhook status. The status also reports the current webhook hostname so an earlier deployment can be identified before switching it. `POST /setup` with the same header registers the webhook after validating the bot and group. Confirm `webhook_registered: true`, then try the example command in the group. Remove the `SETUP_SECRET` binding if operator access is no longer needed.

Keep Worker traces disabled unless token-bearing Telegram API URL paths can be redacted. Application errors are logged without messages, credentials, or request URLs.

Run authenticated `GET /setup?check=media` to render a sample portrait and check that the GKMoonboys sticker set loads. This check sends no Telegram message. Production delivery logs record the status, whether a photo was used and how many custom emoji entities Telegram returned.

The renderer and custom emoji helpers in `moonboys-media/` mirror [the website Worker’s Telegram modules](https://github.com/Crypto-Moonboys/Crypto-Moonboys.github.io/tree/33b0d1ad172a9d3b577a379db287a519075ac9e7/workers/moonboys-api/telegram). The renderer reads the live homepage builder manifest and layer assets.

## Reviewed lore for the existing 19:00 UTC post

Only the operator prepares drafts. The Worker never reads a Codex session, contacts
Ollama or accepts text for the calendar from Telegram. Keep the existing bot,
community and webhook credentials. No server credential needs copying.

Run the examples in this directory with Node 22 or newer. Use a small plain-text
extract of published canon, never a user conversation or unreleased story.
The examples use a future UTC date. Keep drafts outside the repository.

### Operator-led Codex batch

Use the existing independently signed-in operator session on a trusted machine.
Make a prompt for each date. Review the source before giving it to Codex, then
save just the resulting paragraph as a text file. A bot never invokes Codex.

~~~sh
node lore-draft.mjs prompt 2026-12-24 ~/public-pier.txt
node lore-draft.mjs import 2026-12-24 ~/pier-paragraph.txt > ~/pier-draft.json
~~~

### Optional local draft

For a local draft use the same installed Qwen model and a loopback-only Ollama
server with cloud features disabled. This command can run once in an existing
off-peak job with no credentials. Never schedule approval. If capacity is tight
skip this step and use the manual batch. The Worker always has the usual welcome.

~~~sh
node lore-draft.mjs local 2026-12-24 ~/public-pier.txt > ~/pier-draft.json
~~~

### Review and publish

Read the draft and check the date, voice, continuity, originality and faction
roles against published canon. The Final Fork stays unresolved. Discard any
sensitive details. The digest ties the operator's review to the exact text and
date. Access to Worker configuration remains the publication authority.

~~~sh
node lore-draft.mjs approve - ~/pier-draft.json REVIEWED_DIGEST > ~/calendar.json
node lore-draft.mjs approve ~/calendar.json ~/second-draft.json SECOND_REVIEWED_DIGEST > ~/next.json
~~~

For a later approved release, use the complete reviewed JSON as the optional
plain-text Worker variable `TELEGRAM_APPROVED_LORE`. Use a single calendar of
up to 31 UTC dates and 550 characters per entry. Duplicate passages in that
calendar are rejected. Check against earlier calendars manually. An absent,
invalid or undated calendar keeps the normal welcome. Unset that variable to
roll back. There is no additional cron, separate delivery channel or automatic
retry of a delivery with an unknown outcome. The existing cron has no durable
deduplication across repeat invocations.

Run `node --test lore.test.mjs` locally. All Telegram, portrait and Ollama
requests in the tests use fixtures.
