/* The Desk screen: where every email desk story stands. An editor can give the desk an idea here, drop a draft or bring it back; it never publishes. */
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
  const plan = at => { const t = new Date(at), d = o => t.toLocaleDateString('en-GB',{...IST,...o}); return `${d({weekday:'long',day:'numeric',month:'long'})}, ${t.toLocaleTimeString('en-GB',{...IST,hour:'numeric',minute:'2-digit',hour12:true}).toLowerCase()}`; };
  const SOCIAL = {'':'Not made yet',requested:'Being made',changes_requested:'Being changed',with_editors:'Ready to post',posting:'Going out',posted:'Posted',post_unsure:'Please check'};
  const chip = (name, state) => `<span class="desk-chip" data-state="${esc(state || 'none')}">${name}: ${esc(SOCIAL[state] || 'Please check')}</span>`;
  // LinkedIn or Instagram can be ruled out for one story, made or not, and brought back in the same place.
  const net = (s, kind, name) => { const off = (s.off || []).includes(kind) && !['posting','posted','post_unsure'].includes(s[kind]), open = !['posting','posted','post_unsure'].includes(s[kind]);
    return `<span class="desk-net">${off ? `<span class="desk-chip" data-state="off">${name}: Dropped</span>` : chip(name,s[kind])}${s.open && open ? `<button type="button" class="desk-net-act" id="desk-net-${kind}-${esc(s.id)}" data-net="${kind}" data-way="${off ? 'unskip' : 'skip'}" data-id="${esc(s.id)}" aria-label="${off ? 'Bring back' : 'Drop'} ${name} for ${esc(s.title)}">${off ? 'Bring back' : 'Drop'}</button>` : ''}</span>`; };
  const openButton = (s, main) => s.open ? `<a class="btn desk-open${main?' desk-main':''}" href="${esc(s.open)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(s.title)}">Open</a>` : '';
  let asked = null;
  const act = (s, action, label, words) => s.open ? `<button type="button" class="btn" id="desk-${action}-${esc(s.id)}" data-act="${action}" data-id="${esc(s.id)}" data-version="${esc(s.version)}" aria-label="${esc(words || label+' '+s.title)}">${label}</button>` : '';
  const row = (s, line, extra = '', main = false, buttons = '') => `<li class="desk-row"><div class="desk-copy"><h3>${esc(s.title)}</h3><p>${line}</p>${extra}</div><div class="desk-actions">${buttons}${openButton(s,main)}</div></li>`;
  // Drop asks once more in the same row, because the other editor is told by email.
  const draftRow = (s, line, main) => asked === s.id
    ? row({...s,open:''}, 'Drop this story? It will not be published. You can bring it back later.', '', false, act(s,'keep','Keep it')+act(s,'drop','Yes, drop it'))
    : row(s, line, '', main, act(s,'ask','Drop'));
  const PARTS = [
    ['needs','Needs you','No drafts are waiting.', s => draftRow(s, `${s.given ? '<strong>'+esc(s.given)+'’s idea</strong> · ' : ''}${esc(s.section)} · Draft ${esc(s.version)} · ${s.planned?.story ? `<strong>Goes live ${esc(plan(s.planned.story))}</strong>` : `Since ${esc(when(s.at))}`}`, !s.planned?.story)],
    ['hold','On hold','Nothing is on hold.', s => draftRow(s, `Waiting for <strong>${esc(s.company)}</strong> · ${esc(s.by || 'Someone')} asked ${esc(when(s.at))}`)],
    ['writing','Being written','Nothing is being written right now.', s => row(s, `${s.given ? '<strong>'+esc(s.given)+'’s idea</strong> · ' : ''}${esc(s.section)} · ${esc(s.doing)} · ${s.by ? 'Asked by '+esc(s.by)+', ' : 'Asked '}${esc(when(s.at))}`)],
    ['published','Published','Nothing has been published yet.', s => row(s, `${esc(s.section)} · ${esc(when(s.at))}${/^https:\/\//.test(s.live || '') ? ` · <a href="${esc(s.live)}" target="_blank" rel="noopener noreferrer">Read it on wocult.com</a>` : ''}`, `<div class="desk-chips">${net(s,'linkedin','LinkedIn')}${net(s,'instagram','Instagram')}</div>`)],
    ['ideas','Ideas not answered','Every idea has been answered.', s => row(s, `${s.given ? '<strong>'+esc(s.given)+'’s idea</strong> · ' : ''}${esc(s.section)} · Sent ${esc(when(s.at))}${s.later ? ` · Parked for later by ${esc(s.later)}` : ''}`)],
    ['dropped','Dropped','Nothing has been dropped.', s => row({...s,open:''}, `${esc(s.section)} · Dropped by ${esc(s.by || 'someone')} ${esc(when(s.at))}`, '', false, act(s,'back','Bring back'))]
  ];
  // An editor's own idea (Anshul, 2 January 2027). It becomes a desk story like any other: the draft comes by email, and only the code publishes it.
  const SECTIONS = ['News brief','Affairs (Long View)','Signals','Worklife Playbook','Work Culture','Unwind','Legally Yours'], KEPT = 'wocult-desk-idea';
  const today = () => dayKey(Date.now());
  const ideaForm = () => `<section class="desk-part desk-give"><header><h2>Have an idea of your own?</h2><button type="button" class="btn desk-main" id="desk-give-open" aria-expanded="false" aria-controls="desk-give-form">Give the desk an idea</button></header>
    <form id="desk-give-form" class="growth-form" hidden novalidate><div>
      <label class="wide" for="desk-idea">Your idea<textarea id="desk-idea" name="idea" rows="3" maxlength="2000" placeholder="For example: why people hide their side jobs from their manager"></textarea></label>
      <label class="wide" for="desk-idea-comments">Your comments for the desk (optional)<textarea id="desk-idea-comments" name="comments" rows="3" maxlength="3000" placeholder="The angle, the tone, what to include, what to leave out, a headline you want"></textarea></label>
      <label for="desk-idea-section">Section<select id="desk-idea-section" name="section"><option value="">Not sure, let the desk suggest</option>${SECTIONS.map(s => `<option>${esc(s)}</option>`).join('')}</select></label>
      <label for="desk-idea-aim">When would you like it live? (optional)<input id="desk-idea-aim" name="aim" type="date" min="${today()}"></label>
      <label class="wide" for="desk-idea-link">A link (optional)<input id="desk-idea-link" name="link" type="url" inputmode="url" maxlength="1000" placeholder="https://"></label></div>
      <p class="desk-give-say" id="desk-give-say" role="alert"></p>
      <div class="desk-actions"><button type="button" class="btn desk-main" data-give="draft">Write the draft</button><button type="button" class="btn" data-give="work">Check it first</button><button type="button" class="btn" data-give="close">Close</button></div>
      <p class="desk-give-how"><strong>Write the draft</strong> sends you and the other editor a finished draft by email. <strong>Check it first</strong> sends a worked-up idea with sources, and nothing is written until one of you picks it. Nothing goes live without your code.</p></form></section>`;
  let teardown;
  window.stopDeskBoard = function () {
    if (teardown) teardown();
    teardown = null;
  };
  window.mountDeskBoard = function (root) {
    window.stopDeskBoard();
    if (currentAccessMode !== 'staff' || !isStaffUser(currentUser)) return;
    const uid = currentUser.uid, all = new Set();
    let active = true, timer, data, asking = false;
    const opened = new Set();
    asked = null;
    const allowed = () => active && currentAccessMode === 'staff' && isStaffUser(currentUser) && currentUser.uid === uid;
    root.innerHTML = `<div class="app-overview desk-board"><header class="app-page-header"><div><h1>Desk</h1><p>Where every email desk story stands. Publishing still needs your code.</p></div>
      <button type="button" class="btn" id="desk-refresh">Refresh</button></header>${window.deskGuideTabs ? window.deskGuideTabs() : ''}<div id="desk-stories" role="tabpanel" aria-labelledby="desk-tab-stories"><div id="desk-give" hidden>${ideaForm()}</div><p id="desk-note" role="status">Loading stories...</p><div id="desk-parts"></div></div><div id="desk-guide" role="tabpanel" hidden></div></div>`;
    if (window.wireDeskGuide) window.wireDeskGuide(root, {feed:FEED,allowed,token:() => currentUser.getIdToken()});
    const parts = root.querySelector('#desk-parts'), note = root.querySelector('#desk-note'), refresh = root.querySelector('#desk-refresh'), give = root.querySelector('#desk-give'), giveForm = give.querySelector('form'), giveOpen = give.querySelector('#desk-give-open'), giveSay = give.querySelector('#desk-give-say');
    function draw() {
      const focus = parts.contains(document.activeElement) ? document.activeElement.getAttribute('href') || document.activeElement.id : null;
      parts.innerHTML = PARTS.map(([key,title,empty,line]) => {
        const list = data[key] || [], shown = all.has(key) ? list : list.slice(0,SHOW);
        const body = list.length ? `<ul>${shown.map(line).join('')}</ul>${list.length > shown.length ? `<button type="button" class="btn desk-more" id="desk-more-${key}" data-more="${key}">Show all ${list.length}</button>` : ''}` : `<p class="desk-empty">${empty}</p>`;
        const heading = `<h2>${title}</h2><span class="desk-count">${list.length}</span>`;
        return key === 'ideas' || key === 'dropped' ? `<details class="desk-part" id="desk-${key}" data-fold="${key}"${opened.has(key)?' open':''}><summary id="desk-${key}-summary">${heading}</summary>${body}</details>` : `<section class="desk-part" data-part="${key}"><header>${heading}</header>${body}</section>`;
      }).join('');
      parts.querySelectorAll('[data-fold]').forEach(el => { el.ontoggle = () => { opened[el.open ? 'add' : 'delete'](el.dataset.fold); }; });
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
        give.hidden = !data.can_open;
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
    async function send(action, id, version, kind) {
      if (!allowed()) return;
      clearTimeout(timer);
      asking = true;
      parts.querySelectorAll('[data-act],[data-net]').forEach(el => { el.disabled = true; });
      const name = kind === 'linkedin' ? 'LinkedIn' : 'Instagram';
      note.textContent = kind ? 'Saving...' : action === 'drop' ? 'Dropping the story...' : 'Bringing it back...';
      note.className = '';
      let said = kind ? (action === 'skip' ? `${name} is dropped for this story. Any time set for it is cancelled. Bring it back whenever you like.` : `${name} is back for this story.`) : action === 'drop' ? 'The story was dropped. You can bring it back from the Dropped list below.' : 'The story is back on your list.', bad = false;
      try {
        const response = await fetch(FEED,{method:'POST',headers:{Authorization:'Bearer '+await currentUser.getIdToken()},body:new URLSearchParams(kind ? {action,kind,id} : {action,id,version})});
        const answer = await response.json();
        if (answer.needs) data = answer;
        if (!response.ok) { said = answer.error; bad = true; }
      } catch (_) { said = 'That may not have gone through. Press Refresh to see where the story is.'; bad = true; }
      asking = false;
      if (!allowed()) return;
      asked = null;
      draw();
      if (kind) parts.querySelector(`#desk-net-${kind}-${id}`)?.focus({preventScroll:true});
      note.textContent = said;
      note.className = bad ? 'desk-problem' : '';
      timer = setTimeout(() => { if (!document.hidden) load(); },60000);
    }
    // What is typed is kept in this browser until it is sent, so a closed page or a failed send loses nothing.
    const fields = () => Object.fromEntries([...giveForm.elements].filter(el => el.name).map(el => [el.name,el.value]));
    const keep = () => { try { const v = fields(); if (v.idea || v.comments || v.link) localStorage.setItem(KEPT,JSON.stringify(v)); else localStorage.removeItem(KEPT); } catch (_) {} };
    const openGive = (open, focus = true) => { giveForm.hidden = !open; giveOpen.hidden = open; giveOpen.setAttribute('aria-expanded',String(open)); if (focus) (open ? giveForm.elements.idea : giveOpen).focus({preventScroll:!open}); };
    try { const v = JSON.parse(localStorage.getItem(KEPT) || 'null'); if (v) { Object.entries(v).forEach(([k,x]) => { if (giveForm.elements[k]) giveForm.elements[k].value = x; }); if (giveForm.elements.aim.value && giveForm.elements.aim.value < today()) giveForm.elements.aim.value = ''; openGive(true,false); } } catch (_) {}
    giveForm.oninput = () => { giveSay.textContent = ''; keep(); };
    giveForm.onsubmit = e => e.preventDefault();
    giveOpen.onclick = () => openGive(true);
    const wrong = (text, name) => { giveSay.textContent = text; if (name) giveForm.elements[name].focus(); };
    async function sendIdea(way) {
      if (asking) return wrong('One moment, the page is still loading. Press it again.');
      const v = fields(), draft = way === 'draft';
      if (v.idea.trim().length < 10) return wrong('Write the idea first. One sentence is enough.','idea');
      if (draft && !v.section) return wrong('Choose a section for the draft. If you are not sure, press Check it first and the desk will suggest one.','section');
      if (v.link.trim() && !/^https?:\/\/\S+\.\S+/.test(v.link.trim())) return wrong('The link must be a full web address, starting with https://','link');
      if (v.aim && v.aim < today()) return wrong('Choose a day from today onwards.','aim');
      clearTimeout(timer); asking = true; giveSay.textContent = '';
      const controls = [...giveForm.querySelectorAll('button,input,textarea,select')]; controls.forEach(el => { el.disabled = true; });
      note.textContent = 'Giving it to the desk...'; note.className = '';
      let problem = '';
      try {
        const response = await fetch(FEED,{method:'POST',headers:{Authorization:'Bearer '+await currentUser.getIdToken()},body:new URLSearchParams({...v,action:'idea',way})}), answer = await response.json();
        if (answer.needs) data = answer;
        if (!response.ok) problem = answer.error || 'That did not work.';
      } catch (_) { problem = 'That may not have gone through. Press Refresh and look under Being written before you send it again.'; }
      asking = false;
      if (!allowed()) return;
      controls.forEach(el => { el.disabled = false; });
      timer = setTimeout(() => { if (!document.hidden) load(); },60000);
      if (data) draw();
      if (problem) { note.textContent = ''; return wrong(problem); }
      giveForm.reset(); keep(); openGive(false);
      note.textContent = draft ? 'The desk has your idea and is writing it. The draft will come to both of you by email. You can follow it under Being written.' : 'The desk has your idea and is checking it. The worked-up idea will come to both of you by email. You can follow it under Being written.';
    }
    giveForm.onclick = e => { const b = e.target.closest('[data-give]'); if (!b || e.detail > 1) return; if (b.dataset.give === 'close') openGive(false); else sendIdea(b.dataset.give); };
    const back = () => { if (!document.hidden) load(); };
    parts.onclick = e => { const more = e.target.closest('[data-more]'); if (more) { all.add(more.dataset.more); draw(); }
      const one = e.target.closest('[data-net]'); if (one && !asking && e.detail <= 1) { send(one.dataset.way,one.dataset.id,0,one.dataset.net); return; }
      const button = e.target.closest('[data-act]');
      // The second click of a double-click lands on the new buttons, so it is ignored.
      if (!button || asking || e.detail > 1) return;
      const {act:action,id,version} = button.dataset;
      if (action === 'ask' || action === 'keep') {
        asked = action === 'ask' ? Number(id) : null;
        draw();
        parts.querySelector(action === 'ask' ? '#desk-keep-'+id : '#desk-ask-'+id)?.focus({preventScroll:true});
      } else send(action,id,version);
    };
    refresh.onclick = () => { note.textContent = 'Checking...'; load(); };
    document.addEventListener('visibilitychange',back);
    teardown = () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange',back); };
    load();
  };
}());
