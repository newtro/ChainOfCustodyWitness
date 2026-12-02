# Chain of Custody · The 02:16 Transfer

Mara Venn says the crate left her hands with its original seal. Read the transfer sheet, call her, and see what happens when you bring up the intake scanner.

This standalone fictional case was created for the Twilio Voice AI Hackathon, Track 2 (Voice-First NPC). The original Chain of Custody game established the real-phone investigation format. This entry has a new witness, case, evidence desk, conversation engine and Twilio Conversation Relay integration.

## Play locally

Install Node.js 22 or later and run:

```sh
npm ci
npm test
npm start
```

Open [the witness desk](http://127.0.0.1:3000). The local practice interview runs in your browser and needs no accounts or API keys. Start by asking when Mara signed the sheet. Then compare her account to the evidence and ask how to verify what she tells you.

## Run with a phone

1. Use a dedicated inbound voice number in a Twilio project with Conversation Relay enabled and its terms accepted. Twilio's hackathon rules say Conversation Relay is unavailable on trial accounts.
2. Deploy the app as a persistent Node.js service behind an HTTPS endpoint that supports WebSocket upgrades. Install with `npm ci --omit=dev` and run `npm start`. Set the values below in the deployment's secret/configuration store, or copy `.env.example` to `.env` for a tunnel-assisted smoke test.
3. Set `PUBLIC_ORIGIN` to the HTTPS origin without a trailing slash, `TWILIO_PHONE_NUMBER` to the dedicated number in E.164 format, `TWILIO_AUTH_TOKEN` to the matching Twilio project's auth token, and `OPENAI_API_KEY` to the project's model API key. `OPENAI_MODEL` defaults to `gpt-5.4-mini`. `PORT` defaults to 3000.
4. Configure the number's incoming voice webhook as **POST** to `PUBLIC_ORIGIN/twilio/voice`. The returned TwiML connects to the same host at `wss://…/twilio/relay`. Keep the paths and public hostname intact across the proxy. `GET /health` can be used by the host for health checks.
5. Open the public desk from another device and verify its phone link. Dial from an ordinary phone and follow the live verification script in [the submission packet](submission/devpost.md).

[Conversation Relay onboarding](https://www.twilio.com/docs/voice/conversationrelay/onboarding) · [Twilio voice pricing](https://www.twilio.com/en-us/voice/pricing/us) · [OpenAI model pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini)

## How it works

```mermaid
flowchart LR
    A[Caller] <-->|Phone audio| B[Twilio Conversation Relay]
    B <-->|Signed WebSocket: speech and reply text| C[Interview server]
    C -->|Recent context and question| D[Intent classifier]
    D -->|Allowed topic| C
    C <-->|Evidence gate and authored dialogue| E[Per-call case state]
```

The model classifies what the caller is asking. The case engine decides what Mara can reveal and provides authored dialogue. Conversation Relay transcribes the caller, voices Mara's answers with ElevenLabs Talia on v4 Turbo, and reports interruptions. The server cancels superseded work. A provider timeout falls back to a local classifier so the call can continue.

The app keeps interview state in memory, discards it when the call ends, and does not record calls or log transcripts. Twilio and the configured speech providers process the call audio. The configured model provider receives the question and recent turn context. Calls are bounded to five minutes and 24 finalized prompts each, with up to four simultaneous sessions.

Set `WITNESS_BIND_HOST=127.0.0.1` for a local HTTPS reverse proxy. To bound a public event's call usage, set `WITNESS_RELAY_CALL_LIMIT` and `WITNESS_RELAY_LEDGER` together. Run one service instance with the ledger on persistent, writable storage. The ledger stores only admitted Twilio call IDs, so webhook retries and service restarts do not consume extra slots. `WITNESS_RELAY_UNTIL` optionally closes admissions at an ISO timestamp.
