# Devpost submission packet

## Entry

**Project name** — Chain of Custody · The 02:16 Transfer

**Track** — Track 2, Voice-First NPC

**Tagline** — Call the witness. Catch the contradiction.

**Description**

You have two records for the same crate and a witness who swears the seal never changed. Open the transfer sheet and call Mara Venn. Ask what she remembers, interrupt to follow a lead, and confront her with the scanner entry. The next clue depends on what you establish in the interview.

Twilio Conversation Relay carries the live phone call, transcribes the caller, voices Mara's responses with ElevenLabs v4 Turbo, and handles interruptions. A language model interprets free-form questions. A case engine chooses what Mara can say based on the evidence raised so far, so the truth stays consistent across interviews.

**What we built during the hackathon**

The original Chain of Custody game explored real-phone investigations. For this entry we created a standalone case with a new witness and transfer sheet, a public-facing evidence desk, and a dedicated Conversation Relay service. The interview engine tracks what the caller has raised and changes what the witness will admit. This case can run from its own repository.

**Built with** — Twilio Programmable Voice, Twilio Conversation Relay, Node.js, OpenAI, HTML/CSS/JavaScript.

## Submission links

- [Live evidence desk](https://witness.chainofcustody.party/)
- Dial **+1 (205) 537-2361** from any regular phone that can reach a US number.
- [Public source repository](https://github.com/newtro/ChainOfCustodyWitness)
- [Public demo video](https://www.youtube.com/watch?v=TGVFX3xDbb8) (1:04)

## Live verification and judge instructions

1. Open the hosted evidence desk. Dial the number shown there from a regular phone.
2. Ask, “When did you sign the transfer?” Listen for the time and the west window.
3. Ask, “Which seal was on the crate?” Listen for the original seal number.
4. Ask, “Then why does the intake scanner show six four one eight?” Listen for her admission.
5. Ask, “Where can I verify that?” Listen for the seal dispenser lead.
6. On a second call, try a natural interruption and a paraphrased follow-up. Confirm the previous answer stops, the follow-up is heard, and the new call begins with a fresh interview.

The first real call should also check conversational latency, the transcription of both seal numbers, and termination at the configured call limit. If the number will be used from abroad, test from a separate calling account that has no relationship to the Twilio project.

## Video capture plan

Target length is 1 minute 40 seconds. Use a real handset on speaker, an ordinary inbound call and a screen capture of the evidence desk. Capture the call with the demonstrator's consent and use the live spoken responses in the edit. Add captions for the two seal numbers.

| Time | Picture and sound |
| --- | --- |
| 0:00–0:12 | Open on the desk beside the handset. Dial and hear Mara's opening claim. |
| 0:12–0:35 | Ask about the transfer. Interrupt with a follow-up about the seal. Show the call continuing. |
| 0:35–1:04 | Bring the transfer sheet into view. Read the scanner entry to Mara, then let her answer play. |
| 1:04–1:23 | Ask where to verify the admission. Leave room for the dispenser-log clue. |
| 1:23–1:40 | Show the case title and a short diagram of the call, Conversation Relay and the authored case engine. |

## Before submitting

- [x] Publish this standalone repository under the MIT license with its source, assets and setup instructions.
- [x] Configure a judge-accessible host and dedicated inbound number and verify the real call. Admissions are configured through February 16, 2027.
- [x] Publish the captioned video with the recording of a production Twilio call.
- [x] Add the public repository URL, hosted demo URL, dedicated phone number, and public YouTube URL to Devpost.
- [ ] Submit in Track 2 by January 25, 2027 at 8 p.m. Eastern.

[Official Hackathon Rules](https://twilio.devpost.com/rules)
