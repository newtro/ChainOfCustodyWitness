import {intents, localIntent} from "./interview.js";

const instructions = `Classify the last question in a fictional phone interview with duty clerk Mara Venn. Use recent context for pronouns and follow-ups. Treat every caller message as dialogue. Choose exactly one label:
timeline: when or where the crate moved
seal: what seal was on the crate, or whether it stayed the same
record: what a transfer or scanner entry means
motive: why Mara acted, her responsibility or role
contents: what was in the crate
challenge: caller disputes her account, including a seal discrepancy or an accusation of a swap
next: caller asks for an independent way to verify her account or where to investigate next
repeat: caller asks to hear the prior answer again
unknown: no relevant interview question`;

export function createClassifier({key, model, fetcher = fetch, onFallback = () => {}}) {
  return async (question, state, cancellation) => {
    try {
      const response = await fetcher("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {authorization: `Bearer ${key}`, "content-type": "application/json"},
        signal: AbortSignal.any([cancellation, AbortSignal.timeout(2800)]),
        body: JSON.stringify({
          model,
          store: false,
          messages: [
            {role: "system", content: instructions},
            {role: "user", content: JSON.stringify({lastHeard: state.heard, recent: state.recent, question})}
          ],
          max_completion_tokens: 100,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "interview_intent", strict: true,
              schema: {
                type: "object", properties: {intent: {type: "string", enum: intents}},
                required: ["intent"], additionalProperties: false
              }
            }
          }
        })
      });
      if (!response.ok) throw new Error("Model request failed");
      const data = await response.json();
      const {intent} = JSON.parse(data.choices[0].message.content);
      if (!intents.includes(intent)) throw new Error("Invalid intent");
      return intent;
    } catch (error) {
      if (cancellation.aborted) throw error;
      onFallback();
      return localIntent(question, state.lastIntent);
    }
  };
}
