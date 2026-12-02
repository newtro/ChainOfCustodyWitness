export const openingClaim = "Mara Venn speaking. I signed the transfer. Same seal when I handed it over.";
export const opening = `This is a fictional AI witness. Please keep personal details out. ${openingClaim}`;

const replies = {
  timeline: [
    "Two sixteen, at the west window. That's when it left my hands.",
    "Two sixteen. That's my signature on the line. I can tell you when I signed, and I can tell you what was on the crate."
  ],
  seal: [
    "Six one four eight. I wrote it down myself. Pretty sure that's what came off the truck.",
    "Six one four eight. The number on my line is the one I'm standing by."
  ],
  record: [
    "My line is the handwritten one. The scanner entry is separate. Which part are you asking about?",
    "The scanner is a separate entry. Read me what it says and I'll tell you what I can."
  ],
  motive: [
    "I was the duty clerk. My job was to get the shipment through intake. Ask me about the handoff.",
    "I was responsible for the handoff. You're asking me to explain a record. Which line are you looking at?"
  ],
  contents: [
    "It was a sealed transit crate. The sheet tracks the crate and seal. It doesn't list the contents.",
    "I can't identify the contents from that sheet. I can answer for the handoff."
  ],
  denial: [
    "I stand by the number I wrote. If the scanner shows something else, read me the entry.",
    "Tell me exactly what the scanner says. I can't respond to a guess."
  ],
  unknown: [
    "Ask me something about the crate, the seal, or the transfer sheet.",
    "I can answer for the handoff. What do you want to know about it?"
  ],
  admitted: [
    "Okay. Listen, the original tab snapped when I moved the crate. I put six four one eight on it at the west window. I wrote the old number down anyway. I shouldn't have done that.",
    "The tab on six one four eight snapped. I replaced it with six four one eight and kept the old number on my line."
  ],
  evidence: [
    "Check the west window seal dispenser log. It should show six four one eight issued to my badge. That's where I'd start.",
    "The seal dispenser at the west window keeps its own issue log. You'll find six four one eight under my badge."
  ],
  reason: [
    "If I logged a broken seal, the crate would have gone into quarantine. I was already behind and I wanted it off my shift.",
    "Logging the break meant quarantine and a second clerk. I took a shortcut. That's on me."
  ]
};

export const intents = ["timeline", "seal", "record", "motive", "contents", "challenge", "next", "repeat", "unknown"];

export const freshInterview = () => ({
  admitted: false,
  scanMentioned: false,
  heard: opening,
  lastIntent: "unknown",
  counts: {},
  recent: []
});

const transcribedSeal = /\b(?:6[\s-]*4[\s-]*1[\s-]*8|six[\s,-]+(?:four|4)[\s,-]+(?:one|1)[\s,-]+(?:eight|8))\b/i;
const scanner = /\b(?:scan(?:ner|ned)?|machine|barcode|intake (?:entry|record)|printed (?:line|entry)|receiving (?:entry|record))\b/i;
const scanTime = /\b0?2[\s:.\-]+14\b|\btwo[\s-]+fourteen\b/i;

export function localIntent(text, previous = "unknown") {
  if (transcribedSeal.test(text) || /\b(?:changed|replaced|swapped|different seal|lied|contradiction)\b/i.test(text)) return "challenge";
  if (/\b(?:repeat|say that again|pardon)\b/i.test(text)) return "repeat";
  if (/\b(?:prove|verify|look next|where.*check|dispenser|back.*up)\b/i.test(text)) return "next";
  if (/\b(?:why|motive|responsible|who are you|your job)\b/i.test(text)) return "motive";
  if (scanner.test(text) || /\b(?:sheet|record|log|paperwork)\b/i.test(text)) return "record";
  if (/\b(?:contents|inside|in the crate|in the box)\b/i.test(text)) return "contents";
  if (/\b(?:when|time|where|window|timeline)\b/i.test(text)) return "timeline";
  if (/\b(?:seal|number|same one|same thing)\b/i.test(text)) return "seal";
  if (/^(?:and|what about|how so)\b/i.test(text)) return previous;
  return "unknown";
}

export function nextTurn(state, text, intent) {
  const hasNewSeal = transcribedSeal.test(text);
  const hasScan = scanner.test(text) || scanTime.test(text);
  const contradicts = hasNewSeal && (hasScan || state.scanMentioned);
  const admitted = state.admitted || contradicts;
  const previousTopic = state.lastIntent;
  let topic = intent;

  if (intent === "repeat") topic = previousTopic;
  if (topic === "challenge") topic = admitted ? "admitted" : "denial";
  if (topic === "next") topic = admitted ? "evidence" : "record";
  if (state.admitted && (topic === "seal" || topic === "denial")) topic = "admitted";
  if (state.admitted && topic === "motive") topic = "reason";
  if (contradicts && !state.admitted) topic = "admitted";
  if (!replies[topic]) topic = "unknown";

  const index = state.counts[topic] ?? 0;
  const witness = replies[topic][index % replies[topic].length];
  return {
    witness,
    state: {
      admitted,
      scanMentioned: state.scanMentioned || hasScan,
      heard: witness,
      lastIntent: topic,
      counts: {...state.counts, [topic]: index + 1},
      recent: [...state.recent, {question: text, answer: witness}].slice(-3)
    }
  };
}

export function publicTurn(state, text) {
  const {witness, state: following} = nextTurn(state, text, localIntent(text, state.lastIntent));
  return {witness, state: following};
}
