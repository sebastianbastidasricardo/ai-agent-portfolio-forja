# AI Agent for My Portfolio

The AI agent that answers visitors on my portfolio, [sebastianbastidas.pages.dev](https://sebastianbastidas.pages.dev). It tells recruiters and clients about my projects, skills and availability, and books interviews straight into my calendar.

Built by **Sebastian Bastidas Ricardo** with [Forja](https://forjabots.com).

## What it does

- Answers questions about my profile, projects, certifications and tech stack, using only verified information. If something isn't in my documents, it says so instead of guessing.
- Replies in the visitor's language: English, Spanish or Portuguese, even when they switch mid-conversation.
- Books 30-minute interviews on Cal.com: it checks real availability, confirms name, email and time, and sends back the Google Meet link.
- Saves the contact of people who prefer to be reached later.
- Notifies me on Telegram about new interviews and contacts, and lets me jump into any live conversation from the admin panel. The agent pauses only in that conversation.

## How it works

```
Portfolio chat (React)  →  Cloudflare Worker  →  Gemini (OpenAI as fallback)
                                 │
                                 ├─ D1: conversations, leads, settings
                                 ├─ Cal.com API: availability and bookings
                                 └─ Telegram: notifications to me
```

1. The portfolio chat sends each message to the Worker and polls for the reply.
2. A Durable Object keeps each conversation separate, so many visitors can chat at once.
3. The model receives my profile documents and a set of rules: answer only from verified data, keep replies short, and follow a fixed booking flow.
4. A verifier checks replies with numbers or claims before they are sent, to block invented facts.
5. Custom tools (`member/tools.local.ts`) handle availability, booking and contact capture.

## Stack

TypeScript, Hono, Cloudflare Workers, Durable Objects, D1, Vercel AI SDK, Google Gemini, OpenAI, Cal.com API and Telegram Bot API.

## My customizations

- `member/tools.local.ts`: booking flow with confirmation lock, duplicate protection and Google Meet link.
- `member/idioma.local.ts`: per-message language detection so replies always match the visitor's language.
- `member/ajustes-instrucciones.md`: behavior rules for accuracy, tone and booking.
- `member/subir-contenido.ts`: uploads instructions and profile content to the live agent.

## Running it

Secrets (API keys, Cal.com, Telegram, panel password) are stored with `wrangler secret put` and are never in this repository.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm run deploy
```

## License

Based on the Forja template, released under the Apache 2.0 license. See [LICENSE](LICENSE).
