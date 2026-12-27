import { createClient, createAccount, generatePrivateKey } from "https://esm.sh/genlayer-js@2.2.1";
import { studionet } from "https://esm.sh/genlayer-js@2.2.1/chains";

const CONTRACT = "0x35b47Fc6C933880594b5476C016660964A8641CB";
const EXPLORER = "https://explorer-studio.genlayer.com";
const PAGE = 20;

// ---- account: a Studio test key kept in this browser -----------------------
let key = localStorage.getItem("pledgebook.key");
if (!key) { key = generatePrivateKey(); localStorage.setItem("pledgebook.key", key); }
const account = createAccount(key);
const client = createClient({ chain: studionet, account });
const me = account.address.toLowerCase();

const $ = (s) => document.querySelector(s);
$("#acctAddr").textContent = short(account.address);
$("#acct").title = "Your Studio test account: " + account.address;
$("#cLink").textContent = short(CONTRACT);
$("#cLink").href = `${EXPLORER}/address/${CONTRACT}`;

// ---- helpers ---------------------------------------------------------------
function short(a) { return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
function plain(v) {
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [k, plain(x)]));
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === "bigint") return Number(v);
  return v;
}
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function when(ts) { return new Date(ts * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); }
function rel(ts) {
  const d = ts - Date.now() / 1000, a = Math.abs(d);
  const t = a < 3600 ? Math.round(a / 60) + " min" : a < 172800 ? Math.round(a / 3600) + " h" : Math.round(a / 86400) + " days";
  return d >= 0 ? "in " + t : t + " ago";
}
let toastTimer;
function toast(html, ms = 0) {
  const t = $("#toast"); t.innerHTML = html; t.hidden = false;
  clearTimeout(toastTimer); if (ms) toastTimer = setTimeout(() => (t.hidden = true), ms);
}
async function read(fn, args = []) { return plain(await client.readContract({ address: CONTRACT, functionName: fn, args })); }

async function write(fn, args, label) {
  toast(`<span class="spin"></span>${esc(label)}: sending…`);
  let fees;
  try { fees = await client.estimateTransactionFees(); } catch { /* Studio may not need it */ }
  const hash = await client.writeContract({ address: CONTRACT, functionName: fn, args, value: 0n, ...(fees ? { fees } : {}) });
  const link = `<a href="${EXPLORER}/tx/${hash}" target="_blank" rel="noopener">view transaction</a>`;
  toast(`<span class="spin"></span>${esc(label)}: validators are working on it (can take a minute). ${link}`);
  const r = await client.waitForTransactionReceipt({ hash, status: "ACCEPTED", retries: 200, interval: 3000 });
  return { hash, link, receipt: r };
}
function failMsg(e) {
  const m = String(e?.shortMessage || e?.message || e);
  const x = m.match(/\[EXPECTED\]\s*([^"\\\n]+)/);
  return x ? x[1] : m.slice(0, 220);
}

// ---- state ----------------------------------------------------------------
function phase(p) {
  if (p.status !== "open") return p.status;
  const now = Date.now() / 1000;
  if (now <= p.deadline) return "open";
  if (now <= p.deadline + p.grace_s) return "grace";
  return "overdue";
}

let rows = [], loaded = 0, total = 0, loadNo = 0;

async function load(reset = true) {
  const no = ++loadNo;   // only the latest load may change the list
  $("#more").disabled = true;
  if (reset) { rows = []; loaded = 0; $("#list").innerHTML = '<p class="muted"><span class="spin"></span>Loading pledges from GenLayer…</p>'; }
  try {
    const count = await read("pledge_count");
    const batch = await read("list_pledges", [loaded, PAGE]);
    if (no !== loadNo) return;
    total = count; loaded += batch.length;
    // newest first: a pledge made since the last page moves the rest down, so one can come twice
    rows = rows.concat(batch.filter((p) => !rows.some((q) => q.id === p.id)));
    render();
  } catch (e) {
    if (no !== loadNo) return;
    if (rows.length) toast("Could not load more pledges: " + esc(failMsg(e)), 9000);   // keep what is already shown
    else $("#list").innerHTML = `<p class="muted">Could not reach GenLayer Studio: ${esc(failMsg(e))}</p>`;
  } finally {
    if (no === loadNo) $("#more").disabled = false;
  }
}

function render() {
  const f = $("#filter").value;
  const shown = rows.filter((p) => f === "all" || (f === "mine" ? p.owner.toLowerCase() === me : f === "open" ? p.status === "open" : p.status === f));
  $("#more").hidden = loaded >= total;
  if (!shown.length) {
    $("#list").innerHTML = `<p class="muted">${loaded < total ? `None in the newest ${loaded} of ${total} pledges. Load more to look further back.` : "No pledges here yet."}</p>`;
    return;
  }
  $("#list").innerHTML = shown.map(card).join("");
}

function card(p) {
  const ph = phase(p);
  const badge = { open: ["b-open", "Open"], grace: ["b-grace", "Grace period"], overdue: ["b-grace", "Deadline passed"], kept: ["b-kept", "Kept"], broken: ["b-broken", "Broken"] }[ph];
  const mine = p.owner.toLowerCase() === me;
  let actions = "";
  if (ph === "open" || ph === "grace") {
    actions = `<form class="actions" data-ev="${esc(p.id)}">
      <input name="url" type="url" required value="${esc(p.evidence_prefix)}" aria-label="Evidence URL">
      <button class="btn sm" type="submit">Submit proof</button>
      ${mine ? `<button class="btn ghost sm" type="button" data-wd="${esc(p.id)}">Withdraw</button>` : ""}
    </form>
    ${ph === "grace" ? '<p class="hint">Grace period: the proof line itself must show the fulfilment and its full date, on or before the deadline, with no later date next to it. Validators check that the cited line is really about this pledge.</p>' : ""}`;
  } else if (ph === "overdue") {
    actions = `<div class="actions"><button class="btn sm" data-br="${esc(p.id)}">Record as broken</button><span class="hint">Deadline and grace passed with no proof.</span></div>`;
  }
  const proof = p.status === "kept"
    ? `<div class="quote">“${esc(p.proof_quote)}”${p.proof_date ? ` · fulfilled ${esc(p.proof_date)} (date read from the page)` : ""}<br><a href="${esc(p.proof_url)}" target="_blank" rel="noopener nofollow">${esc(p.proof_url)}</a></div>` : "";
  return `<article class="card">
    <div class="row between"><h3>${esc(p.statement)}</h3><span class="badge ${badge[0]}">${badge[1]}</span></div>
    <div class="meta">
      <span>id <code>${esc(p.id)}</code></span>
      <span>by <code title="${esc(p.owner)}">${short(p.owner)}${mine ? " (you)" : ""}</code></span>
      <span>deadline ${when(p.deadline)} (${rel(p.deadline)})</span>
      ${p.grace_s ? `<span>grace ${Math.round(p.grace_s / 86400)} d</span>` : ""}
      <span>proof under <a href="${esc(p.evidence_prefix)}" target="_blank" rel="noopener nofollow">${esc(p.evidence_prefix)}</a></span>
      ${p.attempts ? `<span>${p.attempts} failed proof${p.attempts > 1 ? "s" : ""} (never blocks new proof)</span>` : ""}
    </div>${proof}${actions}</article>`;
}

// ---- actions --------------------------------------------------------------
async function busy(btn, fn) {
  btn.disabled = true;
  try { await fn(); } catch (e) { toast("Failed: " + esc(failMsg(e)), 9000); } finally { btn.disabled = false; }
}

$("#newForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = new FormData(ev.target);
  const deadline = Math.floor(new Date(f.get("deadline")).getTime() / 1000);
  const id = f.get("id").trim();
  busy(ev.submitter, async () => {
    if (await read("get_pledge", [id]).catch(() => null)) throw new Error(`The id "${id}" is already taken. Choose another one.`);
    const { link } = await write("make_pledge", [id, f.get("statement").trim(), f.get("prefix").trim(), deadline, Number(f.get("grace"))], "Pledge");
    const p = await read("get_pledge", [id]).catch(() => null);
    if (!p || p.owner.toLowerCase() !== me) throw new Error("The pledge was not stored (check the id, prefix and deadline).");
    toast(`Pledge <b>${esc(id)}</b> is on GenLayer. ${link}`, 9000);
    ev.target.reset(); load();
  });
});

$("#list").addEventListener("submit", (ev) => {
  const id = ev.target.dataset.ev; if (!id) return;
  ev.preventDefault();
  const url = new FormData(ev.target).get("url").trim();
  busy(ev.submitter, async () => {
    const before = await read("get_pledge", [id]);
    const { link } = await write("submit_evidence", [id, url], "Checking proof");
    const after = await read("get_pledge", [id]);
    if (after.status === "kept") toast(`Kept. Validators agreed on the quote “${esc(after.proof_quote)}”. ${link}`, 12000);
    else if (after.attempts > before.attempts) toast(`Not shown: validators did not find proof on that page. ${link}`, 12000);
    else toast(`Rejected before checking (URL outside the prefix, or the evidence window is closed). ${link}`, 12000);
    load();
  });
});

// an accepted transaction can still be refused by the contract, so read the pledge back before saying it worked
async function settled(id, html) {
  const p = await read("get_pledge", [id]);
  load();
  if (p.status !== "broken") throw new Error("The contract refused it, the pledge is unchanged.");
  toast(html, 8000);
}

$("#list").addEventListener("click", (ev) => {
  const br = ev.target.dataset.br, wd = ev.target.dataset.wd;
  if (br) busy(ev.target, async () => { const { link } = await write("mark_broken", [br], "Recording broken pledge"); await settled(br, `Recorded. ${link}`); });
  if (wd && confirm("Withdrawing counts as a broken pledge on your record. Continue?"))
    busy(ev.target, async () => { const { link } = await write("withdraw", [wd], "Withdrawing"); await settled(wd, `Withdrawn. ${link}`); });
});

$("#recForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const a = new FormData(ev.target).get("addr").trim();
  $("#recOut").textContent = "Loading…";
  try { const r = await read("get_record", [a]); $("#recOut").textContent = `${short(a)}: ${r.kept} kept, ${r.broken} broken.`; }
  catch (e) { $("#recOut").textContent = failMsg(e); }
});

$("#filter").addEventListener("change", render);
$("#refresh").addEventListener("click", () => load());
$("#more").addEventListener("click", () => load(false));
$("#recForm [name=addr]").value = account.address;

const d = new Date(Date.now() + 7 * 86400e3); d.setMinutes(0, 0, 0);
$("#newForm [name=deadline]").value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);

load();
