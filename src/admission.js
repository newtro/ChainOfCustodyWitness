import {readFileSync, renameSync, writeFileSync} from "node:fs";

export function createAdmission({limit, ledger, until}) {
  const calls = new Set();
  if (ledger) {
    try {
      const ids = JSON.parse(readFileSync(ledger, "utf8"));
      if (!Array.isArray(ids) || ids.some((id) => !/^CA[a-f\d]{32}$/i.test(id))) {
        throw new Error("Invalid relay ledger");
      }
      for (const id of ids) calls.add(id);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return (sid) => {
    if (until && Date.now() >= until) return false;
    if (!limit) return true;
    if (typeof sid !== "string" || !/^CA[a-f\d]{32}$/i.test(sid)) return false;
    if (calls.has(sid)) return true;
    if (calls.size >= limit) return false;
    writeFileSync(ledger + ".tmp", JSON.stringify([...calls, sid]), {mode: 0o600});
    renameSync(ledger + ".tmp", ledger);
    calls.add(sid);
    return true;
  };
}
