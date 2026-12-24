import { httpUrl, need, safeBody, slugOk, stripHtml, ToolError } from "./lib.js";

const BEATS = {
  "companies": "26b338ed973fe5a8e9723ee27c3cab91", "new jobs": "8a9188ad0192ce310bd9257582c1023b",
  "layoffs": "86e2769a55224948009e72cd807be288", "pay and benefits": "d7848449825b79b04c003d8099ec052c",
  "ai at work": "3710b9c1e048787e8cbd898a0a33e53f", "policy and economy": "517b81d814d4420e12e5f16b1778758f",
  "leadership": "c2d8a432de6795e2b54a38f6cf528470", "entrepreneurship": "227d8b629942ea8e036037b07637ee05",
  "workplace culture": "169e2cfd9c6726e4f3c9a9acdad2e19e", "diversity & inclusion": "b64ca2853885e52d1fa5552e4bf2e274",
  "power & politics": "8bf0805fc2a0b74eae53e20f1c3450df", "diaspora": "3db495c7e94bf389598c836d62788aea",
  "future of work": "5cc8138d132a38d9b3f56a158cf63694"
};
export const BEAT_NAMES = Object.keys(BEATS);
export function beatName(value) {
  const v = String(value || "").trim().toLowerCase();
  if (BEATS[v]) return v;
  const rules = [[/layoff|redundan|job cut/, "layoffs"], [/hir|job/, "new jobs"], [/pay|salary|benefit/, "pay and benefits"], [/\bai\b/, "ai at work"], [/policy|econom|labou?r/, "policy and economy"], [/women|gender|diversity|inclusion/, "diversity & inclusion"], [/wellbeing|well-being|safety|workplace|culture/, "workplace culture"], [/leader/, "leadership"], [/compan/, "companies"]];
  return rules.find(([re]) => re.test(v))?.[1] || "future of work";
}
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== ""));
const iso = (v) => { const d = new Date(v); need(v && !Number.isNaN(d.getTime()), "The publication date is missing or invalid."); return d.toISOString(); };

export const isNews = (s) => s.contentType === "news_brief" || s.cmsType === "news" || /news_brief/.test(s.sourceType || "");

// Same field names and date handling as the existing Worker, so the news date setup is unchanged.
export function webflowFields(s) {
  need(String(s.title || "").trim(), "The story needs a title.");
  need(slugOk(s.slug), "The slug may contain only lowercase letters, numbers and hyphens.");
  need(stripHtml(s.body), "The story needs a body.");
  safeBody(s.body);
  need(!s.imageUrl || httpUrl(s.imageUrl), "The image link must be a web address.");
  const seo = String(s.seoDescription || "").trim();
  need(seo.length <= 250, "The SEO description must be 250 characters or fewer.");
  if (isNews(s)) {
    const date = iso(s.publishedDate || s.publishDate);
    need(!s.sourceUrl || httpUrl(s.sourceUrl), "The source link must be a web address.");
    return compact({ name: s.title.trim(), slug: s.slug, standfirst: s.standfirst || s.shortIntro, body: s.body, beat: BEATS[beatName(s.beat)], "published-date": date, "published-iso": date, "source-name": s.sourceName, "source-url": s.sourceUrl, "seo-description": seo || String(s.standfirst || "").slice(0, 249), "news-image": s.imageUrl });
  }
  const brief = String(s.shortBrief || "").trim();
  need(brief.length >= 150 && brief.length <= 180, `The short brief must be 150 to 180 characters. It is ${brief.length}.`);
  need(String(s.storyIntro || "").length <= 500, "The story intro must be 500 characters or fewer.");
  need(String(s.excerpt || "").length <= 500, "The excerpt must be 500 characters or fewer.");
  return compact({ name: s.title.trim(), slug: s.slug, "sub-title-heading": s.subtitle || s.standfirst, "seo-description": seo, "40-word-intro": s.intro40, "story-intro": s.storyIntro, excerpt: s.excerpt, "four-line-intro": brief, body: s.body, "publish-date": iso(s.publishDate || s.publishedDate), "post-image": s.imageUrl, writer: s.writer || s.writerName });
}

export function webflow(env) {
  const collection = (s) => (isNews(s) ? env.WEBFLOW_NEWS_COLLECTION_ID : env.WEBFLOW_POSTS_COLLECTION_ID);
  const call = async (path, init = {}) => {
    need(env.WEBFLOW_TOKEN, "The Webflow token has not been added to this Worker yet.");
    const res = await fetch(`https://api.webflow.com/v2/collections/${path}`, { ...init, headers: { Authorization: `Bearer ${env.WEBFLOW_TOKEN}`, "Content-Type": "application/json", accept: "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ToolError(`Webflow refused the request (${res.status}): ${JSON.stringify(data.details || data.message || "").slice(0, 400)}`);
    return data;
  };
  return {
    collection,
    async findBySlug(s) {
      const data = await call(`${collection(s)}/items?slug=${encodeURIComponent(s.slug)}&limit=1`);
      return (data.items || []).find((i) => i.fieldData?.slug === s.slug) || null;
    },
    // Always a draft. This file has no publish call.
    createDraft: (s) => call(`${collection(s)}/items`, { method: "POST", body: JSON.stringify({ fieldData: webflowFields(s), isDraft: true, isArchived: false }) })
  };
}
