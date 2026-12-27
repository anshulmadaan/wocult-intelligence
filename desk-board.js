/* The Desk screen: where every email desk story stands. It reads; it never changes or publishes a story. */
(function () {
  'use strict';
  const FEED = 'https://wocult-claude.anmadaan.workers.dev/desk/board';
  const IST = {timeZone:'Asia/Kolkata'};
  const SHOW = 10;
  const esc = value => escapeHtml(String(value ?? ''));
  const dayKey = t => new Date(t).toLocaleDateString('en-CA',IST);
  function when(value, now = Date.now()) {
    const t = Date.parse(value);
    if (!t) return '';
    const clock = new Date(t).toLocaleTimeString('en-GB',{...IST,hour:'numeric',minute:'2-digit',hour12:true}).toLowerCase();
    const day = dayKey(t)===dayKey(now) ? 'today' : dayKey(t)===dayKey(now-86400000) ? 'yesterday' : new Date(t).toLocaleDateString('en-GB',{...IST,day:'numeric',month:'short'});
    return day+', '+clock;
  }
  const SOCIAL = {'':'Not made yet',requested:'Being made',changes_requested:'Being changed',with_editors:'Ready to post',posting:'Going out',posted:'Posted',post_unsure:'Please check'};
  const chip = (name, state) => `<span class="desk-chip" data-state="${esc(state || 'none')}">${name}: ${esc(SOCIAL[state] || 'Please check')}</span>`;
  const openButton = (s, main) => s.open ? `<a class="btn desk-open${main?' desk-main':''}" href="${esc(s.open)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(s.title)}">Open</a>` : '';
  const row = (s, line, extra = '', main = false) => `<li class="desk-row"><div class="desk-copy"><h3>${esc(s.title)}</h3><p>${line}</p>${extra}</div>${openButton(s,main)}</li>`;
  const PARTS = [
    ['needs','Needs you','No drafts are waiting.', s => row(s, `${esc(s.section)} · Draft ${esc(s.version)} · Since ${esc(when(s.at))}`, '', true)],
    ['hold','On hold','Nothing is on hold.', s => row(s, `Waiting for <strong>${esc(s.company)}</strong> · ${esc(s.by || 'Someone')} asked ${esc(when(s.at))}`)],
    ['writing','Being written','Nothing is being written right now.', s => row(s, `${esc(s.section)} · ${esc(s.doing)} · ${s.by ? 'Asked by '+esc(s.by)+', ' : 'Asked '}${esc(when(s.at))}`)],
    ['published','Published','Nothing has been published yet.', s => row(s, `${esc(s.section)} · ${esc(when(s.at))}${/^https:\/\//.test(s.live || '') ? ` · <a href="${esc(s.live)}" target="_blank" rel="noopener noreferrer">Read it on wocult.com</a>` : ''}`, `<div class="desk-chips">${chip('LinkedIn',s.linkedin)}${chip('Instagram',s.instagram)}</div>`)],
    ['ideas','Ideas not answered','Every idea has been answered.', s => row(s, `${esc(s.section)} · Sent ${esc(when(s.at))}`)]
  ];
  let teardown;
  window.stopDeskBoard = function () {
    if (teardown) teardown();
    teardown = null;
  };
  window.mountDeskBoard = function (root) {
    window.stopDeskBoard();
    if (currentAccessMode !== 'staff' || !isStaffUser(currentUser)) return;
    const uid = currentUser.uid, all = new Set();
    let active = true, timer, data, asking = false, ideasOpen = false;
    const allowed = () => active && currentAccessMode === 'staff' && isStaffUser(currentUser) && currentUser.uid === uid;
    root.innerHTML = `<div class="app-overview desk-board"><header class="app-page-header"><div><h1>Desk</h1><p>Where every email desk story stands. Publishing still needs your code.</p></div>
      <button type="button" class="btn" id="desk-refresh">Refresh</button></header><p id="desk-note" role="status">Loading stories...</p><div id="desk-parts"></div></div>`;
    const parts = root.querySelector('#desk-parts'), note = root.querySelector('#desk-note'), refresh = root.querySelector('#desk-refresh');
    function draw() {
      const focus = parts.contains(document.activeElement) ? document.activeElement.getAttribute('href') || document.activeElement.id : null;
      parts.innerHTML = PARTS.map(([key,title,empty,line]) => {
        const list = data[key] || [], shown = all.has(key) ? list : list.slice(0,SHOW);
        const body = list.length ? `<ul>${shown.map(line).join('')}</ul>${list.length > shown.length ? `<button type="button" class="btn desk-more" id="desk-more-${key}" data-more="${key}">Show all ${list.length}</button>` : ''}` : `<p class="desk-empty">${empty}</p>`;
        const heading = `<h2>${title}</h2><span class="desk-count">${list.length}</span>`;
        return key === 'ideas' ? `<details class="desk-part" id="desk-ideas"${ideasOpen?' open':''}><summary id="desk-ideas-summary">${heading}</summary>${body}</details>` : `<section class="desk-part" data-part="${key}"><header>${heading}</header>${body}</section>`;
      }).join('');
      parts.querySelector('#desk-ideas').ontoggle = e => { ideasOpen = e.target.open; };
      if (focus) [...parts.querySelectorAll('a,button,summary')].find(el => el.getAttribute('href') === focus || el.id === focus)?.focus({preventScroll:true});
    }
    async function load() {
      clearTimeout(timer);
      if (!allowed() || asking) return;
      asking = true;
      try {
        const response = await fetch(FEED,{headers:{Authorization:'Bearer '+await currentUser.getIdToken()},cache:'no-store'});
        const answer = await response.json();
        if (!allowed()) return;
        if (!response.ok) throw new Error(answer.error);
        const changed = JSON.stringify(answer) !== JSON.stringify(data);
        data = answer;
        if (changed) draw();
        note.textContent = 'Updated '+when(new Date().toISOString())+(data.can_open ? '' : '. Only Anshul and Divya can open stories from here.');
        note.className = '';
      } catch (_) {
        if (!allowed()) return;
        note.textContent = data ? 'The latest could not be loaded, so this may be out of date. We will try again in a minute.' : 'The stories could not be loaded. Press Refresh to try again.';
        note.className = 'desk-problem';
      } finally {
        asking = false;
        if (allowed()) timer = setTimeout(() => { if (!document.hidden) load(); },60000);
      }
    }
    const back = () => { if (!document.hidden) load(); };
    parts.onclick = e => { const more = e.target.closest('[data-more]'); if (more) { all.add(more.dataset.more); draw(); } };
    refresh.onclick = () => { note.textContent = 'Checking...'; load(); };
    document.addEventListener('visibilitychange',back);
    teardown = () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange',back); };
    load();
  };
}());
