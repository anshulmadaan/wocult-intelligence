// Keeps the editor's capitals. Lowercasing here used to turn "India" into "india".
export function tidyHeadline(text) {
  const s = String(text || '').trim().replace(/\s+/g, ' ');
  // Capitalise a plain lowercase first word, but leave names such as iPhone alone.
  return /^[a-z]+(?![A-Za-z])/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
