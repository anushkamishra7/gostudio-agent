# Studio, an AI creative agent

A chat web app where you describe what you want and an agent built on the **fal Agent SDK**
creates or edits images and videos. The agent plans visibly, asks questions when it needs to,
runs the generations, and shows results in the thread.

## Architecture

![Studio architecture: browser, Next.js server, fal, Sarvam and Turso](docs/architecture.png)

The diagram's source is [`docs/architecture.excalidraw`](docs/architecture.excalidraw); open it at
[excalidraw.com](https://excalidraw.com) to edit.

Live app: https://gostudio-agent.vercel.app

## Run it

```bash
npm install
cp .env.example .env.local     # then put your fal key in FAL_KEY
npm run dev                    # http://localhost:3000 (studio at /studio)
```

No credits? Try the interface with a simulated agent (clearly labelled "Demo" in the UI):

```bash
FAL_MODE=demo npm run dev
```

`npm run setkey` is a prompt that saves your key to `.env.local` (input hidden) and checks it
against fal immediately.

## Pages

- `/` is the front page: one alpine photograph, one sentence, sign up or try it as a guest.
- `/signup` and `/login` create an account or sign in (email and password, hashed with scrypt).
- `/studio` is the chat app. It works without an account; signing up keeps the chats you
  already made, and logging in on another browser brings them back.

## Voice translator

Tap the mic in the message box, speak in any Indian language (or English), tap again. Studio shows what
it heard, and puts the English translation in the box, ready to send. It uses Sarvam's speech models
(`saarika` to transcribe, `saaras` to translate) through `/api/voice`; the key stays on the server.

- Set `SARVAM_API_KEY` in `.env.local`. Without it the mic is hidden.
- The browser records, resamples to 16 kHz mono WAV, and uploads about 30 s at most.
- Each translation counts against a daily per-browser cap, `LIMIT_SESSION_DAILY_VOICE` (default 40).

## What it does

- **Agentic thread.** Each turn shows the agent's plan, live progress per generation, then
  the results. A Stop button cancels the work on fal, not just the stream.
- **Questions as choices.** Clarifying questions arrive as tappable options. Approvals
  (for example before an expensive video run) show the cost up front.
- **Results feed back into the chat.** Every result has Edit, Variations, Animate and
  Download. Edit attaches that exact result to your next message (`fal.input_artifact`).
- **Attachments.** Upload photos, videos and files (paste or drag-drop works), or add a
  link. Uploads go to fal storage so the agent can reach them.
- **History and Library.** Past chats reopen from the sidebar; the Library gathers every
  generation across chats with an image/video filter.
- **Quality tiers that control cost.** Draft, Standard and Best pin the text-to-image model
  through `fal.generation_settings_overrides`, so the agent no longer defaults to the priciest
  model. Prices are fal's published per-image figures: Draft is FLUX Schnell (~$0.003),
  Standard is Nano Banana ($0.04), Best is Nano Banana 2 ($0.08). The picker shows the price
  and every result says which model made it. Editing has no model setting in the SDK, so the
  tier's edit model is requested in words (Nano Banana Edit at $0.04 for Draft and Standard).
  Measured with the real agent: a Draft image took 11s against 24 to 28s on the default, and a
  refused first model attempt no longer happens.
- **Asks before it spends.** For a short, vague prompt ("Coffee shop poster") the agent first
  asks a few questions as tappable options with a free-text escape, then generates from the
  answers. The SDK's own `on_ambiguity` setting did not trigger this on its own, so the route
  adds an instruction for thin prompts. An "Ask first" switch turns it off.
- **Several options, then pick one.** Choose 1, 2 or 4 options per request. Each result shows
  "Use this"; choosing one records the pick on fal (`selectFinalArtifacts`) and unlocks Edit,
  Variations and "Make it Best", which re-renders only the chosen image at the top tier.
- **Cost guard.** Requests that could be expensive (several options, or the Best tier) ask for
  approval first, showing the agent's own estimate. This also catches the agent drifting to a
  pricier model than the one pinned, which it does for text-heavy images such as logos.
- **Phone friendly.** Works from 375px wide; the sidebar becomes a drawer.
- **Honest errors.** fal errors are turned into plain language with a retry, for example
  a locked account or a rejected key.

## How it is built

```
Browser (Next.js, client)       API routes (server: hold the key,       fal
  chat UI                       enforce sessions, limits, validation)
  history cache (localStorage)  /api/session   cookie, budget left, who is signed in
        │                       /api/chat      agent.stream()      ──►  Agent SDK (alpha)
        │                       /api/answer    responses.answer()
        ▼                       /api/select    selectFinalArtifacts
  server history  ◄──────────►  /api/threads   saved conversations
  saved results   ◄──────────►  /api/media     copies of results        ──► fal storage
                                /api/upload    attachments
                                /api/voice     speech to English text (Sarvam)
                                /api/auth/*    signup, login (lockout after 10 misses), logout
                                     │
                                     ▼
                                libSQL database (local file, or Turso on a host)
```

### Backend

- **Sessions.** No login. Each browser gets a random id in a signed, HttpOnly cookie
  (`studio_sid`); a forged or altered cookie is refused. The id scopes history, saved images
  and usage limits to that browser, so one visitor can never read or overwrite another's.
- **Usage limits** protect the shared fal credit, enforced on the server before anything is
  sent to fal: per visitor per minute, per visitor per day (requests, uploads and USD), and a
  global daily USD cap, plus a master switch (`GENERATION_DISABLED=1`). A request is charged at
  least $0.04 per image even on Draft, because the agent can drift to a pricier model. Budgets
  reset at midnight UTC and the header shows what is left. Defaults are in `.env.example`.
- **Server-side history.** Conversations are saved to the database and merged with the
  browser's local copy on load, so a reviewer on another device (same cookie) or a cleared
  browser still sees past chats.
- **Saved results.** fal's result links expire, so each finished image is copied into the
  database and the chat points at the copy. The server only downloads from fal's own media
  hosts (https, no credentials, no redirects, size-capped), and serves copies only to their
  owner, as raster images or video (never SVG).
- **Validation.** Every request body is size-limited and shape-checked before it reaches fal or
  the database (message length, attachment count and type, option values, upload type and size).
- **Streaming relay.** fal keeps its stream open while a cost approval is pending; the relay
  closes the browser connection itself at that point so the page stays responsive.
- **Tests.** `npm test` runs 33 tests (limits against a real in-memory database including
  concurrent requests, session signing, validation, media safety rules).

### Frontend notes

- Snapshots from the SDK are complete states, so the UI replaces what it shows each time.
- `src/lib/snapshot.ts` derives plan, operations, artifacts and pending questions from the
  plain `output` array.
- `src/lib/demo.ts` emits the same snapshot shapes as the real SDK for demo mode.

### Hosting

Set `FAL_KEY` as a server-side environment variable, `SESSION_SECRET` to a long random value,
and point `DATABASE_URL` / `DATABASE_AUTH_TOKEN` at a Turso database (a host without a
persistent disk cannot use the local file). Streaming requests can run for up to a minute, so
the host must allow long-running functions (the routes ask for up to 300 seconds).

## Versions

- **Version 1 (this build): images.** Text-to-image and image editing. The key issued for this
  assignment allows eight models: `fal-ai/flux/schnell`, `fal-ai/flux/dev`,
  `fal-ai/nano-banana`, `fal-ai/nano-banana-2`, `openai/gpt-image-2` for generation and
  `fal-ai/nano-banana/edit`, `fal-ai/nano-banana-2/edit`, `openai/gpt-image-2/edit` for
  editing. The agent only sees models the key can call.
- **Version 2: video.** The interface already supports video results, the "Animate" action and
  an approval step that states the cost before a video runs. It is switched off for the real
  agent (the key has no video models) and can be enabled with `FAL_VIDEO=1` once a key allows
  it. Demo mode shows it with a placeholder clip.

## Status and limits

- The Agent SDK is **alpha** (`@fal-ai/client@1.11.0-alpha.4`, pinned).
- Not yet run against live credit: "Make it Best" (a Best-tier re-render with its approval)
  and the 4-option approval path. Everything else above was exercised with real runs.
- Nano Banana 3 Edit (`google/nano-banana-3/edit`) exists on fal but the issued key is refused
  ("does not have access to model"), and fal lists its price only as "1 unit". Set
  `FAL_EDIT_MODEL=google/nano-banana-3/edit` to use it for every edit once the key allows it.
- The agent's replies are model output: it sometimes repeats an earlier sentence, and the
  steering instructions (ask first, options, allowed models) are requests in words, not
  guarantees.
- Credit on the issued key is limited, so Variations makes two images, not three, and the
  chat header shows a running cost.
- Not built: user accounts (history follows the browser's cookie, so clearing cookies loses
  access to saved chats), billing, and automatic clean-up of old saved images (there is a
  per-visitor cap instead).
- Not yet run against a hosted database or a deployed host; local runs use the file database.
- Keep the key in `.env.local` (gitignored) or a server-side environment variable on the
  host. It is only ever read by the API routes.
