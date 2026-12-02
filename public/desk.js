const status = document.querySelector("#connection");
const call = document.querySelector("#call");
const practice = document.querySelector("#practice");

try {
  const response = await fetch("/config.json");
  if (!response.ok) throw new Error("Configuration request failed");
  const {phone} = await response.json();
  if (phone) {
    call.href = `tel:${phone}`;
    call.hidden = false;
    status.textContent = phone;
  } else {
    const {freshInterview, opening, publicTurn} = await import("/interview.js");
    let state = freshInterview();
    const transcript = document.querySelector("#transcript");
    const question = document.querySelector("#question");

    const append = (speaker, text) => {
      const entry = document.createElement("p");
      const name = document.createElement("strong");
      name.textContent = speaker;
      entry.append(name, document.createTextNode(text));
      transcript.append(entry);
      transcript.scrollTop = transcript.scrollHeight;
    };
    const reset = () => {
      state = freshInterview();
      transcript.replaceChildren();
      append("Mara Venn", opening.split(" ... ").at(-1));
    };

    document.querySelector("#question-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const text = question.value.trim();
      if (!text) return;
      question.value = "";
      append("You", text);
      const turn = publicTurn(state, text);
      state = turn.state;
      append("Mara Venn", turn.witness);
      question.focus();
    });
    document.querySelector("#reset").addEventListener("click", () => {
      reset();
      question.value = "";
      question.focus();
    });
    reset();
    practice.hidden = false;
    document.querySelector("#practice-link").hidden = false;
    status.textContent = "Local rehearsal";
  }
} catch {
  status.textContent = "Interview options could not load. Reload the page to try again.";
}
