import { need, trackerTime } from "./lib.js";

// The sheet has tens of thousands of rows, newest first. Read only the start of the feed.
export function parseFeed(text, complete) {
  if (complete) { try { const d = JSON.parse(text); return d.items || d.results || []; } catch { return null; } }
  const at = text.search(/"items"\s*:\s*\[/);
  if (at < 0) return null;
  const start = text.indexOf("[", at);
  let end = text.length;
  for (let i = 0; i < 25; i++) {
    end = text.lastIndexOf("}", end - 1);
    if (end <= start) return null;
    try { return JSON.parse(text.slice(start, end + 1) + "]"); } catch { /* step back to an earlier row */ }
  }
  return null;
}
export async function readTracker(env, maxChars = 1200000) {
  const res = await fetch(env.NEWS_TRACKER_API, { signal: AbortSignal.timeout(45000) });
  need(res.ok && res.body, `The News Tracker feed returned ${res.status}.`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "", complete = false;
  while (text.length < maxChars) {
    const { value, done } = await reader.read();
    if (done) { complete = true; break; }
    text += value;
  }
  if (!complete) await reader.cancel().catch(() => {});
  const items = parseFeed(text, complete);
  need(items, "The News Tracker feed could not be read.");
  return { complete, items: items.map((i) => ({ found: i.dateFound || "", time: trackerTime(i.dateFound), headline: i.headline || "", source: i.source || "", link: i.link || "", theme: i.theme || "", format: i.suggestedFormat || "", priority: i.priority || "", verification: i.verification || "", status: i.status || "" })) };
}
