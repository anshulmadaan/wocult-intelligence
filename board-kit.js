/* What the newer desk screens share: signing in to the feed, saying what happened, and never redrawing a form under someone's hands. */
(function () {
  'use strict';
  const FEED = 'https://wocult-claude.anmadaan.workers.dev/desk/board?view=', IST = {timeZone:'Asia/Kolkata'};
  const esc = value => escapeHtml(String(value ?? '')), num = value => Number(value || 0).toLocaleString('en-IN');
  const day = (value, o = {day:'numeric',month:'long'}) => new Date(String(value).slice(0,10)+'T00:00:00Z').toLocaleDateString('en-GB',{...o,timeZone:'UTC'});
  const link = (url, words) => /^https:\/\//.test(url || '') ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(words)}</a>` : esc(words);
  const btn = (words, data, main = false, label = '') => `<button type="button" class="btn${main?' desk-main':''}" ${Object.entries(data).map(([k,v]) => `data-${k}="${esc(v)}"`).join(' ')}${label ? ` aria-label="${esc(label)}"` : ''}>${esc(words)}</button>`;
  const field = (name, label, value, o = {}) => `<label${o.wide?' class="wide"':''}>${label}${o.options ? `<select name="${name}">${o.options.map(([k,v]) => `<option value="${esc(k)}"${k===value?' selected':''}>${esc(v)}</option>`).join('')}</select>` : o.area ? `<textarea name="${name}" rows="${o.rows || 3}" maxlength="${o.max || 600}">${esc(value)}</textarea>` : `<input name="${name}" type="${o.type || 'text'}" value="${esc(value)}" maxlength="${o.max || 160}"${o.must ? ' required' : ''}>`}</label>`;
  const busy = (j, who = 'desk') => j && j.status === 'requested' ? (j.stuck ? `<p class="desk-problem">The desk could not finish this. ${btn('Clear it',{answer:'close',id:j.id})}</p>` : `<p class="growth-busy">${j.working ? `The ${who} is working on it.` : `Asked. The ${who} will start in a few minutes.`} You will get an email.</p>`) : '';
  const nothing = j => j && j.result && j.result.nothing_found ? `<p>${esc(j.result.nothing_found)} ${btn('Close',{answer:'close',id:j.id})}</p>` : '';
  const today = () => new Date().toLocaleDateString('en-CA',IST);
  // view: name of the feed. shape: the key its data sits under. show(data) draws. editing(): true while a form is open.
  function feed(view, shape, o) {
    const uid = currentUser.uid; let active = true, timer, data, asking = false;
    const allowed = () => active && currentAccessMode === 'staff' && isStaffUser(currentUser) && currentUser.uid === uid;
    async function call(fields) {
      const response = await fetch(FEED+view,{...(fields && {method:'POST',body:fields instanceof URLSearchParams ? fields : new URLSearchParams(fields)}),headers:{Authorization:'Bearer '+await currentUser.getIdToken()},cache:'no-store'}), answer = await response.json();
      const fresh = answer[shape] && {...answer,[shape]:{...(data && data[shape]),...answer[shape]}}, changed = fresh && JSON.stringify(fresh) !== JSON.stringify(data); if (fresh) data = fresh;
      if (!response.ok) throw Object.assign(new Error(answer.error),{said:Boolean(answer[shape])});
      return changed;
    }
    const again = () => { clearTimeout(timer); if (allowed()) timer = setTimeout(() => { if (!document.hidden) load(); },o.every || 60000); };
    async function load() {
      clearTimeout(timer); if (!allowed() || asking) return; asking = true;
      try { const changed = await call(); if (allowed()) { if (changed && !o.editing()) o.show(data); o.tell(o.loaded ? o.loaded(data) : ''); } }
      catch (_) { if (allowed()) o.tell(data ? 'The latest could not be loaded. We will try again in a minute.' : 'This page could not be loaded. Press Refresh to try again.',true); }
      finally { asking = false; again(); }
    }
    async function send(fields, busyText, done) {
      if (asking || !allowed()) return false; asking = true; clearTimeout(timer); o.tell(busyText); let ok = false;
      try { await call(fields); ok = true; } catch (error) { if (allowed()) { const text = error.said ? error.message : 'That may not have gone through. Press Refresh to check.', wrong = document.querySelector('.growth-form [data-wrong]'); if (wrong) wrong.textContent = text; o.tell(text,true); } }
      asking = false; if (allowed()) { if (ok) { o.show(data); o.tell(done); } again(); } return ok;
    }
    const back = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange',back);
    return {load, send, get data() { return data; }, stop() { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange',back); }};
  }
  const copy = async (text, tell) => { try { await navigator.clipboard.writeText(text); tell('Copied.'); } catch (_) { tell('Your browser did not allow copying. Select the words and copy them.',true); } };
  window.boardKit = {esc,num,day,link,btn,field,busy,nothing,today,feed,copy,IST,staff:() => currentAccessMode === 'staff' && isStaffUser(currentUser)};
}());
