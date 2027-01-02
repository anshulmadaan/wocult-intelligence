// The story window: one page that follows a story from the first click to the last Instagram post.
// It reads what the desk has already saved, counts down while work is being done, and shows the
// usual desk pages (draft, code, LinkedIn, Instagram) inside itself. Claude is not involved.
import { sayWhen } from "./schedule.js";
import { escapeHtml } from "./lib.js";

const MIN = 60000, STUCK = 30;
const clock = (t) => new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();

// Every kind of work that can be waited for: what starts it, what ends it, and what the window says meanwhile.
export const JOBS = {
  draft: { from: ["chose_draft"], to: "draft_sent", usual: 8, title: "We are writing your draft", doing: "Checking facts, writing and choosing pictures", what: "The draft", note: "Anything we should know? (optional)" },
  work: { from: ["chose_work"], to: "pitched_again", usual: 5, title: "We are reworking the idea", doing: "Finding a stronger angle", what: "The new version of the idea", note: "What should change?" },
  changes: { from: ["comment"], to: "draft_sent", usual: 5, title: "We are changing the draft", doing: "Making your changes and checking the draft again", what: "The new draft", note: "Anything to add to your changes? (optional)" },
  linkedin: { from: ["social_requested", "social_note"], to: "social_sent", usual: 8, title: "We are making the LinkedIn posts", doing: "Writing and drawing the artwork", what: "The LinkedIn posts", note: "Anything we should know? (optional)" },
  instagram: { from: ["insta_requested", "insta_note"], to: "insta_sent", usual: 8, title: "We are making the Instagram posts", doing: "Writing the captions and drawing the artwork", what: "The Instagram posts", note: "Anything we should know? (optional)" },
  reel: { from: ["reel_requested", "reel_note"], to: "reel_sent", usual: 8, title: "We are writing the reel", doing: "Checking the facts and writing it scene by scene", what: "The script", note: "Anything to add to your brief? (optional)" },
  video: { from: ["reel_go"], to: "reel_video", usual: 30, most: 50, stuck: 75, title: "We are making your reel", doing: "Drawing the scenes, filming them and adding the music", what: "The video", note: "Anything to add? (optional)" }
};
const TYPES = [...new Set(["chose_pass", "desk_note", "social_problem", "insta_problem", "reel_problem", ...Object.values(JOBS).flatMap((j) => [...j.from, j.to])])];

// The middle time of the last eight finished jobs of the same kind, kept between 2 and 20 minutes.
export function usualTime(events, kind) {
  const job = JOBS[kind], open = new Map(), took = [];
  for (const e of events) {
    const id = e.story_id;
    if (job.from.includes(e.type)) { if (!open.has(id) || /^chose_/.test(e.type)) open.set(id, Date.parse(e.at)); }
    else if (e.type === job.to) { if (open.has(id)) took.push(Date.parse(e.at) - open.get(id)); open.delete(id); }
    else if (/^chose_|desk_note|_problem$/.test(e.type)) open.delete(id);
  }
  const last = took.slice(-8).sort((a, b) => a - b);
  if (last.length < 3) return job.usual * MIN;
  const mid = last.length >> 1, middle = last.length % 2 ? last[mid] : (last[mid - 1] + last[mid]) / 2;
  return Math.min((job.most || 20) * MIN, Math.max(2 * MIN, middle));
}

const steps = (list) => `<ul class="steps">${list.map(([done, text]) => `<li class="${done ? "done" : "now"}"><span aria-hidden="true">${done ? "✓" : "●"}</span> ${text}</li>`).join("")}</ul>`;
const box = (state, title, inner, more = {}) => ({ state, title, html: `<h2>${title}</h2>${inner}`, frames: [], ...more });

// What the window shows while the desk is working.
async function working(d, s, kind, claimed, at) {
  const job = JOBS[kind], marks = (n) => Array(n).fill("?").join(",");
  let asked = s.chosen_at;
  if (kind !== "draft" && kind !== "work") {
    const ends = [job.to, "social_problem", "insta_problem", "reel_problem"], last = await d.q(`SELECT max(id) AS id FROM events WHERE story_id = ? AND type IN (${marks(ends.length)})`, s.id, ...ends).first();
    asked = (await d.q(`SELECT at FROM events WHERE story_id = ? AND id > ? AND type IN (${marks(job.from.length)}) ORDER BY id LIMIT 1`, s.id, last?.id || 0, ...job.from).first())?.at || s.updated_at;
  }
  const { results } = await d.q(`SELECT story_id, at, type FROM (SELECT * FROM events WHERE type IN (${marks(TYPES.length)}) ORDER BY id DESC LIMIT 300) ORDER BY id`, ...TYPES).all();
  const usual = usualTime(results, kind), from = Date.parse(asked);
  const begun = (await d.q("SELECT at FROM events WHERE story_id = ? AND type = 'started' AND at >= ? ORDER BY id LIMIT 1", s.id, asked).first())?.at || claimed;
  const got = [true, `Request received, ${clock(from)}`], note = job.note;
  if (at - from > (job.stuck || STUCK) * MIN) return box("stuck", "Something may have gone wrong", `${steps([got, ...(begun ? [[true, `Work started, ${clock(begun)}`]] : [])])}<p>This has taken over ${job.stuck || STUCK} minutes. The desk checks for unfinished stories every two hours from early morning to 11.40 pm, and tries again at one of the next checks. If nothing comes by then, tell Claude in the Wocult project that story #${s.id} is stuck.</p>`, { note });
  if (!begun) {
    const since = new Date(at - 45 * MIN).toISOString();
    const ahead = await d.q("SELECT id FROM stories WHERE id != ?1 AND status IN ('draft_requested','work_requested','changes_requested') AND claimed_at > ?2 UNION SELECT story_id FROM social WHERE story_id != ?1 AND claimed_at > ?2 UNION SELECT story_id FROM instagram WHERE story_id != ?1 AND claimed_at > ?2 UNION SELECT story_id FROM reels WHERE story_id != ?1 AND claimed_at > ?2 LIMIT 1", s.id, since).first();
    if (ahead) return box("waiting", "Waiting for its turn", `${steps([got, [false, "Another story is being finished first"]])}<p>The countdown starts when work on this one begins.</p>`, { note });
  }
  // A slow start moves the finish back by the same amount. Two minutes is the normal time to start.
  const due = from + usual + Math.max(0, (begun ? Date.parse(begun) : at) - from - 2 * MIN);
  return box("working", job.title,
    `${steps([got, begun ? [true, `Work started, ${clock(begun)}`] : [false, "Starting"], ...(begun ? [[false, job.doing]] : [])])}<progress max="100" value="0" aria-label="Estimated progress"></progress><p><b id="left"></b><br><span id="due"></span></p>`,
    { note, left: due - at, total: due - from, due: `Expected around ${clock(due)}, going by recent ones. ${job.what} will open here, and comes by email too.` });
}

// Where the story is now. link(kind, ...parts) makes a signed desk address; idea is the HTML of a reworked idea.
export async function storyState(d, s, who, { link, names, idea, richText, holdTime }, at = Date.now()) {
  const go = (href, label, main) => `<button type="button" class="${main ? "" : "plain"}" data-go="${escapeHtml(href)}">${label}</button>`;
  const at0 = (stage, x) => ({ stage, ...x }), other = (id) => escapeHtml(names[id] || "Someone");
  if (s.status === "draft_requested") return at0(1, await working(d, s, "draft", s.claimed_at, at));
  if (s.status === "work_requested") return at0(0, await working(d, s, "work", s.claimed_at, at));
  if (s.status === "changes_requested") return at0(1, await working(d, s, "changes", s.claimed_at, at));
  if (s.status === "passed" && s.version > 0) return at0(1, box("done", `${s.chosen_by === who ? "You have" : `${other(s.chosen_by)} has`} dropped this story`, "<p>It will not be published. To work on it again, bring it back from the Desk screen in Wocult Intelligence.</p>"));
  if (s.status === "passed" && (await d.meta(`deleted:${s.id}`))) return at0(0, box("done", `${s.chosen_by === who ? "You have" : `${other(s.chosen_by)} has`} deleted this idea`, "<p>This story will not come back.</p>"));
  if (s.status === "passed") return at0(0, box("done", `${s.chosen_by === who ? "You have" : `${other(s.chosen_by)} has`} passed this idea`, "<p>That means not now. Similar news will still come, and this story may return if something changes.</p>"));
  if (s.status === "pitched") {
    const last = await d.q("SELECT type, text FROM events WHERE story_id = ? AND type IN ('desk_note','pitched_again') ORDER BY id DESC LIMIT 1", s.id).first(), stopped = last?.type === "desk_note";
    const act = async (a) => link("pick", s.id, a, who), parked = await d.q("SELECT 1 FROM meta WHERE key = ?", `later:${s.id}:${who}`).first(), buttons = `${go(await act("draft"), stopped ? "Try the draft again" : "Draft it", true)} ${go(await act("work"), "Change the idea")} ${parked ? "" : `${go(await act("later"), "Later")} `}${go(await act("pass"), "Pass")} ${go(await act("delete"), "Delete")}`;
    return at0(0, stopped ? box("problem", "We could not finish this one", `${richText(last.text)}<p>${buttons}</p>`) : box("ready", parked ? "You parked this idea for later" : last ? "The new version of the idea is ready" : "This idea is waiting for an answer", `${idea}<p>${buttons}</p>`));
  }
  if (s.status === "publishing") return at0(1, box("working", "Putting the story live", "<p>This takes a few seconds.</p>"));
  const hold = s.status === "with_editors" ? await d.holdOf(s.id) : null;
  if (hold) return at0(1, box("hold", `On hold: waiting for ${escapeHtml(hold.company)}`, `<p>${other(hold.who)} asked for a statement, ${holdTime(hold.at)}. Nothing can be published until one of you adds the reply or takes it off hold, at the end of the draft below.</p>`, { frames: [{ label: "", url: `${await link("draft", s.id, s.version, who)}?hold` }] }));
  const plan = s.status === "published" ? null : await d.plans.of(s.id), draft = plan && { label: "The story", url: await link("draft", s.id, s.version, who) };
  if (s.status !== "published" && !plan) return at0(1, box("ready", `Draft ${s.version} is ready`, "<p>Read it below. Then choose a picture and headline, send changes, publish it with your code, or set a day and time for it.</p>", { frames: [{ label: "", url: await link("draft", s.id, s.version, who) }] }));
  // Live. LinkedIn and Instagram are separate: either can go first, or alone (Anshul, 28 December 2026).
  const li = await d.social(s.id, "linkedin"), ig = await d.social(s.id, "instagram"), rl = await d.social(s.id, "reel"), busy = (r) => ["requested", "changes_requested"].includes(r?.status), live = `<p><a href="${escapeHtml(s.live_url)}" target="_blank" rel="noopener">Read it on wocult.com</a></p>`;
  const options = async (row, path, word) => { const out = []; for (const [n, p] of JSON.parse(row.posts || "[]").entries()) out.push({ label: `${word} ${n + 1}${p.chosen ? " (changed)" : p.recommended ? " (our pick)" : ""}`, url: await link(path, s.id, row.version, n, who) }); return out; };
  const n = JSON.parse((await d.meta(`social_post:${s.id}`)) || "{}").n ?? 0, last = async (...types) => d.q(`SELECT type, text FROM events WHERE story_id = ? AND type IN (${types.map(() => "?").join(",")}) ORDER BY id DESC LIMIT 1`, s.id, ...types).first();
  const opens = async (path, name, label, main) => `<button type="button" class="${main ? "" : "plain"}" data-name="${name}" data-open="${escapeHtml(await link(path, s.id, who))}">${label}</button>`, toLinkedIn = (label = "LinkedIn", main = true) => opens("social", "LinkedIn", label, main), toInstagram = (label = "Instagram", main = true) => opens("insta", "Instagram", label, main);

  const lp = await d.plans.of(s.id, "linkedin"), ip = await d.plans.of(s.id, "instagram"), rp = await d.plans.of(s.id, "reel");
  const [noLi, noIg] = [Boolean(await d.meta(`skip:linkedin:${s.id}`)), Boolean(await d.meta(`skip:instagram:${s.id}`))], NAMES = { linkedin: "LinkedIn", instagram: "Instagram" };
  const sent = (r) => ["posting", "posted", "post_unsure"].includes(r?.status), off = { linkedin: noLi && !sent(li), instagram: noIg && !sent(ig) }, open2 = { linkedin: !sent(li), instagram: !sent(ig) && rl?.status !== "posted" };
  // The end of every step: rule one out, or bring it back (Anshul, 30 December 2026).
  const choices = async () => {
    const out = []; for (const net of ["linkedin", "instagram"]) if (off[net]) out.push(`${NAMES[net]} is dropped for this story. ${go(await link("nopost", s.id, net, "back", who), `Bring ${NAMES[net]} back`)}`); else if (open2[net]) out.push(go(await link("nopost", s.id, net, "drop", who), `Not doing ${NAMES[net]}`));
    return out.length ? `<div style="border-top:1px solid #CFC7BA;margin-top:18px;padding-top:4px">${out.map((x) => (x.startsWith("<") ? x : `<p>${x}</p>`)).join(" ")}</div>` : "";
  };
  // Each side says how far it is: null (not started), working, ready (an editor is needed) or done.
  async function linkedIn() {
    if (!li || off.linkedin) return null;
    if (busy(li)) return { how: "working", at: li.updated_at, line: "The LinkedIn posts are being made.", show: async () => at0(3, await working(d, s, "linkedin", li.claimed_at, at)) };
    if (li.status === "with_editors" && lp) return { how: "done", at: lp.changed_at, line: `LinkedIn is set for ${sayWhen(lp.at)}.`, show: async () => at0(3, box("done", "LinkedIn is scheduled", `<p>Angle ${lp.n + 1} goes out <b>${sayWhen(lp.at)}</b>. You can change the time or cancel it below.</p>${off.instagram ? "" : "<p>Do you want to work on Instagram too? Choose a post or a reel at the end of the angle below, or stop here.</p>"}`, { pick: lp.n, frames: await options(li, "post", "Angle") })) };
    if (li.status === "with_editors") return { how: "ready", at: li.updated_at, line: "The LinkedIn posts are ready too.", show: async () => at0(3, box("ready", "Your LinkedIn posts are ready", JSON.parse(li.posts || "[]").some((p) => p.chosen) ? "<p>Only the angle you chose was changed. Post it with your code, or ask for more changes. The others are as they were.</p>" : "<p>Look at each one, then post the one you like with your code, or ask for changes.</p>", { frames: await options(li, "post", "Angle") })) };
    return { how: "done", at: li.updated_at, show: async () => at0(4, box(li.status === "posting" ? "posting" : "ready", li.status === "posted" ? "It is on LinkedIn" : li.status === "posting" ? "It is on its way to LinkedIn" : "Please check LinkedIn", off.instagram ? "<p>Nothing else is needed.</p>" : "<p>Do you want to work on Instagram too? Choose a post or a reel below, or stop here.</p>", { frames: [{ label: "", url: await link("post", s.id, li.version, n, who) }] })) };
  }
  async function instagram() {
    if (off.instagram) return null;
    const reelTab = async () => ({ label: "Create a reel", url: await link("reel", s.id, who) }), made = ig?.status === "with_editors" ? await options(ig, "instapost", "Post") : [];
    if (busy(ig)) return { how: "working", at: ig.updated_at, line: "The Instagram post is being made.", show: async () => at0(4, await working(d, s, "instagram", ig.claimed_at, at)) };
    if (busy(rl)) return { how: "working", at: rl.updated_at, line: "The reel is being written.", show: async () => at0(4, await working(d, s, "reel", rl.claimed_at, at)) };
    if (rl?.status === "video_requested") return { how: "working", at: rl.updated_at, line: "The reel is being made. You will get an email when it is ready.", show: async () => at0(4, await working(d, s, "video", rl.claimed_at, at)) };
    if (rl) {
      const stop = await last("reel_problem", "reel_sent", "reel_go", "reel_video"), out = rl.status === "posted", bad = stop?.type === "reel_problem";
      const [head, tell, tab] = out ? ["The reel is on Instagram", li ? "<p>Nothing else is needed.</p>" : "", "The reel"] : rl.status === "video_ready" ? ["Your reel is ready", "<p>Watch it, then save it and post it from your phone, set a time for a reminder, or ask for changes.</p>", "The reel"] : bad ? ["The reel was not made", `${richText(stop.text)}<p>You can change the script below, or give the go-ahead again.</p>`, "Reel script"] : ["Your reel script is ready", "<p>Read it scene by scene. At the end, give the go-ahead for the video or ask for changes.</p>", "Reel script"];
      if (rp && rl.status === "video_ready") return { how: "done", at: rp.changed_at, line: `The reel reminder is set for ${sayWhen(rp.at)}.`, show: async () => at0(4, box("done", "The reel reminder is set", `<p>You both get an email <b>${sayWhen(rp.at)}</b>, to post it from your phone.</p>`, { frames: [{ label: "The reel", url: await link("reelview", s.id, rl.version, 0, who) }, ...made] })) };
      return { how: out ? "done" : "ready", at: rl.updated_at, line: rl.status === "video_ready" ? "The reel is ready to watch too." : "The reel script is ready to read too.", show: async () => at0(4, box(out ? "done" : bad ? "problem" : "ready", head, tell, { pick: 0, frames: [{ label: tab, url: await link("reelview", s.id, rl.version, 0, who) }, ...(made.length ? made : !ig && li && !busy(li) && li.status !== "with_editors" ? [{ label: "Create a post", url: await link("post", s.id, li.version, n, who) }] : [])] })) };
    }
    const failed = await last("reel_problem", "reel_requested");
    if (failed?.type === "reel_problem") return { how: "ready", at: s.updated_at, line: "The reel was not written.", show: async () => at0(4, box("problem", "The reel was not written", `${richText(failed.text)}<p>You can change your brief below and send it again.</p>`, { pick: 0, frames: [await reelTab(), ...made] })) };
    if (ig?.status === "posted") return { how: "done", at: ig.updated_at, show: async () => (li ? at0(5, box("done", "All done", `<p>This story is live, and its Instagram post is out. Nothing else is needed. If you want a reel too, tell us below.</p>${live}`, { frames: [await reelTab()] })) : at0(4, box("done", "It is on Instagram", "", { frames: [await reelTab()] }))) };
    if (ig?.status === "with_editors" && ip) return { how: "done", at: ip.changed_at, line: `The Instagram reminder is set for ${sayWhen(ip.at)}.`, show: async () => at0(4, box("done", "The Instagram reminder is set", `<p>You both get an email <b>${sayWhen(ip.at)}</b>, to post it from your phone.</p>`, { pick: ip.n, frames: [...await options(ig, "instapost", "Option"), await reelTab()] })) };
    if (ig) return { how: "ready", at: ig.updated_at, line: "The Instagram post is ready too.", show: async () => at0(4, box("ready", ig.status === "with_editors" ? "Your Instagram post is ready" : "The Instagram post is going out", "<p>Save the pictures and caption, then post from your phone, because music can be added only in the Instagram app. Your emails open this window on your phone too.</p>", { pick: ((l) => { const i = l.findIndex((p) => p.recommended); return Math.max(0, i < 0 ? l.length - 1 : i); })(JSON.parse(ig.posts || "[]")), frames: [...await options(ig, "instapost", "Option"), await reelTab()] })) };
    return null;
  }
  const one = await linkedIn(), two = await instagram();
  if (plan && !one && !two) return at0(1, box("done", "Your story is scheduled", `<p>It goes live on wocult.com <b>${sayWhen(plan.at)}</b>. You can change the time or cancel it below.</p>${off.linkedin && off.instagram ? "" : `<p><b>Want to get its posts ready too?</b> We make them now, and you give each its own time after the story is live.</p>${off.linkedin ? "" : await toLinkedIn()} ${off.instagram ? "" : await toInstagram()}`}${await choices()}`, { frames: [{ ...draft, label: "" }] }));
  if (!one && !two) {
    const placed = JSON.parse((await d.meta(`placed:${s.id}`)) || "null"), trouble = await last("social_problem", "social_requested");
    return at0(2, box("ready", "Your story is live", `${trouble?.type === "social_problem" ? `<p><b>The LinkedIn posts were not made:</b></p>${richText(trouble.text)}` : ""}${placed?.length ? `<p><b>Where it is:</b></p><ul>${placed.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>` : ""}${live}${off.linkedin && off.instagram ? "<p>Nothing else is needed.</p>" : off.linkedin || off.instagram ? `<p><b>Do you want to share it on ${off.linkedin ? "Instagram" : "LinkedIn"}?</b></p>${off.linkedin ? await toInstagram() : await toLinkedIn()}` : `<p><b>Where do you want to share it?</b> Start with either one. We ask about the other when you are done.</p>${await toLinkedIn()} ${await toInstagram()}`}${await choices()}`));
  }
  // The side that moved last is shown first. If the other one waits for an editor, its pages stay below.
  const rank = { ready: 2, working: 2, done: 1 }, sides = [one, two].filter(Boolean).sort((x, y) => rank[y.how] - rank[x.how] || String(y.at).localeCompare(String(x.at))), [main, other2] = sides, view = await main.show();
  if (other2 && other2.how === "ready") view.frames = [...view.frames.map((f) => (f.label ? f : { ...f, label: "This one" })), ...(await other2.show()).frames.filter((f) => !view.frames.some((g) => g.url === f.url))];
  if (other2?.line) view.html += `<p>${other2.line}</p>`;
  if (plan) { view.html = `<p><b>The story goes live ${sayWhen(plan.at)}.</b></p>${view.html}`; view.frames = [...(view.frames || []).map((f) => (f.label ? f : { ...f, label: "This one" })), draft]; }
  if (!li && view.stage > 3) view.skip = [3];
  if (plan) view.skip = [...(view.skip || []), 2];
  if (off.linkedin || off.instagram) view.skip = [...(view.skip || []), ...(off.linkedin ? [3] : []), ...(off.instagram ? [4] : [])];
  if (!li && !off.linkedin && main.how === "done") view.html += `<p><b>Do you want to work on LinkedIn too?</b> If not, you can close this window.</p>${await toLinkedIn("Work on LinkedIn")}`;
  else if (!li && !off.linkedin && main.how === "working") view.html += `<p>While you wait, you can start on LinkedIn.</p>${await toLinkedIn("Work on LinkedIn", false)}`;
  else if (!two && !off.instagram && main.how === "working") view.html += `<p>Instagram uses the same pictures, so its post comes after this. A reel can start now.</p>${await toInstagram("Start a reel", false)}`;
  else if (!two && !off.instagram && li?.status === "with_editors" && main.how === "ready") view.html += `<p>Want it on Instagram too? It uses these same pictures, and no new ones are made.</p>${await toInstagram("Instagram", false)}`;
  view.html += await choices();
  return view;
}

const PATH = ["Idea", "Draft", "Live", "LinkedIn", "Instagram"];
export const windowBody = (s, first) => `<style>main{max-width:760px}#live{background:#fff;border:1px solid #CFC7BA;border-radius:4px;padding:18px 20px;margin:22px 0}#live h2{font:700 20px/1.35 Merriweather,Georgia,serif;margin:0 0 10px}#live p{margin:10px 0 0}#live a,#live li{overflow-wrap:anywhere}.steps{list-style:none;padding:0;margin:0}.steps li{margin:0 0 6px}.steps .now{font-weight:700}progress{width:100%;height:10px;margin-top:10px;accent-color:#2E2E30}button.plain,#tabs button{background:#fff;border:1px solid #6B665F}#tabs button{margin:0 8px 8px 0;padding:9px 14px}#tabs button[aria-pressed=true]{background:#2E2E30;color:#fff}#path{list-style:none;display:flex;gap:6px;padding:0;margin:20px 0 0}#path li{flex:1;border-top:5px solid #CFC7BA;padding-top:6px;font-size:14px;color:#6B665F}#path .done{border-color:#2E2E30;color:#2E2E30}#path .now{border-color:#FFC500;color:#2E2E30;font-weight:700}@media(max-width:430px){#path li{font-size:12px}}iframe{width:100%;border:0;display:block;min-height:200px}#moved{background:#fff;border:1px solid #2E2E30;border-radius:4px;padding:12px 16px}[hidden]{display:none!important}</style>
<p style="color:#6B665F;margin:0">#${s.id} · ${escapeHtml(s.section)}</p><h1 id="name" style="margin-top:6px">${escapeHtml(s.title)}</h1><ol id="path">${PATH.map((p) => `<li>${p}</li>`).join("")}</ol><div id="live">${first.html}</div><p id="say" role="status" style="position:absolute;clip-path:inset(50%);height:1px;overflow:hidden"></p>
<form id="add" hidden><label for="n"></label><textarea id="n" maxlength="5000" required style="min-height:90px"></textarea><button>Send note</button><p id="told" role="status"></p></form>
<div id="moved" hidden><p style="margin:0">This story has moved on, but you have unsent words below. Copy them if you need them.</p><button type="button">Show the latest</button></div><div id="tabs"></div><iframe id="view" title="This step" hidden></iframe>
<p style="border-top:1px solid #CFC7BA;margin-top:32px;padding-top:14px;color:#6B665F">Keep this window open, or close it and come back at any time. Everything also comes by email, and any button there still works.</p>`;

// Asks the desk for news every 15 seconds while the window is in view, and straight after anything is sent.
export const windowScript = (statusUrl, pageUrl, first) => `(()=>{const $=i=>document.getElementById(i),url=${JSON.stringify(statusUrl)},view=$("view"),form=$("add");let jump=location.hash.slice(1);history.replaceState(null,"",${JSON.stringify(pageUrl)});let s=${JSON.stringify(first).replace(/</g, "\\u003c")},got=Date.now(),timer,shown="",quiet=false,bring=false;
const doc=()=>{try{return view.contentDocument}catch(e){return null}};
const unsent=()=>!view.hidden&&[...(doc()?.querySelectorAll("textarea:not([readonly]),#own")||[])].some(t=>t.value.trim());
const size=()=>{const b=doc()?.body;if(b&&!view.hidden)view.style.height=Math.ceil(b.getBoundingClientRect().height+24)+"px"};
const count=()=>{const l=$("left");if(!l)return;const ms=s.left-(Date.now()-got),m=Math.ceil(ms/60000);l.textContent=ms<=0?"Taking a little longer than usual. We are still on it.":m<=1?"Less than a minute left":"About "+m+" minutes left";$("due").textContent=ms<=0?"It will open here as soon as it is ready.":s.due;$("live").querySelector("progress").value=Math.min(95,100*(1-ms/s.total))};
const open=(u)=>{view.hidden=false;view.style.height="";quiet=false;view.src=u};
const frames=(force)=>{const key=JSON.stringify(s.frames);if(key===shown&&!force)return;if(!force&&unsent()){$("moved").hidden=false;return}$("moved").hidden=true;shown=key;$("tabs").textContent="";if(!s.frames.length){view.hidden=true;view.src="about:blank";return}
let pick=s.frames[s.pick]?s.pick:s.frames.findIndex(f=>/our pick|\\(changed\\)/.test(f.label));if(s.stage===4&&pick<0)pick=s.frames.length-1;if(pick<0)pick=0;
if(s.frames.length>1)s.frames.forEach((f,i)=>{const b=document.createElement("button");b.type="button";b.textContent=f.label;b.setAttribute("aria-pressed",i===pick);b.onclick=()=>{if(unsent()&&!confirm("You have unsent words here. Leave them?"))return;[...$("tabs").children].forEach(x=>x.setAttribute("aria-pressed",x===b));open(f.url)};$("tabs").append(b)});open(s.frames[pick].url)};
const paint=()=>{[...$("path").children].forEach((l,i)=>{const now=i===s.stage;l.className=(s.skip||[]).includes(i)?"":i<s.stage?"done":now?"now":"";now?l.setAttribute("aria-current","step"):l.removeAttribute("aria-current")});if(s.name)$("name").textContent=s.name;
const own=s.note&&s.mine;if(own){form.querySelector("label").textContent=s.note}else if($("n").value.trim()){$("told").textContent="This was not sent, because the work is already finished. You can copy it into the box for changes."}if(own||!$("n").value.trim())form.hidden=!own;frames();count();document.title=s.title};
const show=(n)=>{const old=s;s=n;got=Date.now();if(n.html!==old.html){$("live").innerHTML=n.html;$("say").textContent=n.title;if(n.title!==old.title){$("told").textContent="";if(!n.frames.length&&!unsent()){view.hidden=true;quiet=false}}}paint()};
const ask=async()=>{clearTimeout(timer);if(!document.hidden){try{const r=await fetch(url,{cache:"no-store"});if(r.ok)show(await r.json())}catch(e){}}timer=setTimeout(ask,["working","waiting","posting"].includes(s.state)?15000:30000)};
view.onload=()=>{const d=doc();if(!d?.body||d.URL==="about:blank")return;if(quiet){quiet=false;ask();return}const m=d.querySelector("main");if(m){m.style.padding="0";m.style.maxWidth="none"}d.body.style.background="transparent";d.querySelectorAll("a[href]").forEach(a=>{if(a.host!==location.host||/\\/desk\\/art\\//.test(a.pathname)){a.target="_blank";a.rel="noopener"}});new ResizeObserver(size).observe(d.body);size();const to=/^(change|publish|schedule)$/.test(jump)&&d.getElementById(jump);if(jump==="schedule")d.getElementById("later")?.click();jump="";if(bring){bring=false;setTimeout(()=>{view.scrollIntoView({behavior:"smooth",block:"start"});view.focus({preventScroll:true})},120)}if(to)setTimeout(()=>to.scrollIntoView(),80);ask()};
document.addEventListener("click",e=>{const o=e.target.closest("[data-open]");if(o){if(unsent()&&!confirm("You have unsent words here. Leave them?"))return;if(o.dataset.on){delete o.dataset.on;o.textContent=o.dataset.was;frames(true);return}o.dataset.was=o.textContent;o.dataset.on="1";o.textContent="Close "+(o.dataset.name||"this");document.querySelectorAll("[data-open]").forEach(x=>{if(x!==o&&x.dataset.on){delete x.dataset.on;x.textContent=x.dataset.was}});[...$("tabs").children].forEach(x=>x.setAttribute("aria-pressed",false));bring=true;open(o.dataset.open);return}const b=e.target.closest("[data-go]");if(!b)return;document.querySelectorAll("[data-go]").forEach(x=>x.disabled=true);b.textContent="One moment...";quiet=true;view.hidden=true;shown="";let n=0;const go=()=>{view.src=b.dataset.go};go();setTimeout(ask,2500);setTimeout(()=>{document.querySelectorAll("[data-go]").forEach(x=>x.disabled=false)},8000)});
form.onsubmit=async(e)=>{e.preventDefault();const b=form.querySelector("button"),t=$("n");b.disabled=true;$("told").textContent="Sending...";try{const r=await fetch(url,{method:"POST",body:new URLSearchParams({note:t.value})}),x=await r.json();$("told").textContent=x.message;if(x.ok)t.value=""}catch(x){$("told").textContent="That did not send. Your words are still here, so please try again."}setTimeout(()=>{b.disabled=false;b.textContent="Send note"},50);ask()};
$("moved").querySelector("button").onclick=()=>frames(true);
paint();if(s.start)open(s.start);setInterval(count,1000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)ask()});timer=setTimeout(ask,8000)})()`;
