// The live status an editor sees after clicking Draft it or Change the idea.
// It only reads times the desk has already saved. Claude is not involved.
import { escapeHtml } from "./lib.js";

const MIN = 60000, USUAL = { draft: 8, work: 5 }, STUCK = 30;
const clock = (t) => new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
const KIND = { draft_requested: "draft", work_requested: "work" };

// The middle time of the last eight finished jobs of the same kind, kept between 3 and 20 minutes.
export function usualTime(events, kind) {
  const [from, to] = kind === "draft" ? ["chose_draft", "draft_sent"] : ["chose_work", "pitched_again"], open = new Map(), took = [];
  for (const e of events) {
    if (/^chose_/.test(e.type)) { if (e.type === from) open.set(e.story_id, Date.parse(e.at)); else open.delete(e.story_id); }
    else if (e.type === "desk_note") open.delete(e.story_id);
    else if (e.type === to && open.has(e.story_id)) { took.push(Date.parse(e.at) - open.get(e.story_id)); open.delete(e.story_id); }
  }
  const last = took.slice(-8).sort((a, b) => a - b);
  if (last.length < 3) return USUAL[kind] * MIN;
  const mid = last.length >> 1, middle = last.length % 2 ? last[mid] : (last[mid - 1] + last[mid]) / 2;
  return Math.min(20 * MIN, Math.max(3 * MIN, middle));
}

const steps = (list) => `<ul class="steps">${list.map(([done, text]) => `<li class="${done ? "done" : "now"}"><span aria-hidden="true">${done ? "✓" : "●"}</span> ${text}</li>`).join("")}</ul>`;
const box = (state, title, inner, more = {}) => ({ state, title, html: `<h2>${title}</h2>${inner}`, ...more });

// draftLink is a function, so a link to a draft is made only once there is one.
export async function progress(d, s, draftLink, at = Date.now()) {
  const kind = KIND[s.status];
  if (!kind) {
    if (s.status === "published") return box("done", "This story is live", `<a class="go" href="${escapeHtml(s.live_url)}">Read it on wocult.com</a>`);
    if (s.status === "passed") return box("done", "This idea has been passed", "<p>Nothing more will come for it.</p>");
    if (s.status === "changes_requested") return box("done", "Changes are being made to the draft", "<p>A new draft will come to both of you by email.</p>");
    if (s.status === "pitched") {
      const last = await d.q("SELECT type FROM events WHERE story_id = ? AND type IN ('desk_note','pitched_again') ORDER BY id DESC LIMIT 1", s.id).first();
      return last?.type === "desk_note" ? box("problem", "We could not finish this one", "<p>We have emailed you both to explain why and what you can do. Open the newest desk email about this story.</p>")
        : box("done", "The new version of the idea is ready", "<p>It is in your email. If you like it, click <b>Draft it</b> there and we will write the story.</p>");
    }
    return box("done", "Your draft is ready", `<p>It is in your email too. Read it there first, then change it or publish it.</p><a class="go" href="${escapeHtml(await draftLink())}">Open the draft</a>`);
  }
  const asked = Date.parse(s.chosen_at), noun = kind === "draft" ? "draft" : "new version of the idea";
  const { results } = await d.q("SELECT story_id, at, type FROM (SELECT * FROM events WHERE type IN ('chose_draft','chose_work','chose_pass','draft_sent','pitched_again','desk_note') ORDER BY id DESC LIMIT 200) ORDER BY id").all();
  const usual = usualTime(results, kind);
  const begun = (await d.q("SELECT at FROM events WHERE story_id = ? AND type = 'started' AND at >= ? ORDER BY id LIMIT 1", s.id, s.chosen_at).first())?.at || s.claimed_at;
  const got = [true, `Request received, ${clock(asked)}`];
  if (at - asked > STUCK * MIN) return box("stuck", "Something may have gone wrong", `${steps([got, ...(begun ? [[true, `Work started, ${clock(begun)}`]] : [])])}<p>This has taken over ${STUCK} minutes. The desk checks for unfinished stories every two hours from early morning to 9.40 pm, and tries again at one of the next checks. If nothing comes by then, tell Claude in the Wocult project that story #${s.id} is stuck.</p>`);
  if (!begun) {
    const ahead = await d.q("SELECT 1 AS yes FROM stories WHERE id != ? AND status IN ('draft_requested','work_requested','changes_requested') AND claimed_at > ? LIMIT 1", s.id, new Date(at - 45 * MIN).toISOString()).first();
    if (ahead) return box("waiting", "Waiting for its turn", `${steps([got, [false, "Another story is being finished first"]])}<p>The countdown starts when work on this one begins.</p>`);
  }
  // A slow start moves the finish back by the same amount. Two minutes is the normal time to start.
  const due = asked + usual + Math.max(0, (begun ? Date.parse(begun) : at) - asked - 2 * MIN);
  return box("working", kind === "draft" ? "We are writing your draft" : "We are reworking the idea",
    `${steps([got, begun ? [true, `Work started, ${clock(begun)}`] : [false, "Starting"], ...(begun ? [[false, kind === "draft" ? "Checking facts, writing and choosing pictures" : "Finding a stronger angle"]] : [])])}<progress max="100" value="0" aria-label="Estimated progress"></progress><p><b id="left"></b><br><span id="due"></span></p>`,
    { left: due - at, total: due - asked, due: `Expected around ${clock(due)}, going by recent ones. The ${noun} will come by email.` });
}

export const LIVE_STYLE = `<style>#live{background:#fff;border:1px solid #CFC7BA;border-radius:4px;padding:18px 20px;margin:22px 0}#live h2{font:700 20px/1.35 Merriweather,Georgia,serif;margin:0 0 10px}#live p{margin:10px 0 0}.steps{list-style:none;padding:0;margin:0}.steps li{margin:0 0 6px}.steps .now{font-weight:700}progress{width:100%;height:10px;margin-top:10px;accent-color:#2E2E30}</style>`;

// Asks the desk for news every 15 seconds while the page is open and in view, and stops when there is an answer.
export const liveScript = (url, first) => `(()=>{const url=${JSON.stringify(url)},box=document.getElementById("live"),rest=document.getElementById("add");let s=${JSON.stringify(first).replace(/</g, "\\u003c")},got=Date.now(),timer;
const over=()=>["done","problem"].includes(s.state);
const count=()=>{const l=document.getElementById("left");if(!l)return;const ms=s.left-(Date.now()-got),m=Math.ceil(ms/60000);l.textContent=ms<=0?"Taking a little longer than usual. We are still on it.":m<=1?"Less than a minute left":"About "+m+" minutes left";document.getElementById("due").textContent=ms<=0?"It will come by email as soon as it is ready.":s.due;box.querySelector("progress").value=Math.min(95,100*(1-ms/s.total))};
const show=(n)=>{if(n.html!==s.html){box.innerHTML=n.html;document.getElementById("say").textContent=n.title}s=n;got=Date.now();count();document.title=s.title;if(over()&&!rest.querySelector("textarea")?.value.trim())rest.hidden=true};
const ask=async()=>{clearTimeout(timer);if(over())return;if(!document.hidden){try{const r=await fetch(url,{cache:"no-store"});if(r.ok)show(await r.json())}catch(e){}}if(!over())timer=setTimeout(ask,s.state==="stuck"?60000:15000)};
show(s);setInterval(count,1000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)ask()});timer=setTimeout(ask,8000)})()`;
