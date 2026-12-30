/* The Today screen: what needs an editor, the one thing worth doing, and the road to June. It can ask for a follow-up idea; it never publishes. */
(function () {
  'use strict';
  const FEED = 'https://wocult-claude.anmadaan.workers.dev/desk/board', IST = {timeZone:'Asia/Kolkata'};
  const esc = value => escapeHtml(String(value ?? ''));
  const num = value => Number(value).toLocaleString('en-IN');
  const dayKey = t => new Date(t).toLocaleDateString('en-CA',IST);
  const clock = t => new Date(t).toLocaleTimeString('en-GB',{...IST,hour:'numeric',minute:'2-digit',hour12:true}).toLowerCase();
  function when(value, now = Date.now()) {
    const t = Date.parse(value); if (!t) return '';
    const day = dayKey(t)===dayKey(now) ? 'today' : dayKey(t)===dayKey(now-86400000) ? 'yesterday' : dayKey(t)===dayKey(now+86400000) ? 'tomorrow' : new Date(t).toLocaleDateString('en-GB',{...IST,day:'numeric',month:'long'});
    return day+', '+clock(t);
  }
  const WORDS = ['Nothing is waiting for you','One thing is waiting for you','Two things are waiting for you','Three things are waiting for you','Four things are waiting for you','Five things are waiting for you','Six things are waiting for you','Seven things are waiting for you','Eight things are waiting for you','Nine things are waiting for you'];
  // What each thing is, in the words on its label.
  const KIND = {story:'Web story',linkedin:'LinkedIn post',instagram:'Instagram post',podcast:'Podcast answers',writer:'Guest story',partner:'Partner',talk:'Conversation',edition:'The Upper Hand'};
  function everything(data, sent) {
    const skips = data.today.skips || {}, finished = data.today.completed || {}, list = data.needs.filter(s => !s.planned?.story).map(s => ({...s, kind:'story', why:`${esc(s.section)}. Draft ${esc(s.version)}, ready since ${esc(when(s.at))}. Not published yet.`, act:'Read the draft'}));
    // A story with a time set can have posts that are ready before it is live.
    for (const s of [...data.published,...data.needs.filter(x => x.planned?.story)]) for (const kind of ['linkedin','instagram']) {
      const name = kind === 'linkedin' ? 'LinkedIn' : 'Instagram', live = /^https:\/\//.test(s.live || '') ? `<a href="${esc(s.live)}" target="_blank" rel="noopener noreferrer">The web story</a>` : 'The web story', gone = skips[kind+':'+s.id];
      if (s[kind] === 'with_editors' && !s.planned?.[kind]) list.push({...s, kind, gone, why:`${live} is already live. This ${name} post has not gone out yet.`, act:'See the post'});
      if (s[kind] === 'post_unsure') list.push({...s, kind, fixed:true, why:`${live} is already live. We could not confirm that this ${name} post went out.`, act:'Check it'});
    }
    for (const p of data.today.partners_due || []) list.push({id:p.id, title:p.name, kind:'partner', fixed:true, why:`${esc(p.next_step || 'Decide the next step')}. This was due by ${esc(new Date(p.next_date+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',timeZone:'UTC'}))}.`});
    for (const t of data.today.talks_due || []) list.push({id:t.id, title:t.name, kind:'talk', fixed:true, why:`${esc(t.next_step || 'Decide the next step')}. This was due by ${esc(new Date(t.next_date+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',timeZone:'UTC'}))}.`});
    const e = data.today.edition_due; if (e) list.push({id:e.no, title:`Edition ${e.no} goes out on ${new Date(e.goes_on+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})}`, kind:'edition', fixed:true, why:e.status === 'ready' ? 'It is ready.' : e.left ? `${e.left === 1 ? 'One thing is' : num(e.left)+' things are'} left to do.` : 'Everything is in place. Mark it ready.'});
    sent.forEach((r,n) => { if (r.kind === 'unsent') return; const past = x => x && r.time <= Date.parse(x.at) ? x : null, gone = past(skips[r.kind+':'+r.id]), over = past(finished[r.kind+':'+r.id]); list.push({id:r.id, title:r.title, kind:r.kind, sent:n, gone, over, why:esc(r.meta), act:'Open'}); });
    for (const s of data.published) for (const kind of ['linkedin','instagram']) if (s[kind] === 'posted' && finished[kind+':'+s.id]) list.push({...s, kind, over:finished[kind+':'+s.id], act:'See the post'});
    return list;
  }
  // One entry for each story, whatever is waiting in it (Anshul, 30 December 2026). Everything else has an entry of its own.
  const WEB = ['story','linkedin','instagram'];
  function waiting(data, sent) {
    const from = new Map([...data.needs,...data.published].map(s => [s.id,s])), out = [], seen = new Map();
    for (const x of everything(data,sent).filter(s => !s.gone && !s.over)) {
      if (!WEB.includes(x.kind)) { out.push(x); continue; }
      if (!seen.has(x.id)) { const card = {...from.get(x.id),card:true,kind:'web',items:[]}; seen.set(x.id,card); out.push(card); }
      seen.get(x.id).items.push(x);
    }
    return out;
  }
  const PLAN = {story:'Web story',linkedin:'LinkedIn',instagram:'Instagram reminder',reel:'Reel reminder'};
  const PAGE = {partner:'growth',talk:'talks',edition:'upper'};
  const NAMES = {ash:'Anshul',divya:'Divya'};
  const ASK = {story:'Drop this web story? It will not be published. You can bring it back below.',linkedin:'Drop this LinkedIn post? The web story stays live. You can bring the post back below.',instagram:'Drop this Instagram post? The web story stays live. You can bring the post back below.',podcast:'Take this off your list? The answers are kept in Podcast. You can bring it back below.',writer:'Take this off your list? The story is kept in Guest writers. You can bring it back below.'};
  const key = s => s.kind+':'+s.id;
  const label = s => `<span class="today-kind" data-kind="${s.kind}">${KIND[s.kind]}</span>`;
  const act = (s, action, words, extra = '') => `<button type="button" class="btn${extra}" id="today-${action}-${esc(s.kind)}-${esc(s.id)}" data-do="${action}" data-key="${esc(key(s))}" data-version="${esc(s.version ?? 0)}" aria-label="${esc(words)}: ${esc(KIND[s.kind])}, ${esc(s.title)}">${esc(words)}</button>`;
  function row(s, first, may, asked) {
    const sure = asked === key(s), open = PAGE[s.kind] ? `<button type="button" class="btn" data-page="${PAGE[s.kind]}" aria-label="Open: ${esc(s.title)}">Open</button>` : s.sent !== undefined ? `<button type="button" class="btn" data-sent="${s.sent}" aria-label="Open: ${esc(s.title)}">Open</button>` : s.open ? `<a class="btn desk-open${first?' desk-main':''}" href="${esc(s.open)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.act)}: ${esc(s.title)}">${esc(s.act)}</a>` : '';
    return `<li class="desk-row"><div class="desk-copy">${label(s)}<h3>${esc(s.title)}</h3><p>${sure ? ASK[s.kind] : s.why}</p></div><div class="desk-actions">${sure ? act(s,'keep','Keep it')+act(s,'drop','Yes, drop it') : (may && !s.fixed ? act(s,'ask','Drop') : '')+(may && s.kind !== 'story' && !PAGE[s.kind] ? act(s,'done','Complete') : '')+open}</div></li>`;
  }
  // The buttons that are needed less often are under More, one line for each part of the story.
  const card = (s, first, may, asked) => window.boardKit.storyCard(s,{words:'Open',main:first,more:may && s.items.filter(x => !x.fixed).map(x => window.boardKit.moreRow(window.boardKit.NET[x.kind],asked === key(x) ? ASK[x.kind] : '',asked === key(x) ? act(x,'keep','Keep it')+act(x,'drop','Yes, drop it') : act(x,'ask',x.kind === 'story' ? 'Drop the story' : 'Not doing it')+(x.kind === 'story' ? '' : act(x,'done','Already posted')))).join('')});
  const fold = (id, title, list, by, action, words, may) => list.length ? `<details class="desk-part" id="today-${id}" data-fold="${id}"><summary id="today-${id}-summary"><h2>${title}</h2><span class="desk-count">${list.length}</span></summary><ul>${list.map(s => `<li class="desk-row"><div class="desk-copy">${label(s)}<h3>${esc(s.title)}</h3><p>${by} ${esc(s.by || 'someone')} ${esc(when(s.when))}</p></div>${may ? `<div class="desk-actions">${act(s,action,words)}</div>` : ''}</li>`).join('')}</ul></details>` : '';
  function goal(name, now, target, unit = '', less = false) {
    const known = now !== null && now !== undefined, far = known ? Math.min(100, less ? (now <= target ? 100 : target/now*100) : now/target*100) : 0;
    return `<li><div class="today-goal-name">${name}</div><div class="today-goal-now">${known ? num(now)+unit : 'Not known yet'}</div><div class="today-bar" aria-hidden="true"><span style="width:${far.toFixed(1)}%"></span></div><p>Goal: ${less?'under ':''}${num(target)}${unit}</p></li>`;
  }
  function draw(root, data, calendar, sent, asked) {
    const unsent = sent.filter(r => r.kind === 'unsent').length, list = waiting(data,sent), recent = Date.now()-14*86400000;
    const dropped = [...data.dropped.map(s => ({...s,kind:'story',when:s.at,by:s.by})), ...everything(data,sent).filter(s => s.gone && !s.over).map(s => ({...s,when:s.gone.at,by:NAMES[s.gone.who]}))].filter(s => Date.parse(s.when) > recent).sort((x,y) => x.when < y.when ? 1 : -1);
    const over = everything(data,sent).filter(s => s.over && Date.parse(s.over.at) > recent).map(s => ({...s,when:s.over.at,by:NAMES[s.over.who]})).sort((x,y) => x.when < y.when ? 1 : -1);
    const t = data.today, g = t.goals, live = `<strong>${num(t.done.live)} ${t.done.live===1?'story':'stories'}</strong> went live`;
    const top = t.top && data.can_open, followed = t.top && t.top.asked;
    const {dayOf,clockOf} = window.boardKit, soon = at => `${dayOf(at)}, ${clockOf(at)}`;
    // Times already set, one line for each story, the next one first.
    const planned = [...data.needs,...data.published].map(s => ({title:s.title,times:Object.entries(s.planned || {}).sort((x,y) => x[1] < y[1] ? -1 : 1)})).filter(s => s.times.length).sort((x,y) => x.times[0][1] < y.times[0][1] ? -1 : 1);
    const coming = [...[...planned.slice(0,4).map(s => ({at:s.times[0][1], label:soon(s.times[0][1]), text:`<strong>${esc(s.title)}</strong><br>${s.times.map(([net,at],n) => PLAN[net]+(n ? ', '+esc(soon(at).replace(/^To/,'to')) : '')).join('. ')}`})), {at:t.next_scan, label:soon(t.next_scan), text:'Next set of story ideas'}].sort((x,y) => Date.parse(x.at)-Date.parse(y.at)), ...data.hold.map(s => ({label:'On hold', text:`<strong>${esc(s.title)}</strong><br>Waiting for ${esc(s.company)}`})), ...calendar.map(c => ({label:new Date(c.when).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}), text:esc(c.title)}))];
    const past = [['done','Completed',over,'Completed by','reopen','Undo'],['dropped','Dropped',dropped,'Dropped by','back','Bring back']];
    root.innerHTML = `<p class="today-date">${esc(new Date().toLocaleDateString('en-GB',{...IST,weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</p>
      <h1 class="today-title">${WORDS[list.length] || num(list.length)+' things are waiting for you'}</h1>
      <p class="today-done">Today so far: ${live}, <strong>${num(t.done.posts)}</strong> ${t.done.posts===1?'post':'posts'} went out and <strong>${num(t.done.ideas)}</strong> ${t.done.ideas===1?'idea':'ideas'} arrived.</p>
      <section class="desk-part" aria-labelledby="today-waiting"><header><h2 id="today-waiting">Waiting for you</h2><span class="desk-count">${list.length}</span></header>${list.length ? `<ul>${list.map((s,n) => (s.card ? card : row)(s,!n,data.can_open,asked)).join('')}</ul>` : '<p class="desk-empty">You are up to date.</p>'}<p class="desk-empty">${data.can_open ? 'Nothing goes live without your 6-digit code.' : 'Only Anshul and Divya can open these.'} New ideas are on <button type="button" class="today-link" data-go="desk">Desk</button>.${unsent ? ` There ${unsent===1 ? 'is 1 message' : `are ${unsent>19 ? '20 or more' : unsent} messages`} in <button type="button" class="today-link" data-screen="showUnsentAdmin">UNSENT</button>.` : ''}</p></section>
      <section class="desk-part" aria-labelledby="today-coming"><header><h2 id="today-coming">Coming up</h2>${planned.length ? '<button type="button" class="today-link" data-go="schedule">Schedule</button>' : ''}</header><ul class="today-next">${coming.map(c => `<li><strong>${esc(c.label)}</strong><p>${c.text}</p></li>`).join('')}</ul></section>
      ${t.top ? `<section class="today-one" aria-labelledby="today-one-title"><div><h2>If you do one thing today</h2><p class="today-one-title" id="today-one-title">${followed ? 'A follow-up is on its way' : 'Follow up your most-read story while people are still looking for it'}</p><p><a href="${esc(t.top.url)}" target="_blank" rel="noopener noreferrer">${esc(t.top.title)}</a></p><p>${num(t.top.views)} views in seven days, ${esc(t.top.share)}% of everything we got.${followed ? ' The new idea will come to you by email.' : ''}</p></div>${top && !followed ? `<button type="button" class="btn" id="today-follow" data-path="${esc(t.top.path)}">Ask for a follow-up</button>` : ''}</section>` : ''}
      ${past.map(([id,title,rows,by,action,words]) => fold(id,title,rows,by,action,words,data.can_open)).join('')}
      ${g ? `<details class="desk-part today-road" data-fold="road"><summary><h2>The road to June</h2></summary><p>Where we are, and where we want to be by ${esc(new Date(g.date).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}))}.</p><ul>${goal('People on the website, a week',t.now.people,g.people)}${goal('Clicks from Google, a week',t.now.clicks,g.clicks)}${goal('Best LinkedIn post of the week, times shown',t.now.linkedin,g.linkedin)}${goal('Views that come from one story',t.now.share,g.share,'%',true)}${goal('Paying partners',g.partners_now,g.partners)}</ul><p class="today-small">${t.now.clicks_until ? 'Google figures run about three days late. These go up to '+esc(new Date(t.now.clicks_until).toLocaleDateString('en-GB',{day:'numeric',month:'long',timeZone:'UTC'}))+'. ' : ''}Website figures may include our own visits.</p></details>` : ''}`;
  }
  let teardown;
  window.stopTodayBoard = function () { if (teardown) teardown(); teardown = null; };
  window.mountTodayBoard = function (root) {
    window.stopTodayBoard();
    if (currentAccessMode !== 'staff' || !isStaffUser(currentUser)) return;
    const uid = currentUser.uid; let active = true, timer, data, calendar = [], sent = [], asking = false, asked = null; const opened = new Set();
    const allowed = () => active && currentAccessMode === 'staff' && isStaffUser(currentUser) && currentUser.uid === uid;
    root.innerHTML = '<div class="app-overview desk-board today-board"><div class="today-top"><p id="desk-note" role="status">Loading your day...</p><button type="button" class="btn" id="desk-refresh">Refresh</button></div><div id="today-body"><h1 class="today-title">Today</h1></div></div>';
    const body = root.querySelector('#today-body'), note = root.querySelector('#desk-note');
    const show = () => { const id = body.contains(document.activeElement) ? document.activeElement.getAttribute('href') || document.activeElement.id : ''; draw(body,data,calendar,sent,asked); body.querySelectorAll('[data-fold]').forEach(el => { el.open = opened.has(el.dataset.fold); el.ontoggle = () => { opened[el.open ? 'add' : 'delete'](el.dataset.fold); }; }); const list = waiting(data,sent), guests = list.filter(s => s.sent !== undefined).length; if (window.setNavCounts) { const of = k => list.filter(s => s.kind === k).length, due = of('partner'), talks = of('talk'), upper = of('edition'); setNavCounts({today:list.length,growth:due,talks,upper,stories:list.length-guests-due-upper,people:guests}); } if (id) [...body.querySelectorAll('a,button,summary')].find(el => el.getAttribute('href') === id || el.id === id)?.focus({preventScroll:true}); };
    const tell = (text, bad) => { note.textContent = text; note.className = bad ? 'desk-problem' : ''; };
    async function call(init = {}, query = '?view=today') {
      const response = await fetch(FEED+query,{...init,headers:{Authorization:'Bearer '+await currentUser.getIdToken()},cache:'no-store'}), answer = await response.json();
      if (answer.today) { const changed = JSON.stringify(answer) !== JSON.stringify(data); data = answer; if (changed && allowed()) show(); }
      if (!response.ok) throw Object.assign(new Error(answer.error),{said:Boolean(answer.today)});
    }
    async function load() {
      clearTimeout(timer); if (!allowed() || asking) return; asking = true;
      try { await call(); if (allowed()) tell('Updated '+when(new Date().toISOString())+(data.today.trouble.length ? '. Some numbers could not be read today: '+data.today.trouble.map(k => ({visits:'website visits',searches:'Google searches',linkedin:'LinkedIn',instagram:'Instagram'}[k] || k)).join(', ')+'.' : '')); }
      catch (_) { if (allowed()) tell(data ? 'The latest could not be loaded, so this may be out of date. We will try again in a minute.' : 'Your day could not be loaded. Press Refresh to try again.', true); }
      finally { asking = false; if (allowed()) timer = setTimeout(() => { if (!document.hidden) load(); },60000); }
    }
    body.onclick = async e => {
      const go = e.target.closest('[data-go]'); if (go) return showAppSection(go.dataset.go);
      const screen = e.target.closest('[data-screen]'); if (screen) return window[screen.dataset.screen]();
      const guest = e.target.closest('[data-sent]'); if (guest) return sent[Number(guest.dataset.sent)]?.action();
      const to = e.target.closest('[data-page]')?.dataset.page; if (to) { if (to === 'growth') window.growthTab = 'partners'; return showAppSection(to); }
      const step = e.target.closest('[data-do]');
      if (step) {
        // The second click of a double-click lands on the new buttons, so it is ignored.
        if (asking || e.detail > 1 || !allowed()) return;
        const {do:what,key:which,version} = step.dataset, kind = which.slice(0,which.indexOf(':')), id = which.slice(kind.length+1), story = kind === 'story';
        if (what === 'ask' || what === 'keep') { asked = what === 'ask' ? which : null; show(); body.querySelector(`#today-${what === 'ask' ? 'keep' : 'ask'}-${kind}-${CSS.escape(id)}`)?.focus({preventScroll:true}); return; }
        asking = true; clearTimeout(timer); body.querySelectorAll('[data-do]').forEach(el => { el.disabled = true; }); const post = kind === 'linkedin' || kind === 'instagram', [send,busy,done] = {
          drop:[story ? 'drop' : 'skip','Dropping it...',`${KIND[kind]} dropped. You can bring it back from Dropped, below the list.`],
          back:[story ? 'back' : 'unskip','Bringing it back...',`${KIND[kind]} is back on your list.`],
          done:['complete','Marking it complete...',`${KIND[kind]} marked complete.${post ? ' The desk now treats it as posted.' : ''} You can undo this from Completed, below the list.`],
          reopen:['reopen','Undoing it...',`${KIND[kind]} is back on your list.`]}[what];
        tell(busy); let bad = false, said = done;
        try { await call({method:'POST',body:new URLSearchParams(story ? {action:send,id,version} : {action:send,kind,id})}); }
        catch (error) { bad = true; said = error.said ? error.message : 'That may not have gone through. Press Refresh to check.'; }
        asking = false; asked = null; if (!allowed()) return; show(); tell(said,bad); timer = setTimeout(() => { if (!document.hidden) load(); },60000); return;
      }
      const button = e.target.closest('#today-follow'); if (!button || asking || !allowed()) return;
      asking = true; button.disabled = true; clearTimeout(timer); tell('Asking the desk...');
      try { await call({method:'POST',body:new URLSearchParams({action:'followup',path:button.dataset.path})}); if (allowed()) tell('Asked. One follow-up idea will come to you by email.'); }
      catch (error) { if (allowed()) { button.disabled = false; tell(error.said ? error.message : 'That may not have gone through. Press Refresh to check.', true); } }
      asking = false; if (allowed()) timer = setTimeout(() => { if (!document.hidden) load(); },60000);
    };
    root.querySelector('#desk-refresh').onclick = () => { tell('Checking...'); load(); };
    // Guest stories, podcast answers and UNSENT, exactly as Home shows them.
    if (window.db && window.loadStaffAttention) loadStaffAttention().then(rows => { sent = rows; if (data && allowed()) show(); }).catch(() => {});
    // The Editorial Calendar is only read here, exactly as Home reads it.
    if (window.db) db.collection('editorial_calendar').get().then(snap => {
      const from = new Date(); from.setHours(0,0,0,0); const list = [];
      snap.forEach(doc => { const d = doc.data() || {}, at = new Date(d.publishDate); if (!isNaN(at) && at >= from && !d.archived) list.push({title:d.title || 'Calendar item',when:at.getTime()}); });
      calendar = list.sort((a,b) => a.when-b.when).slice(0,3); if (data && allowed()) show();
    }).catch(() => {});
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange',back);
    teardown = () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange',back); };
    load();
  };
}());
