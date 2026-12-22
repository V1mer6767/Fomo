# Trade Info

Market-intelligence dashboard built around one idea: **News → Affected assets → Possible impact**.
Next.js 15 (App Router) · React 19 · TypeScript · Tailwind · Recharts. No trades, no brokerage, no price predictions.

## Run locally
```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests (analysis engine, parsers)
npm run build
```

## Deploy (Vercel, free)
1. Push this folder to a GitHub repo. 2. Vercel → *Add New Project* → import it → Deploy (no settings needed).
Optional env vars (server-side only, never sent to the browser): `FRED_API_KEY`, `NEWSAPI_KEY` — see `.env.example`.

## Data sources (all keyless by default)
| Data | Provider | Notes |
|---|---|---|
| Crypto prices, market cap, volume, history | CoinGecko public API | rate-limited; free history ≈ 1 year |
| Forex | ExchangeRate-API (open) + ECB via Frankfurter | daily/delayed — labelled |
| Gold, oil, indices | Yahoo Finance chart API (fallback: Stooq CSV) | end-of-day, delayed — labelled |
| News | BBC, CNBC, Al Jazeera, Guardian, CoinDesk, Cointelegraph, Fed, ECB RSS + GDELT (+ NewsAPI if key set) | cached 2–10 min |
| Calendar | Curated official central-bank schedules + Forex Factory weekly JSON | no events are invented |

All providers live in `lib/providers/*` behind server `/api/*` routes with in-memory TTL cache, stale-on-error, and throttling. Add a provider by returning the same shapes (`Quote`, `RawItem`, `CalEvent`).
If every provider fails, the UI shows a clearly marked **DEMO** banner; demo values are placeholders, never presented as real.

## How analysis works (no AI key needed)
`lib/analysis/` — transparent rules, not a black box:
- classify category/country, score importance, detect duplicates (title-token similarity) and group reports of the same event;
- status: *confirmed* (official source or ≥2 distinct sources), *developing*, *unverified* (single source with hedging words);
- `rules.ts` maps events to assets with mechanism, direct/indirect, direction (positive/negative/**mixed/uncertain**), alternative outcomes, factors, what to monitor. Most rules deliberately return *mixed/uncertain*.
- `AnalysisProvider` interface in `engine.ts` lets you plug in an LLM later without touching the UI.

## Safety principles implemented
No trade execution; portfolio is virtual and labelled SIMULATED. Impacts are scenarios, not forecasts. Historical reactions are computed from real daily closes and carry a correlation≠causation disclaimer. Delayed data is labelled; sources are always shown.

## Accounts (Supabase)

Without Supabase the app runs in **local mode** (data in this browser's localStorage, no login). With Supabase configured, every page requires sign-in and each user's data lives in PostgreSQL, protected by Row Level Security.

Setup:
1. Create a project at supabase.com.
2. SQL Editor → paste and run `supabase/schema.sql` (tables, RLS policies, new-user trigger).
3. Authentication → URL Configuration: set **Site URL** to your Vercel URL and add `https://YOUR-DOMAIN/auth/callback` (and `http://localhost:3000/auth/callback` for dev) to **Redirect URLs**.
4. Authentication → Providers → Email: keep "Confirm email" on for email verification (customise the templates if you like).
5. Optional Google: Providers → Google (client id/secret from Google Cloud), then set `NEXT_PUBLIC_GOOGLE_AUTH=true`.
6. Vercel → Settings → Environment Variables (then **redeploy**, `NEXT_PUBLIC_*` are baked in at build time):
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Project Settings → API)
   - `SUPABASE_SERVICE_ROLE_KEY` — server only, never prefix with `NEXT_PUBLIC`; needed only for "Delete account".

Per-user data: profile (name/avatar), crypto/forex watchlist, favorites, saved news, saved AI analyses, virtual portfolio (+ trades and history), alerts (+ log), theme and dashboard preferences. Tables: `profiles, user_preferences, watchlists, saved_news, saved_analyses, virtual_portfolios, portfolio_assets, portfolio_trades, portfolio_history, user_alerts, alert_log`.

Security: passwords are handled and hashed by Supabase Auth; the browser only holds the public anon key; routes are protected by middleware and RLS (`user_id = auth.uid()`); redirects are validated; account deletion runs server-side after re-authentication and a typed `DELETE` confirmation.

## AI Analyst & autonomous news monitor

Needs accounts (above). Pieces: **AI Analyst** (`/analyst`), **Monitored Events** (`/monitor`), **Notifications** (bell), **Daily Briefing** (`/briefing`), preferences in Settings → News monitoring.

Setup:
1. Supabase → SQL Editor → run `supabase/ai_schema.sql` (after `schema.sql`; do not re-run `schema.sql` afterwards).
2. Vercel env vars (then redeploy):
   - `CRON_SECRET` — any random string ≥ 16 chars (protects the cron endpoints).
   - `ANTHROPIC_API_KEY` — from console.anthropic.com (server only). Without it the analyst and monitor still work in **rule-based mode** and say so.
   - Optional: `FRED_API_KEY` (US macro data), `ANTHROPIC_CHAT_MODEL`, `ANTHROPIC_FAST_MODEL`, `AI_DAILY_LIMIT` (questions/user/day, default 30), `AI_MAX_ANALYSES_PER_RUN` (default 4), `AI_MAX_ANALYSES_PER_DAY` (default 60).
3. Scheduler. Vercel Hobby cron runs at most once a day (`vercel.json` already has a daily fallback). For every-20-minute monitoring use the included GitHub Action `.github/workflows/monitor.yml`: repo → Settings → Secrets and variables → Actions → add `SITE_URL` (e.g. `https://your-app.vercel.app`) and `CRON_SECRET` (same value as in Vercel). Run it once via Actions → News monitor → Run workflow.

How it works: cron → `/api/cron/ingest` collects RSS/GDELT news → normalises, de-duplicates and groups articles into events → matches them to events already stored (no duplicates/alerts) → scores importance (critical/high/medium/low from source reliability, significance, affected assets, geography, confirmation, freshness — *not* predicted volatility) → maps related assets → Claude analyses only high/critical events (capped per run/day) → stores everything in Supabase → creates one in-app notification per matching user per event. `/api/cron/briefing` writes each user's daily briefing.

Reliability: retrieved articles are treated as untrusted data (prompt-injection safe); sources, links and timestamps are always shown; unconfirmed reports are labelled; impacts are "potential", never predictions; no trades are executed. Costs: with Haiku-class analysis of ≤4 events per run and Sonnet for chat, expect low single-digit USD/month for light use; the limits above cap it.

## Known limitations
- Developed in a sandbox with no outbound access to the data providers: parsers and pipeline are unit-tested and the UI was exercised with mocked responses, but **live-provider behaviour should be verified after the first deploy** (some providers change endpoints or block cloud IPs).
- Rule-based analysis is keyword-driven and can miss context; it never reads full articles.
- FOMC decision list and 2026 central-bank dates are curated from memory of official calendars — verify against the linked sources. BTC reaction history before ~1 year ago is unavailable on the free tier.
- Alerts only run while the app is open (no background push).

## Telegram agent

A news-analyst agent you talk to in Telegram ("what's the most important news today?", `/top`, `/crypto`, `/forex`, `/week`) plus a morning digest at 08:00 Kyiv. It runs on Vercel (webhook), so it works with your PC off.

How it works: `/api/telegram` (webhook) → `lib/agent/run.ts` runs a Claude tool-use loop. The model itself decides which tools to call: `get_top_events`, `get_event_details`, `get_quotes`, `get_calendar` (`lib/agent/tools.ts`, read-only, data from the monitor's Supabase tables + the existing providers). Tool results are treated as untrusted data; the answer is sanitized to Telegram's HTML subset.

Model, in order of priority: `ANTHROPIC_API_KEY` (Claude) → `GEMINI_API_KEY` (free key from aistudio.google.com, via Gemini's OpenAI-compatible endpoint) → `GROQ_API_KEY` → any OpenAI-compatible API (`OPENAI_COMPAT_BASE_URL` + `OPENAI_COMPAT_API_KEY` + `AGENT_MODEL`). `AGENT_MODEL` overrides the default model (`gemini-flash-latest` / `llama-3.3-70b-versatile`). If a model is overloaded (503), rate-limited (429) or unknown, the agent falls back along the chain: Gemini `AGENT_MODEL` → `AGENT_FALLBACK_MODELS` (default `gemini-flash-lite-latest`) → Groq (`GROQ_API_KEY`, `GROQ_MODEL`) → generic compat, and notes in the reply which model answered. With no key at all it answers with the rule-based top events. Note: Gemini/Groq keys power only the Telegram agent; the monitor and site chat stay on Claude-or-rules. On the Gemini free tier Google may use prompts for product improvement — fine for public news, don't send private data.

Setup:
1. Telegram → @BotFather → `/newbot` → copy the token.
2. Vercel env vars (then redeploy): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (random, 16+ chars, letters/digits/`_-` only). `SUPABASE_SERVICE_ROLE_KEY` and `ai_schema.sql` from the section above are required.
3. Register the webhook once (in a browser or terminal):
   `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-app>.vercel.app/api/telegram&secret_token=<TELEGRAM_WEBHOOK_SECRET>&allowed_updates=["message"]`
4. Write `/start` to your bot. It replies with your chat id. Put it in `TELEGRAM_ALLOWED_CHAT_IDS` (comma-separated for several) and redeploy. From then on only those chats get answers.
5. Morning digest: the GitHub Action already calls `/api/cron/agent-digest` at 06:00 UTC (same `SITE_URL` / `CRON_SECRET` secrets).

Limits: `AGENT_DAILY_LIMIT` requests/day (default 40), max 6 tool steps and `AGENT_TIME_BUDGET_MS` (default 150 s; the route has `maxDuration = 300`, the Hobby + Fluid compute maximum) per question, model `ANTHROPIC_AGENT_MODEL` (defaults to the fast Haiku-class model). Each run is logged in `monitoring_jobs` (job `telegram_agent`) with tools used and token usage.

## Trading Simulator (Bar Replay)
`/simulator` — replay real historical candles bar by bar and trade with virtual money (no real orders). Journal at `/simulator/journal`, statistics at `/simulator/stats`.
- Data: Binance public market data (crypto, USDT) and Yahoo Finance (forex, gold/silver/oil/gas futures, indices) via `/api/sim/candles`. Candles are UTC; incomplete candles are dropped.
- Engine (`lib/sim/engine.ts`): isolated margin, fee 0.05%/side, market/limit/stop orders, SL/TP, liquidation; same-candle SL+TP is resolved as SL (conservative). Covered by unit tests (`npm test`).
- Persistence: localStorage always; Supabase when signed in. **Run `supabase/sim_schema.sql` once in the Supabase SQL editor.** The server (`/api/sim/sync`) re-verifies PnL, fees and balance and rejects tampered sessions.
- Limitation: the replay prefetches future candles in chunks; the UI never shows them, but they are visible in the browser network tab.
