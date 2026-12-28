// Reels. After LinkedIn an editor chooses a post or a reel. For a reel they say what story it should tell, Claude checks
// the facts and writes a scene by scene script, and the editors read it in the story window before any video is made.
// (Anshul, 28 December 2026.)
import { escapeHtml } from "./lib.js";

export const LENGTHS = [30, 45, 60], MOODS = ["Choose for me", "Calm", "Hopeful", "Serious", "Lively"];
export const HOW_REEL = "An editor wants a reel for Instagram from this live story, and their brief says how to tell it. Write the script only; no video is made now. Read the 'Style' tab and the headline rules in the rulebook, then the live story, then the brief. Follow the brief's order and use its examples. The first scene must say in three seconds what the reel is about, so nobody mistakes it for something else. One idea in each scene, in few and clever words that people in India use every day, and enough time to read them. The brief can ask for facts that are not in the story: check each one today at its original source, or in two good reports if there is none, list it in checked_facts with its link, and put a short source line on that scene. Say reported, estimated or proposed where that is what it is, and never present a proposal as a rule. If something in the brief is wrong, out of date or cannot be confirmed, do not use it, and say so in the note. No invented people or quotes, no em dashes. Keep within the length asked for. Send it with desk_send_reel (load it with ToolSearch if it is not loaded). If it cannot be done, call desk_send_note with the claim and explain why. Do not change the story, Webflow or the Pitch log.";

export function readBrief(form, code) {
  const clean = (k, max) => { const v = String(form.get(k) || "").trim().slice(0, max); return code ? v.split(code).join("").trim() : v; };
  const seconds = Number(form.get("seconds")), music = String(form.get("music") || "");
  return { story: clean("story", 4000), avoid: clean("avoid", 1000), seconds: LENGTHS.includes(seconds) ? seconds : 45, music: MOODS.includes(music) ? music : MOODS[0] };
}
export const briefText = (b) => [b.story, `Length: up to ${b.seconds} seconds.`, `Music: ${b.music}.`, b.avoid && `Leave out: ${b.avoid}`].filter(Boolean).join("\n\n");

// The fields for a new reel. They open in the same window, under the question.
export const reelForm = (action, b = {}) => `<form method="post"${action ? ` action="${escapeHtml(action)}"` : ""}><label for="story">What story should the reel tell?</label><p style="margin:0 0 8px">Say where to start, the points in order, and any example or number you want in it. Speak it or type it, in your own words. We check every fact before using it.</p><textarea id="story" name="story" maxlength="4000" required style="min-height:190px" placeholder="For example: start with the price. Then what is happening with H-1B visas, with IBM as the example. Then the higher minimum salary and the 60 days. End with what it costs to come home.">${escapeHtml(b.story || "")}</textarea><label for="seconds">How long can it be?</label><select id="seconds" name="seconds" style="font:inherit;padding:10px;border:1px solid #6B665F;border-radius:4px;background:#fff">${LENGTHS.map((n) => `<option value="${n}"${n === (b.seconds || 45) ? " selected" : ""}>Up to ${n} seconds</option>`).join("")}</select><label for="music">How should the music feel?</label><select id="music" name="music" style="font:inherit;padding:10px;border:1px solid #6B665F;border-radius:4px;background:#fff">${MOODS.map((m) => `<option${m === b.music ? " selected" : ""}>${m}</option>`).join("")}</select><label for="avoid">Anything to leave out? (optional)</label><textarea id="avoid" name="avoid" maxlength="1000" style="min-height:70px">${escapeHtml(b.avoid || "")}</textarea><button>Write the reel</button></form>`;

const clock = (n) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, "0")}`;
export const reelSeconds = (r) => r.scenes.reduce((n, x) => n + x.seconds, 0);
// The script as the editors read it.
export function reelScript(r) {
  let at = 0;
  const scenes = r.scenes.map((x, n) => { const from = at; at += x.seconds; return `<li style="border-top:1px solid #CFC7BA;padding:14px 0;list-style:none"><p style="margin:0;color:#6B665F">Scene ${n + 1} · ${clock(from)} to ${clock(at)}</p><p style="margin:6px 0 0;font:700 22px/1.35 Merriweather,Georgia,serif">${escapeHtml(x.words)}</p>${x.detail ? `<p style="margin:6px 0 0">${escapeHtml(x.detail)}</p>` : ""}<p style="margin:6px 0 0;color:#6B665F">We see: ${escapeHtml(x.picture)}</p>${x.source ? `<p style="margin:6px 0 0;color:#6B665F">${escapeHtml(x.source)}</p>` : ""}</li>`; }).join("");
  const facts = r.checked_facts?.length ? `<h2 class="part">Facts we checked that are not in the story</h2><ul>${r.checked_facts.map((f) => `<li>${escapeHtml(f.fact)} <a href="${escapeHtml(f.url)}" target="_blank" rel="noopener">${escapeHtml(f.source)}</a></li>`).join("")}</ul>` : "";
  return `<p>${Math.round(at)} seconds · Music: ${escapeHtml(r.music)}</p><ol style="padding:0;margin:18px 0 0">${scenes}</ol>${facts}<h2 class="part">Caption</h2><textarea id="caption" rows="9" readonly>${escapeHtml(r.caption)}</textarea>`;
}
