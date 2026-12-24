// The only hosts the dashboard's RSS tab reads.
const FEED_HOSTS = new Set(['economictimes.indiatimes.com', 'hr.economictimes.indiatimes.com', 'www.hrkatha.com', 'hrkatha.com']);

export function allowedFeedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && FEED_HOSTS.has(url.hostname) ? url : null;
  } catch (e) {
    return null;
  }
}

// Follows redirects one at a time, so a feed cannot send us to another site.
export async function fetchFeed(value) {
  let url = allowedFeedUrl(value);
  for (let hop = 0; url && hop < 4; hop++) {
    const res = await fetch(url.toString(), { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'manual' });
    if (![301, 302, 303, 307, 308].includes(res.status)) return res;
    url = allowedFeedUrl(new URL(res.headers.get('Location') || '', url).toString());
  }
  return null;
}
