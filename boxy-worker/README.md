# Boxy backend (Cloudflare Worker)

Sits between the portfolio site and Claude so the API key never reaches the browser.

```
hsanny.github.io (Boxy) ──POST /chat──▶ Cloudflare Worker ──▶ Claude (Haiku)
                                            │
                                            ├─▶ D1 database: every question + answer
                                            └─▶ Telegram: ping on a new visitor's first question
```

- Answers only from the facts in `assets/boxy.js` (copied into `src/facts.js` by `npm run sync-facts`).
- Greetings, contact details and private topics (salary, visa…) are answered in the browser and never sent.
- Limits: 20 questions per visitor per hour, 300 per day for the whole site (edit in `wrangler.toml`).
- Only `https://hsanny.github.io` (and `localhost:8000` for testing) can call it.
- If the Worker is down or over its limit, Boxy falls back to its built-in keyword search.
- Logged per question: time, random session id, a salted daily hash of the IP (never the IP itself), country, page, question, answer, cited facts, tokens, latency, status.

## One-time setup (on your own computer)

You need Node.js 18+.

1. **Accounts and keys** (you create these yourself):
   - A free Cloudflare account: https://dash.cloudflare.com/sign-up
   - An Anthropic API key: https://console.anthropic.com → API keys. Add a small credit and **set a monthly spend limit** (Settings → Limits), e.g. US$5.
   - Optional Telegram bot: message @BotFather → `/newbot` → copy the token. Send your bot any message, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id`.

2. **Install and log in**
   ```bash
   cd boxy-worker
   npm install
   npx wrangler login
   ```

3. **Create the database**
   ```bash
   npx wrangler d1 create boxy
   ```
   Copy the `database_id` it prints into `wrangler.toml`, then:
   ```bash
   npm run db:init
   ```

4. **Add the secrets** (each command asks you to paste the value; nothing is saved in files)
   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler secret put IP_SALT            # any long random text
   npx wrangler secret put TELEGRAM_BOT_TOKEN # optional
   npx wrangler secret put TELEGRAM_CHAT_ID   # optional
   ```

5. **Deploy**
   ```bash
   npm run deploy
   ```
   It prints a URL like `https://boxy.<your-subdomain>.workers.dev`.

6. **Point the site at it.** In `index.html`, set
   ```html
   <script>window.BOXY_API = 'https://boxy.<your-subdomain>.workers.dev/chat';</script>
   ```
   then commit and push.

## Seeing who used it

Cloudflare dashboard → Storage & Databases → D1 → `boxy` → Console, or from the terminal:

```bash
# latest 20 questions
npx wrangler d1 execute boxy --remote --command "SELECT datetime(ts/1000,'unixepoch','+8 hours') AS sg_time, country, question, answer FROM interactions ORDER BY ts DESC LIMIT 20"

# visitors and questions per day
npx wrangler d1 execute boxy --remote --command "SELECT date(ts/1000,'unixepoch','+8 hours') AS day, COUNT(DISTINCT session) AS visitors, COUNT(*) AS questions FROM interactions WHERE status='ok' GROUP BY day ORDER BY day DESC"
```

## Changing things

- Edited the facts in `assets/boxy.js`? Run `npm run deploy` again (it re-syncs the facts first).
- Different model: change `MODEL` in `wrangler.toml` and redeploy.
- Local test without an API key: `npm run db:init:local`, then `npx wrangler dev --var MOCK_LLM:1`, and set `window.BOXY_API = 'http://localhost:8787/chat'` while serving the site on port 8000.
