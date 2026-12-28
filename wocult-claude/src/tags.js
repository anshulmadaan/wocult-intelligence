// LinkedIn company pages the desk can tag in a post. A name must be written exactly as on the page.
// The number comes from the page's own "employees" link and is given by an editor. Never guess one: a wrong number tags someone else.
// People cannot be tagged from here: a company page can tag only people who follow it, and Buffer needs an ID we cannot look up.
export const PAGES = {
  "People's Archive of Rural India": { id: "13644131", vanity: "people-s-archive-of-rural-india" }, // Anshul, 28 December 2026
  "Kutch Mahila Vikas Sangathan (KMVS)": { id: "14529799", vanity: "kmvs" } // Anshul, 28 December 2026
};
export const PAGE_NAMES = Object.keys(PAGES);
// Buffer marks a tag by where the name starts in the finished text and how long it is.
export function annotations(text, names = []) {
  return names.map((name) => {
    const p = PAGES[name], start = p ? text.lastIndexOf(name) : -1;
    if (start < 0) throw new Error(`The tag for ${name} does not match the words of the post.`);
    return { id: p.id, entity: `urn:li:organization:${p.id}`, start, length: name.length, link: `https://www.linkedin.com/company/${p.vanity}`, localizedName: name, vanityName: p.vanity };
  }).sort((a, b) => a.start - b.start);
}
