import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {pathToFileURL} from "node:url";
import twilio from "twilio";
import {WebSocketServer, WebSocket} from "ws";
import {freshInterview, nextTurn, opening} from "./interview.js";
import {createClassifier} from "./model.js";
import {createAdmission} from "./admission.js";

const assets = new Map([
  ["/", ["text/html; charset=utf-8", "../public/index.html"]],
  ["/styles.css", ["text/css; charset=utf-8", "../public/styles.css"]],
  ["/desk.js", ["text/javascript; charset=utf-8", "../public/desk.js"]],
  ["/interview.js", ["text/javascript; charset=utf-8", "./interview.js"]]
].map(([route, [type, path]]) => [route, {type, body: readFileSync(new URL(path, import.meta.url))}]));

const voiceRoute = "/twilio/voice";
const relayRoute = "/twilio/relay";
const MAX_CALL_MS = 5 * 60 * 1000;
const MAX_TURNS = 24;
const MAX_CALLS = 4;

export function readConfig(env) {
  const origin = env.PUBLIC_ORIGIN;
  const token = env.TWILIO_AUTH_TOKEN;
  const phone = env.TWILIO_PHONE_NUMBER;
  const key = env.OPENAI_API_KEY;
  const voiceValues = [origin, token, phone, key];
  if (voiceValues.some(Boolean) && !voiceValues.every(Boolean)) throw new Error("Set all four voice configuration values");
  if (origin && (new URL(origin).origin !== origin || !origin.startsWith("https://"))) {
    throw new Error("PUBLIC_ORIGIN must be an HTTPS origin without a trailing slash");
  }
  if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("TWILIO_PHONE_NUMBER must use E.164 format");
  const limit = env.WITNESS_RELAY_CALL_LIMIT ? Number(env.WITNESS_RELAY_CALL_LIMIT) : undefined;
  const ledger = env.WITNESS_RELAY_LEDGER;
  const until = env.WITNESS_RELAY_UNTIL ? Date.parse(env.WITNESS_RELAY_UNTIL) : undefined;
  if (Boolean(ledger) !== Boolean(env.WITNESS_RELAY_CALL_LIMIT) ||
    (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1))) {
    throw new Error("Set a positive WITNESS_RELAY_CALL_LIMIT and WITNESS_RELAY_LEDGER together");
  }
  if (Number.isNaN(until)) throw new Error("WITNESS_RELAY_UNTIL must be an ISO timestamp");
  return {origin, token, phone, key, limit, ledger, until, model: env.OPENAI_MODEL || "gpt-5.4-mini"};
}

function send(response, status, type, body) {
  response.writeHead(status, {"content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff"});
  response.end(body);
}

async function form(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 16_384) throw new Error("Form too large");
    chunks.push(chunk);
  }
  const fields = Object.create(null);
  for (const [key, value] of new URLSearchParams(Buffer.concat(chunks).toString())) {
    if (fields[key] === undefined) fields[key] = value;
    else fields[key] = [].concat(fields[key], value);
  }
  return fields;
}

function voiceXml(url) {
  const response = new twilio.twiml.VoiceResponse();
  const connect = response.connect();
  connect.conversationRelay({
    url,
    welcomeGreeting: opening,
    welcomeGreetingInterruptible: "speech",
    interruptible: "speech",
    reportInputDuringAgentSpeech: "speech",
    transcriptionProvider: "Deepgram",
    speechModel: "nova-3-general",
    ttsProvider: "ElevenLabs",
    voice: "OZ0L6eISlOejga3XjDFt-v4_turbo",
    echoPromptFiltering: true,
    language: "en-US",
    speechTimeout: 650,
    hints: "Mara Venn,North Quay,seal,dispenser,6148,6418"
  });
  response.hangup();
  return response.toString();
}

function interviewSocket(socket, classify, maxCallMs) {
  let state = freshInterview();
  let started = false;
  let pending;
  let turns = 0;
  const speak = (body) => {
    if (socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(body));
    return true;
  };
  const timer = setTimeout(() => {
    speak({type: "end", handoffData: JSON.stringify({reason: "time-limit"})});
    socket.close();
  }, maxCallMs);
  socket.on("error", () => {});
  socket.on("close", () => {
    clearTimeout(timer);
    pending?.abort();
  });
  socket.on("message", async (buffer, binary) => {
    let event;
    try {
      if (binary) return socket.close(1003);
      event = JSON.parse(buffer.toString());
      if (!event || typeof event !== "object") return socket.close(1007);
    } catch {
      return socket.close(1007);
    }
    if (event.type === "setup") {
      if (started || !/^CA[a-f\d]{32}$/i.test(event.callSid) || event.connectionType === "reconnect") {
        speak({type: "end", handoffData: JSON.stringify({reason: "redial"})});
        return socket.close();
      }
      started = true;
      return;
    }
    if (!started) return socket.close(1008);
    if (event.type === "interrupt") {
      pending?.abort();
      const heard = typeof event.utteranceUntilInterrupt === "string" ? event.utteranceUntilInterrupt.slice(0, 500) : "";
      // Twilio reports the portion that played. Preserve the question for follow-ups.
      state.heard = heard;
      if (state.recent.length) state.recent.at(-1).answer = heard;
      return;
    }
    if (event.type !== "prompt" || event.last !== true || typeof event.voicePrompt !== "string") return;
    const question = event.voicePrompt.trim().slice(0, 500);
    if (!question) return;
    pending?.abort();
    if (++turns > MAX_TURNS) {
      speak({type: "end", handoffData: JSON.stringify({reason: "turn-limit"})});
      return socket.close();
    }
    const turn = new AbortController();
    pending = turn;
    try {
      const intent = await classify(question, state, turn.signal);
      if (turn.signal.aborted) return;
      const result = nextTurn(state, question, intent);
      if (speak({type: "text", token: result.witness, last: true})) state = result.state;
    } catch {
      if (!turn.signal.aborted) speak({type: "text", token: "Could you ask that again?", last: true});
    } finally {
      if (pending === turn) pending = undefined;
    }
  });
}

export function createApp(config, {
  maxCallMs = MAX_CALL_MS,
  classify = createClassifier({...config, onFallback: () => console.warn("Voice intent model unavailable; using local classifier")})
} = {}) {
  const admit = createAdmission(config);
  const publicConfig = JSON.stringify({phone: config.phone ?? null});
  const sockets = new WebSocketServer({noServer: true, maxPayload: 16_384});
  const server = createServer(async (request, response) => {
    const path = request.url?.split("?")[0];
    if (request.method === "GET" && path === "/config.json") return send(response, 200, "application/json", publicConfig);
    if (request.method === "GET" && path === "/health") return send(response, 200, "text/plain", "ok");
    if (request.method === "GET" && assets.has(path) && !(config.phone && path === "/interview.js")) {
      const {type, body} = assets.get(path);
      return send(response, 200, type, body);
    }
    if (request.method === "POST" && request.url === voiceRoute && config.origin) {
      try {
        const fields = await form(request);
        const signature = request.headers["x-twilio-signature"];
        if (typeof signature !== "string" || !twilio.validateRequest(config.token, signature, config.origin + voiceRoute, fields) ||
          fields.To !== config.phone) return send(response, 403, "text/plain", "Forbidden");
        if (!admit(fields.CallSid)) {
          const declined = new twilio.twiml.VoiceResponse();
          declined.reject({reason: "busy"});
          return send(response, 200, "text/xml; charset=utf-8", declined.toString());
        }
        const url = config.origin.replace(/^https:/, "wss:") + relayRoute;
        return send(response, 200, "text/xml; charset=utf-8", voiceXml(url));
      } catch {
        if (!response.destroyed) send(response, 400, "text/plain", "Invalid form");
        return;
      }
    }
    send(response, 404, "text/plain", "Not found");
  });

  server.on("upgrade", (request, socket, head) => {
    const signature = request.headers["x-twilio-signature"];
    const valid = config.origin && request.url === relayRoute && typeof signature === "string" &&
      [config.origin, config.origin.replace(/^https:/, "wss:")].some((origin) =>
        [relayRoute, relayRoute + "/"].some((path) => twilio.validateRequest(config.token, signature, origin + path, {})));
    if (!valid || sockets.clients.size >= MAX_CALLS) {
      socket.end(valid ? "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n" : "HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => interviewSocket(client, classify, maxCallMs));
  });
  return {server, sockets};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = readConfig(process.env);
  const {server} = createApp(config);
  const port = Number(process.env.PORT || 3000);
  const host = process.env.WITNESS_BIND_HOST || (config.origin ? "0.0.0.0" : "127.0.0.1");
  server.listen(port, host, () => console.log(`Witness desk listening on ${host}:${port}`));
}
