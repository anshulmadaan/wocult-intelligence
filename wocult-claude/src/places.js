// Where a story appears on wocult.com. Each area on the site is fed by switches on the story in Webflow.
// The editors pick from these names when they publish, and the desk sets the switches.
const CAT = { unwind: "d1bd863cfa5657aa9fe06a82a5162158", playbook: "ba16508a03075b028487814ffc169e5e" };
const PART = { culture: "38d370f21c30a067ea3e297fa06dfd81", depth: "55a53c372c24b3cc5997a9a6be0299c3", careers: "48951731ae4b342c23215edf1b45fda6", explainers: "e014816e651ec4a92f15937faa79c49e" };
// Every Unwind story belongs to one of these three, and each has its own page (Anshul, 29 December 2026).
export const SHELF = { ac8180d46d8ed3f2fdbac115000ceb22: "5 minutes", "7646ba6daeb6d67686df000ae5f33dc0": "An evening", "5c61173a885a75cd0a9ec10c604c75c7": "The weekend" };

// Spots that hold one story at a time. `is` finds the story there now; `off` takes it out.
export const SPOTS = {
  hot: { name: "What's Hot, the lead story on the front page", is: (f) => f.hot === true, off: { hot: false } },
  "Work Culture": { name: "Featured in Work Culture, the large story in that block on the front page", is: (f) => f["section-lead"] === true && f["affairs-page-section"] === PART.culture, off: { "section-lead": false } },
  "Worklife Playbook": { name: "Featured in Playbook, the large story in that block on the front page", is: (f) => f["section-lead"] === true && f.category === CAT.playbook, off: { "section-lead": false } },
  Unwind: { name: "Featured in Unwind, This week's story on the Unwind page", is: (f) => f["section-lead"] === true && f.category === CAT.unwind, off: { "section-lead": false } },
  "Affairs (Long View)": { name: "Featured in Affairs, the top story on the Affairs page", is: (f) => f["featured-on-affairs"] === true, off: { "featured-on-affairs": false } }
};

// A news brief can also lead Affairs or be What's Hot (Anshul, 2 January 2027). It shares those spots with the
// longer stories: the site shows a brief and a longer story from two lists, so only one of them may hold a spot.
export const spotOf = (section) => (section === "News brief" ? "Affairs (Long View)" : section);

// The usual spot for a story, and the switches that put it there.
export function usual(section, f = {}, ready = true) {
  if (section === "News brief") return { name: "Latest News on the front page, and the News and Affairs pages. The newest brief is on top", set: {} };
  if (section === "Work Culture") return { name: `Work Culture on the front page, ${ready ? "one of the two smaller stories" : "the large story until a newer one arrives"}`, set: { trending: true, "affairs-page-section": PART.culture, "section-lead": false } };
  if (section === "Worklife Playbook") return { name: `The Working Life Playbook on the front page, ${ready ? "one of the two smaller stories" : "the large story until a newer one arrives"}`, set: { "section-lead": false } };
  if (section === "Signals") return { name: "Signals on the front page, with the three newest", set: {} };
  if (section === "Legally Yours") return { name: "Legally Yours on the front page, with the three newest", set: { "show-on-front-page": true } };
  if (section === "Unwind") return { name: `The Unwind page, on the shelf called ${SHELF[f["unwind-time"]] || "The weekend"}`, set: { "section-lead": false, ...(!SHELF[f["unwind-time"]] && { "unwind-time": "5c61173a885a75cd0a9ec10c604c75c7" }) } };
  const part = f["affairs-page-section"], kept = [PART.careers, PART.explainers].includes(part);
  return { name: `The Affairs page, under ${part === PART.careers ? "Career & Economy" : part === PART.explainers ? "Explainers" : "The long view"}`, set: { "featured-on-affairs": false, ...(!kept && { "affairs-page-section": PART.depth }) } };
}

// Turns the editors' two answers into switches. Anything not offered for this section falls back to the usual spot.
export function place(section, f, { spot, front } = {}, ready = true, news = false) {
  const key = spotOf(section), base = usual(section, f, ready), lead = spot === "lead" && offered(section, ready, news) && SPOTS[key], set = { ...base.set }, takes = [], names = section === "News brief" || !lead ? [base.name] : [];
  if (lead) { Object.assign(set, key === "Affairs (Long View)" ? { "featured-on-affairs": true } : { "section-lead": true }); takes.push(key); names.push(lead.name); }
  if (front === "hot" && canHot(section, ready, news)) { set.hot = true; takes.push("hot"); names.push(SPOTS.hot.name); }
  if (canPick(section) && front === "pick") { set["editor-pick"] = true; names.push("Editor's Pick on the front page"); }
  return { set, takes, names };
}
// The three Featured spots and What's Hot need the page order that uses the Section lead switch.
// Until that page design is live, only the Affairs top story and Editor's Pick are offered.
// A news brief needs the page design with its own two blocks, switched on by news_leads_ready.
export const offered = (section, ready, news = false) => (section === "News brief" ? news : ready || section === "Affairs (Long View)");
export const canHot = (section, ready, news = false) => (section === "News brief" ? news : ready);
export const canPick = (section) => !["News brief", "Unwind"].includes(section);
