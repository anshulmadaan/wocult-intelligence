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
  function waiting(data) {
    const list = data.needs.map(s => ({...s, why:`${esc(s.section)}. Draft ${esc(s.version)}, ready since ${esc(when(s.at))}.`, act:'Read the draft'}));
    for (const s of data.published) for (const [key,name] of [['linkedin','LinkedIn'],['instagram','Instagram']]) {
      if (s[key] === 'with_editors') list.push({...s, why:`The story is live. Its ${name} post is ready for you.`, act:'See the post'});
      if (s[key] === 'post_unsure') list.push({...s, why:`We could not confirm that its ${name} post went out. Please check.`, act:'Check it'});
    }
    return list;
  }
  const row = (s, first) => `<li class="desk-row"><div class="desk-copy"><h3>${esc(s.title)}</h3><p>${s.why}</p></div>${s.open ? `<div class="desk-actions"><a class="btn desk-open${first?' desk-main':''}" href="${esc(s.open)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.act)}: ${esc(s.title)}">${esc(s.act)}</a></div>` : ''}</li>`;
  function goal(name, now, target, unit = '', less = false) {
    const known = now !== null && now !== undefined, far = known ? Math.min(100, less ? (now <= target ? 100 : target/now*100) : now/target*100) : 0;
    return `<li><div class="today-goal-name">${name}</div><div class="today-goal-now">${known ? num(now)+unit : 'Not known yet'}</div><div class="today-bar" aria-hidden="true"><span style="width:${far.toFixed(1)}%"></span></div><p>Goal: ${less?'under ':''}${num(target)}${unit}</p></li>`;
  }
  function draw(root, data, calendar, sent) {
    const guests = sent.filter(r => r.kind !== 'unsent'), unsent = sent.length-guests.length, stories = waiting(data);
    const t = data.today, list = [...stories, ...guests], g = t.goals, live = `<strong>${num(t.done.live)} ${t.done.live===1?'story':'stories'}</strong> went live`;
    const top = t.top && data.can_open, asked = t.top && t.top.asked;
    const coming = [{at:t.next_scan, text:'Next set of story ideas'}, ...data.hold.map(s => ({label:'On hold', text:`${esc(s.title)}. Waiting for ${esc(s.company)}.`})), ...calendar.map(c => ({label:new Date(c.when).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}), text:esc(c.title)}))];
    root.innerHTML = `<p class="today-date">${esc(new Date().toLocaleDateString('en-GB',{...IST,weekday:'long',day:'numeric',month:'long',year:'numeric'}))}</p>
      <h1 class="today-title">${WORDS[list.length] || num(list.length)+' things are waiting for you'}</h1>
      ${t.top ? `<section class="today-one" aria-labelledby="today-one-title"><div><h2>If you do one thing today</h2><p class="today-one-title" id="today-one-title">${asked ? 'A follow-up is on its way' : 'Follow up your most-read story while people are still looking for it'}</p><p><a href="${esc(t.top.url)}" target="_blank" rel="noopener noreferrer">${esc(t.top.title)}</a></p><p>${num(t.top.views)} views in seven days, ${esc(t.top.share)}% of everything we got.${asked ? ' The new idea will come to you by email.' : ''}</p></div>${top && !asked ? `<button type="button" class="btn" id="today-follow" data-path="${esc(t.top.path)}">Ask for a follow-up</button>` : ''}</section>` : ''}
      <section class="desk-part" aria-labelledby="today-waiting"><header><h2 id="today-waiting">Waiting for you</h2><span class="desk-count">${list.length}</span></header>${list.length ? `<ul>${stories.map((s,n) => row(s,!n)).join('')}${guests.map((r,n) => `<li class="desk-row"><div class="desk-copy"><h3>${esc(r.title)}</h3><p>${esc(r.meta)}</p></div><div class="desk-actions"><button type="button" class="btn" data-sent="${n}" aria-label="Open: ${esc(r.title)}">Open</button></div></li>`).join('')}</ul>` : '<p class="desk-empty">You are up to date.</p>'}<p class="desk-empty">${data.can_open ? 'Nothing goes live without your 6-digit code.' : 'Only Anshul and Divya can open these.'} New ideas are on <button type="button" class="today-link" data-go="desk">Desk</button>.${unsent ? ` There ${unsent===1 ? 'is 1 message' : `are ${unsent>19 ? '20 or more' : unsent} messages`} in <button type="button" class="today-link" data-screen="showUnsentAdmin">UNSENT</button>.` : ''}</p></section>
      <div class="today-pair"><section class="desk-part" aria-labelledby="today-coming"><header><h2 id="today-coming">Coming up</h2></header><ul>${coming.map(c => `<li class="desk-row"><div class="desk-copy"><h3>${c.label ? esc(c.label) : esc(when(c.at)).replace(/^./,x => x.toUpperCase())}</h3><p>${c.text}</p></div></li>`).join('')}</ul></section>
      <section class="desk-part" aria-labelledby="today-done"><header><h2 id="today-done">Done today</h2></header><ul class="today-done"><li>${live}</li><li><strong>${num(t.done.posts)} ${t.done.posts===1?'post':'posts'}</strong> went out on LinkedIn and Instagram</li><li><strong>${num(t.done.ideas)} ${t.done.ideas===1?'idea':'ideas'}</strong> arrived${t.done.ideas_at ? ', the last at '+esc(clock(t.done.ideas_at)) : ''}</li>${t.done.numbers_at ? `<li><strong>Website and Google numbers</strong> read ${esc(when(t.done.numbers_at))}</li>` : ''}</ul></section></div>
      ${g ? `<section class="today-road" aria-labelledby="today-road-title"><h2 id="today-road-title">The road to June</h2><p>Where we are, and where we want to be by ${esc(new Date(g.date).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}))}.</p><ul>${goal('People on the website, a week',t.now.people,g.people)}${goal('Clicks from Google, a week',t.now.clicks,g.clicks)}${goal('Best LinkedIn post of the week, times shown',t.now.linkedin,g.linkedin)}${goal('Views that come from one story',t.now.share,g.share,'%',true)}${goal('Paying partners',g.partners_now,g.partners)}</ul><p class="today-small">${t.now.clicks_until ? 'Google figures run about three days late. These go up to '+esc(new Date(t.now.clicks_until).toLocaleDateString('en-GB',{day:'numeric',month:'long',timeZone:'UTC'}))+'. ' : ''}Website figures may include our own visits.</p></section>` : ''}`;
  }
  let teardown;
  window.stopTodayBoard = function () { if (teardown) teardown(); teardown = null; };
  window.mountTodayBoard = function (root) {
    window.stopTodayBoard();
    if (currentAccessMode !== 'staff' || !isStaffUser(currentUser)) return;
    const uid = currentUser.uid; let active = true, timer, data, calendar = [], sent = [], asking = false;
    const allowed = () => active && currentAccessMode === 'staff' && isStaffUser(currentUser) && currentUser.uid === uid;
    root.innerHTML = '<div class="app-overview desk-board today-board"><div id="today-body"><h1 class="today-title">Today</h1></div><p id="desk-note" role="status">Loading your day...</p><button type="button" class="btn" id="desk-refresh">Refresh</button></div>';
    const body = root.querySelector('#today-body'), note = root.querySelector('#desk-note');
    const show = () => { const id = body.contains(document.activeElement) ? document.activeElement.getAttribute('href') || document.activeElement.id : ''; draw(body,data,calendar,sent); const guests = sent.filter(r => r.kind !== 'unsent').length, stories = waiting(data).length; if (window.setNavCounts) setNavCounts({today:stories+guests,stories,people:guests}); if (id) [...body.querySelectorAll('a,button')].find(el => el.getAttribute('href') === id || el.id === id)?.focus({preventScroll:true}); };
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
      const guest = e.target.closest('[data-sent]'); if (guest) return sent.filter(r => r.kind !== 'unsent')[Number(guest.dataset.sent)]?.action();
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
