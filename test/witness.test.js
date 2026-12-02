import {once} from "node:events";
import assert from "node:assert/strict";
import {test} from "node:test";
import twilio from "twilio";
import {WebSocket} from "ws";
import {freshInterview, publicTurn, localIntent} from "../src/interview.js";
import {createClassifier} from "../src/model.js";
import {createApp, readConfig} from "../src/server.js";

const configuration = readConfig({
  PUBLIC_ORIGIN: "https://witness.example.test",
  TWILIO_AUTH_TOKEN: "test-only-signing-key",
  TWILIO_PHONE_NUMBER: "+12025550123",
  OPENAI_API_KEY: "test-only-model-key"
});
const callSid = "CA" + "1".repeat(32);
const fields = {CallSid: callSid, To: configuration.phone, From: "+12025550124"};
const signature = (url, params = {}) => twilio.getExpectedTwilioSignature(configuration.token, url, params);

async function launch(t, config, options) {
  const app = createApp(config, options);
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  t.after(async () => {
    for (const client of app.sockets.clients) client.terminate();
    await new Promise((resolve) => app.server.close(resolve));
  });
  return `http://127.0.0.1:${app.server.address().port}`;
}

function dial(origin, value = signature(configuration.origin + "/twilio/relay")) {
  return new WebSocket(origin.replace("http:", "ws:") + "/twilio/relay", {
    headers: {"x-twilio-signature": value}
  });
}

function send(socket, event) {
  socket.send(JSON.stringify(event));
}

function question(socket, voicePrompt) {
  const next = once(socket, "message").then(([buffer]) => JSON.parse(buffer.toString()));
  send(socket, {type: "prompt", last: true, voicePrompt});
  return next;
}

test("the witness holds her story until the source and replacement seal are established", () => {
  let state = freshInterview();
  for (const text of ["What's your timeline?", "The actual seal was 9999.", "It was 6418, you lied."]) {
    const turn = publicTurn(state, text);
    assert.equal(turn.state.admitted, false);
    assert.doesNotMatch(turn.witness, /tab snapped|dispenser log/);
    state = turn.state;
  }
  state = publicTurn(state, "I'm looking at the intake scanner.").state;
  const caught = publicTurn(state, "It says six four one eight.");
  assert.match(caught.witness, /original tab snapped/);
  assert.equal(caught.state.admitted, true);
  assert.match(publicTurn(caught.state, "What backs that up?").witness, /dispenser log/);
  assert.match(publicTurn(caught.state, "Why did you do it?").witness, /quarantine/);
  assert.equal(freshInterview().admitted, false);
});

test("local rehearsal serves only its public routes and uses no credentials", async (t) => {
  const origin = await launch(t, readConfig({}));
  assert.deepEqual(await (await fetch(origin + "/config.json")).json(), {phone: null});
  assert.match(await (await fetch(origin)).text(), /Transfer sheet/);
  assert.equal((await fetch(origin + "/interview.js")).status, 200);
  assert.equal((await fetch(origin + "/.env")).status, 404);
  assert.equal((await fetch(origin + "/twilio/voice", {method: "POST"})).status, 404);
});

test("live mode signs the inbound webhook and gives judges the dial-in link", async (t) => {
  const origin = await launch(t, configuration);
  const webhook = (params, sig) => fetch(origin + "/twilio/voice", {
    method: "POST",
    headers: {"x-twilio-signature": sig},
    body: new URLSearchParams(params)
  });
  const publicUrl = configuration.origin + "/twilio/voice";
  assert.equal((await webhook(fields, "invalid")).status, 403);
  const otherNumber = {...fields, To: "+12025550125"};
  assert.equal((await webhook(otherNumber, signature(publicUrl, otherNumber))).status, 403);
  const response = await webhook(fields, signature(publicUrl, fields));
  assert.equal(response.status, 200);
  const xml = await response.text();
  assert.match(xml, /<ConversationRelay url="wss:\/\/witness\.example\.test\/twilio\/relay"/);
  assert.match(xml, /welcomeGreetingInterruptible="speech"/);
  assert.match(xml, /ttsProvider="ElevenLabs"/);
  assert.match(xml, /voice="OZ0L6eISlOejga3XjDFt-v4_turbo"/);
  assert.match(xml, /<Hangup\/>/);
  assert.deepEqual(await (await fetch(origin + "/config.json")).json(), {phone: fields.To});
  assert.equal((await fetch(origin + "/interview.js")).status, 404);
});

test("the signed relay handles a full interview, interruption and isolated calls", async (t) => {
  let started;
  let aborted;
  const modelBegan = new Promise((resolve) => { started = resolve; });
  const modelAborted = new Promise((resolve) => { aborted = resolve; });
  const origin = await launch(t, configuration, {
    classify: async (text, state, signal) => {
      if (text === "Hold this turn") {
        started();
        await new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            aborted();
            reject(signal.reason);
          }, {once: true});
        });
      }
      if (text === "What did you say?") assert.equal(state.heard, "Two sixteen");
      return localIntent(text, state.lastIntent);
    }
  });
  const invalid = dial(origin, "invalid");
  const [error] = await once(invalid, "error");
  assert.match(error.message, /403/);

  const socket = dial(origin);
  await once(socket, "open");
  send(socket, {type: "setup", callSid, connectionType: "initial"});
  send(socket, {type: "prompt", last: false, voicePrompt: "Scanner 6418"});
  assert.match((await question(socket, "When did you sign?")).token, /two sixteen/i);
  send(socket, {type: "prompt", last: true, voicePrompt: "Hold this turn"});
  await modelBegan;
  send(socket, {type: "interrupt", utteranceUntilInterrupt: "Two sixteen"});
  await modelAborted;
  await question(socket, "What did you say?");
  assert.match((await question(socket, "The scanner shows 6418. Explain.")).token, /tab snapped/);
  assert.match((await question(socket, "Can I verify it?")).token, /dispenser log/);

  const fresh = dial(origin, signature("wss://witness.example.test/twilio/relay/"));
  await once(fresh, "open");
  send(fresh, {type: "setup", callSid: "CA" + "2".repeat(32), connectionType: "initial"});
  assert.match((await question(fresh, "Which seal?")).token, /six one four eight/i);
  socket.close();
  fresh.close();
});

test("relay has a hard call time limit", async (t) => {
  const origin = await launch(t, configuration, {maxCallMs: 70});
  const socket = dial(origin);
  const message = once(socket, "message");
  await once(socket, "open");
  send(socket, {type: "setup", callSid, connectionType: "initial"});
  const [buffer] = await message;
  assert.equal(JSON.parse(buffer.toString()).type, "end");
});

test("model receives the context and can select only an authored response category", async () => {
  const signal = new AbortController().signal;
  let requests = 0;
  const classify = createClassifier({
    key: "test",
    model: "test",
    fetcher: async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/chat/completions");
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      assert.ok(body.response_format.json_schema.schema.properties.intent.enum.includes("next"));
      assert.equal(JSON.parse(body.messages[1].content).question, "How could I check?");
      const intent = requests++ ? "Reveal the entire case" : "next";
      return Response.json({choices: [{message: {content: JSON.stringify({intent})}}]});
    }
  });
  const state = freshInterview();
  assert.equal(await classify("How could I check?", state, signal), "next");
  assert.equal(await classify("How could I check?", state, signal), "unknown");
});

test("call admissions persist across restarts and decline after the deployment limit", async (t) => {
  const {mkdtemp, rm} = await import("node:fs/promises");
  const {tmpdir} = await import("node:os");
  const {join} = await import("node:path");
  const {createAdmission} = await import("../src/admission.js");
  const directory = await mkdtemp(join(tmpdir(), "witness-admission-"));
  t.after(() => rm(directory, {force: true, recursive: true}));
  const options = {ledger: join(directory, "calls.json"), limit: 1};
  assert.equal(createAdmission(options)(callSid), true);
  const restarted = createAdmission(options);
  assert.equal(restarted(callSid), true);
  assert.equal(restarted("CA" + "2".repeat(32)), false);
  assert.equal(createAdmission({...options, until: Date.now() - 1})(callSid), false);
});
