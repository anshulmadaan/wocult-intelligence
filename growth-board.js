/* The Growth screen: readers on one side, partners on the other. It asks the desk for work and keeps the list of partners; it never publishes or sends by itself. */
(function () {
  'use strict';
  const FEED = 'https://wocult-claude.anmadaan.workers.dev/desk/board?view=growth', IST = {timeZone:'Asia/Kolkata'};
  const esc = value => escapeHtml(String(value ?? '')), num = value => Number(value || 0).toLocaleString('en-IN');
  const day = (value, o = {day:'numeric',month:'long'}) => new Date(value+'T00:00:00Z').toLocaleDateString('en-GB',{...o,timeZone:'UTC'});
  const today = () => new Date().toLocaleDateString('en-CA',IST);
  const site = path => 'https://www.wocult.com'+path;
  const link = (url, words) => /^https:\/\//.test(url || '') ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(words)}</a>` : esc(words);
  const STAGE = {idea:'New suggestions',approach:'To approach',written:'Written to',talking:'Talking',agreed:'Agreed',later:'Not now',no:'Not right for us'};
  const btn = (words, data, main = false, label = '') => `<button type="button" class="btn${main?' desk-main':''}" ${Object.entries(data).map(([k,v]) => `data-${k}="${esc(v)}"`).join(' ')}${label ? ` aria-label="${esc(label)}"` : ''}>${esc(words)}</button>`;
  const change = (now, before) => { if (!before) return ''; const n = Math.round((now/before-1)*100); return n > 200 ? `${(now/before).toFixed(1).replace('.0','')} times the week before` : n === 0 ? 'Same as the week before' : `${Math.abs(n)}% ${n > 0 ? 'more' : 'less'} than the week before`; };
  function bars(days, words) {
    if (!days || days.length < 2) return '<p class="growth-soft">The daily chart appears after the next reading, tomorrow morning.</p>';
    const top = Math.max(1,...days.map(d => d[1])), best = days.reduce((a,b) => b[1] > a[1] ? b : a);
    return `<div class="growth-chart" role="img" aria-label="${esc(words)} each day from ${esc(day(days[0][0]))} to ${esc(day(days.at(-1)[0]))}. The highest was ${esc(num(best[1]))} on ${esc(day(best[0]))}.">${days.map(d => `<span title="${esc(day(d[0]))}: ${esc(num(d[1]))}" style="height:${Math.max(2,d[1]/top*100).toFixed(1)}%"${d[0]===best[0]?' class="best"':''}></span>`).join('')}</div><div class="growth-axis"><span>${esc(day(days[0][0],{day:'numeric',month:'short'}))}</span><span>Highest: ${esc(num(best[1]))} on ${esc(day(best[0],{day:'numeric',month:'short'}))}</span><span>${esc(day(days.at(-1)[0],{day:'numeric',month:'short'}))}</span></div>`;
  }
  const jobOf = (g, kind, ref = '') => g.jobs.find(j => j.kind === kind && j.ref === String(ref));
  const busy = j => j && j.status === 'requested' ? (j.stuck ? `<p class="desk-problem">The desk could not finish this. ${btn('Clear it',{answer:'close',id:j.id})}</p>` : `<p class="growth-busy">${j.working ? 'The marketing desk is working on it.' : 'Asked. The marketing desk will start in a few minutes.'} You will get an email.</p>`) : '';
  const nothing = j => j && j.result && j.result.nothing_found ? `<p>${esc(j.result.nothing_found)} ${btn('Close',{answer:'close',id:j.id})}</p>` : '';

  function goals(g) {
    const now = g.hist.at(-1); if (!now || !g.goals) return '';
    const paying = (g.partners || []).filter(p => p.stage === 'agreed').length, item = (name, is, goal, unit = '') => `<li><span>${name}</span><strong>${is === null || is === undefined ? 'Not known' : num(is)+unit}</strong><small>Goal ${goal}</small></li>`;
    return `<ul class="growth-goals" aria-label="Goals for ${esc(day(g.goals.date))}">${item('People a week',now.people,num(g.goals.people))}${item('Google clicks a week',now.clicks,num(g.goals.clicks))}${item('Best LinkedIn post, times shown',now.linkedin,num(g.goals.linkedin))}${item('Views from one story',now.share,'under '+g.goals.share+'%','%')}${g.partners ? item('Paying partners',paying,g.goals.partners) : ''}</ul>`;
  }
  function campaign(g, may) {
    const j = g.jobs.find(x => x.kind === 'campaign'), c = j && j.result;
    const head = '<header><h2>This fortnight\'s campaign</h2></header>';
    if (!j) return `<section class="desk-part">${head}<div class="growth-body"><p>One clear push at a time: one reader, one message and one number to watch.</p>${may ? btn('Ask for a campaign idea',{ask:'campaign'},true) : ''}</div></section>`;
    if (j.status === 'requested' || c?.nothing_found) return `<section class="desk-part">${head}<div class="growth-body">${busy(j)}${nothing(j)}</div></section>`;
    const running = j.status === 'running', line = (k,v) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
    return `<section class="desk-part">${head}<div class="growth-body"><p class="today-kind" data-kind="${running?'writer':'linkedin'}">${running ? 'Running until '+esc(day(c.ends)) : 'Waiting for your answer'}</p><h3 class="growth-title">${esc(c.title)}</h3><p class="growth-lead">${esc(c.message)}</p>
      <dl>${line('Goal',c.goal)}${line('Reader',c.reader)}${line('Where',c.where)}${line('First step',c.first_step)}${line('Number to watch',c.measure)}${line('Stop if',c.stop_if)}</dl><h4>The plan</h4><ol>${c.plan.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
      ${may ? `<div class="desk-actions">${running ? btn('Mark it finished',{answer:'finish',id:j.id},true) : btn('Run this campaign',{answer:'run',id:j.id},true)}${btn(running ? 'Stop it' : 'Not this one',{answer:'close',id:j.id})}</div>` : ''}</div></section>`;
  }
  function readers(g, may) {
    const r = g.readers, s = g.google; if (!r) return '<p>The first numbers arrive tomorrow morning.</p>';
    const all = r.from.reduce((n,f) => n+f.views,0) || 1, NAME = {'Organic Search':'Google and other search','Direct':'Direct','Organic Social':'Social media','Email':'Email','Referral':'Other websites','AI Assistant':'AI assistants'};
    const few = (s?.few || []).map(p => { const j = jobOf(g,'headlines',p.path), h = j && j.status === 'ready' && j.result; return `<li class="desk-row growth-tall"><div class="desk-copy"><h3>${link(site(p.path),p.title || p.path)}</h3><p>Shown ${num(p.shown)} times on Google, ${num(p.clicks)} clicks</p>${busy(j)}${nothing(j)}${h && !h.nothing_found ? `<div class="growth-options"><p>${esc(h.problem)}</p><ol>${h.options.map(o => `<li><strong>${esc(o.headline)}</strong> ${btn('Copy',{copy:o.headline},false,'Copy the headline: '+o.headline)}<p>${esc(o.why)}</p></li>`).join('')}${h.witty ? `<li><strong>${esc(h.witty)}</strong> ${btn('Copy',{copy:h.witty},false,'Copy the headline: '+h.witty)}<p>The witty one. It catches the eye, but Google may find it less easily.</p></li>` : ''}</ol><p class="growth-soft">To use one, change the headline in Webflow. Leave the web address and the date as they are.</p>${may ? btn('Done with this',{answer:'close',id:j.id}) : ''}</div>` : ''}</div>${may && !j ? `<div class="desk-actions">${btn('Suggest headlines',{ask:'headlines',ref:p.path},false,'Suggest headlines for '+(p.title || p.path))}</div>` : ''}</li>`; }).join('');
    return `<div class="today-pair"><section class="desk-part"><header><h2>People on the website</h2></header><div class="growth-body"><div class="growth-big">${num(r.week.people)}</div><p>in the last seven days. ${esc(change(r.week.people,r.before.people))}.</p>${bars(r.days,'People on the website')}</div></section>
      ${s ? `<section class="desk-part"><header><h2>Clicks from Google</h2></header><div class="growth-body"><div class="growth-big">${num(s.week.clicks)}</div><p>in the seven days to ${esc(day(s.until))}. ${esc(change(s.week.clicks,s.before.clicks))}.</p>${bars(s.days,'Clicks from Google')}</div></section>` : ''}</div>
      ${campaign(g,may)}
      ${few ? `<section class="desk-part"><header><h2>Seen on Google, rarely clicked</h2></header><p class="desk-empty">A clearer headline could bring more readers to stories we have already written. Last 28 days.</p><ul>${few}</ul></section>` : ''}
      <div class="today-pair"><section class="desk-part"><header><h2>Stories people read most</h2></header><ul>${r.pages.map(p => `<li class="growth-line"><span>${link(site(p.path),p.title || p.path)}</span><strong>${num(p.views)}</strong></li>`).join('')}</ul><p class="desk-empty">Views in the last seven days</p></section>
      <section class="desk-part"><header><h2>Where views come from</h2></header><ul>${r.from.filter(f => f.name !== 'Unassigned').map(f => `<li class="growth-line"><span>${esc(NAME[f.name] || f.name)}</span><strong>${f.views/all < .005 ? 'Under 1' : Math.round(f.views/all*100)}%</strong><i aria-hidden="true"><b style="width:${(f.views/all*100).toFixed(1)}%"></b></i></li>`).join('')}</ul></section></div>
      ${g.posts.length ? `<section class="desk-part"><header><h2>LinkedIn posts seen most</h2></header><ul>${g.posts.map(p => `<li class="growth-line"><span>${esc(p.text.normalize('NFKC').replace(/[\uD800-\uDFFF]$/,'').slice(0,110))}<small>${esc(new Date(p.at).toLocaleDateString('en-GB',{...IST,day:'numeric',month:'long'}))}</small></span><strong>${num(p.shown)}</strong></li>`).join('')}</ul><p class="desk-empty">Times shown, from our latest 20 posts. Buffer updates these about once a day.</p></section>` : ''}
      <p class="growth-soft">Website figures may include our own visits.</p>`;
  }
  const field = (name, label, value, o = {}) => `<label${o.wide?' class="wide"':''}>${label}${o.area ? `<textarea name="${name}" rows="3" maxlength="${o.max || 600}">${esc(value)}</textarea>` : `<input name="${name}" type="${o.type || 'text'}" value="${esc(value)}" maxlength="${o.max || 160}"${o.must ? ' required' : ''}${o.list ? ` list="${o.list}"` : ''}>`}</label>`;
  const form = (p, g) => `<form class="growth-form" data-form="${p.id || 0}"><h3>${p.id ? 'Change '+esc(p.name) : 'Add a partner'}</h3><div>${field('name','Organisation',p.name || '',{must:true,max:80})}${field('field','What they do',p.field || '',{max:80})}${field('offer','What we could offer',p.offer || '',{list:'growth-offers'})}<label>Where it stands<select name="stage">${Object.entries(STAGE).filter(([k]) => k !== 'idea' || p.stage === 'idea').map(([k,v]) => `<option value="${k}"${(p.stage || 'approach')===k?' selected':''}>${v}</option>`).join('')}</select></label>${field('contact','Person',p.contact || '',{max:120})}${field('email','Their email',p.email || '',{type:'email',max:254})}${field('next_step','Next step',p.next_step || '',{max:200})}${field('next_date','By when',p.next_date || '',{type:'date'})}${field('source_url','Link about them',p.source_url || '',{type:'url',max:600,wide:true})}${field('why','Why them, why now',p.why || '',{area:true,wide:true})}${field('notes','Notes',p.notes || '',{area:true,wide:true,max:1500})}</div><datalist id="growth-offers">${g.offers.map(o => `<option value="${esc(o.name)}">`).join('')}</datalist><p class="desk-problem" data-wrong role="alert"></p><div class="desk-actions"><button class="btn desk-main">Save</button>${btn('Cancel',{edit:''})}</div></form>`;
  function partner(p, g, view) {
    if (view.edit === String(p.id)) return `<li>${form(p,g)}</li>`;
    const j = jobOf(g,'pitch',p.id), late = p.next_date && p.next_date <= today() && ['approach','written','talking'].includes(p.stage), open = view.pitch === String(p.id) && p.pitch;
    const NEXT = {approach:['written','I have written to them'],written:['talking','They replied'],talking:['agreed','They agreed']}[p.stage];
    const acts = p.stage === 'idea' ? btn('Add to the list',{stage:'approach',id:p.id},true,'Add '+p.name)+btn('Not right for us',{stage:'no',id:p.id},false,p.name+' is not right for us') : ['later','no'].includes(p.stage) ? btn('Bring back',{stage:'approach',id:p.id},false,'Bring back '+p.name) : `${p.pitch ? btn(open ? 'Hide the pitch' : 'Read the pitch',{pitch:open?'':p.id},!open,(open?'Hide':'Read')+' the pitch to '+p.name) : ''}${!j && p.stage !== 'agreed' ? btn(p.pitch ? 'Write it again' : 'Prepare a pitch',{ask:'pitch',ref:p.id},!p.pitch,'Prepare a pitch for '+p.name) : ''}${NEXT ? btn(NEXT[1],{stage:NEXT[0],id:p.id},false,p.name+': '+NEXT[1]) : ''}${p.stage !== 'agreed' ? btn('Not now',{stage:'later',id:p.id},false,p.name+': not now') : ''}`;
    return `<li class="desk-row growth-tall"><div class="desk-copy"><h3>${esc(p.name)}${p.field ? `<small> ${esc(p.field)}</small>` : ''}</h3>${p.offer ? `<p><strong>${esc(p.offer)}</strong></p>` : ''}${p.why ? `<p>${esc(p.why)} ${p.source_url ? link(p.source_url,'See why') : ''}</p>` : ''}${p.contact || p.email ? `<p>${esc([p.contact,p.email].filter(Boolean).join(', '))}${p.email_source ? ` (${link(p.email_source,'published here')})` : ''}</p>` : ''}${p.next_step ? `<p class="${late?'growth-late':''}">Next: ${esc(p.next_step)}${p.next_date ? `, by ${esc(day(p.next_date))}` : ''}</p>` : ''}${p.notes ? `<p>${esc(p.notes)}</p>` : ''}${busy(j)}${nothing(j)}
      ${open ? `<div class="growth-options"><p><strong>Subject:</strong> ${esc(p.pitch.subject)}</p><p class="growth-mail">${esc(p.pitch.body)}</p><div class="desk-actions">${btn('Send from desk@wocult.com',{send:p.id},true)}${btn('Copy it',{copy:p.pitch.subject+'\n\n'+p.pitch.body})}</div><p class="growth-soft">Send gives you an email with the exact text. It leaves only when you enter your 6-digit code there.</p></div>` : ''}</div><div class="desk-actions growth-acts">${acts}${btn('Change',{edit:p.id},false,'Change '+p.name)}</div></li>`;
  }
  function partners(g, view) {
    if (!g.partners) return '<p>Only Anshul and Divya can see partners.</p>';
    const j = g.jobs.find(x => x.kind === 'partners' && !x.ref), parts = Object.entries(STAGE).map(([k,title]) => { const list = g.partners.filter(p => p.stage === k); if (!list.length) return ''; const rows = `<ul>${list.map(p => partner(p,g,view)).join('')}</ul>`, head = `<h2>${title}</h2><span class="desk-count">${list.length}</span>`; return ['later','no'].includes(k) ? `<details class="desk-part" data-fold="${k}"><summary>${head}</summary>${rows}</details>` : `<section class="desk-part"><header>${head}</header>${rows}</section>`; }).join('');
    return `<div class="growth-top"><p>Every partner, where the conversation stands, and what happens next.</p><div class="desk-actions">${j && j.status === 'requested' ? '' : btn('Find partner ideas',{ask:'partners'},true)}${btn('Add a partner',{edit:'0'})}</div></div>${busy(j)}${nothing(j)}
      ${view.edit === '0' ? `<section class="desk-part">${form({},g)}</section>` : ''}
      ${parts || (view.edit === '0' ? '' : '<section class="desk-part"><p class="desk-empty">Nobody is on the list yet. Add someone you already know, or ask the desk for ideas.</p></section>')}
      ${g.offers.length ? `<section class="desk-part"><header><h2>What we can offer, in this order</h2></header><ol class="growth-offers">${g.offers.map(o => `<li><strong>${esc(o.name)}</strong><p>${esc(o.when)}</p></li>`).join('')}</ol><p class="desk-empty">No price goes to anyone until you approve a rate card. A partner can never see, change or stop a story.</p></section>` : ''}`;
  }

  // Sponsor ideas: what a brand could be part of. It starts from the reader, then looks for brands that fit.
  function sponsors(g, view) {
    if (!g.ideas) return '<p>Only Anshul and Divya can see sponsor ideas.</p>';
    const j = g.jobs.find(x => x.kind === 'sponsors'), NAME = {like:'Ideas we like',new:'New ideas',no:'Turned down'};
    const row = i => { const p = jobOf(g,'partners',i.id), found = g.partners.filter(x => (x.offer || '').toLowerCase() === i.title.toLowerCase()), line = (k,v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
      return `<li class="desk-row growth-tall"><div class="desk-copy growth-idea"><h3>${esc(i.title)}</h3><p class="growth-say">${esc(i.idea)}</p><dl>${line('What the reader gets',i.reader)}${line('Brands that fit',i.brands)}${line('What the brand gets',i.gets)}${line('Why it could work',i.proof)}${line('What we need first',i.needs)}${line('First step',i.first_step)}</dl>${found.length ? `<p>Brands on the list: <strong>${esc(found.map(x => x.name).join(', '))}</strong> ${btn('See them',{tab:'partners'})}</p>` : ''}${busy(p)}${nothing(p)}</div><div class="desk-actions growth-acts">${i.stage === 'no' ? btn('Bring back',{idea:'new',id:i.id},false,'Bring back '+i.title) : `${p ? '' : btn('Find brands for this',{ask:'partners',ref:i.id},true,'Find brands for '+i.title)}${i.stage === 'new' ? btn('We like it',{idea:'like',id:i.id},false,'We like '+i.title) : ''}${btn('Not for us',{idea:'no',id:i.id},false,i.title+': not for us')}`}</div></li>`; };
    const parts = Object.entries(NAME).map(([k,title]) => { const list = g.ideas.filter(i => i.stage === k); if (!list.length) return ''; const head = `<h2>${title}</h2><span class="desk-count">${list.length}</span>`, rows = `<ul>${list.map(row).join('')}</ul>`; return k === 'no' ? `<details class="desk-part" data-fold="idea-no"><summary>${head}</summary>${rows}</details>` : `<section class="desk-part"><header>${head}</header>${rows}</section>`; }).join('');
    return `<p class="growth-intro">Things readers would want anyway, that a brand could pay to be part of. Like one, then ask the desk to find brands for it.</p>
      <section class="desk-part"><div class="growth-body talk-ask">${j && j.status === 'requested' ? busy(j) : `<form data-ask="sponsors"><label for="idea-note">What should the ideas be about?</label><div><input id="idea-note" name="note" maxlength="400" placeholder="A subject, a kind of brand or a season. Leave it empty for our best ideas"><button class="btn desk-main">Ask for ideas</button></div></form>${nothing(j)}`}</div></section>
      ${parts || '<section class="desk-part"><p class="desk-empty">No ideas yet. Ask for some above.</p></section>'}
      <p class="growth-soft">No sponsor ever chooses, sees or changes a story, and sponsored work is always labelled. The Upper Hand takes no sponsors in its first 12 editions.</p>`;
  }

  let teardown;
  window.stopGrowthBoard = function () { if (teardown) teardown(); teardown = null; };
  window.mountGrowthBoard = function (root) {
    window.stopGrowthBoard();
    if (currentAccessMode !== 'staff' || !isStaffUser(currentUser)) return;
    const uid = currentUser.uid, view = {tab:window.growthTab || 'readers',edit:null,pitch:null}; window.growthTab = null;
    let active = true, timer, data, asking = false; const opened = new Set();
    const allowed = () => active && currentAccessMode === 'staff' && isStaffUser(currentUser) && currentUser.uid === uid;
    root.innerHTML = '<div class="app-overview desk-board today-board growth-board"><div class="today-top"><p id="desk-note" role="status">Loading the numbers...</p><button type="button" class="btn" id="desk-refresh">Refresh</button></div><h1 class="today-title">Growth</h1><div id="growth-goals"></div><div class="desk-tabs" role="tablist" aria-label="Growth"><button type="button" role="tab" id="growth-tab-readers" data-tab="readers" aria-controls="growth-body">Readers</button><button type="button" role="tab" id="growth-tab-ideas" data-tab="ideas" aria-controls="growth-body">Sponsor ideas</button><button type="button" role="tab" id="growth-tab-partners" data-tab="partners" aria-controls="growth-body">Partners</button></div><div id="growth-body" role="tabpanel"></div></div>';
    const box = root.querySelector('.growth-board'), body = root.querySelector('#growth-body'), note = root.querySelector('#desk-note');
    const tell = (text, bad) => { note.textContent = text; note.className = bad ? 'desk-problem' : ''; };
    function show() {
      box.querySelectorAll('[data-tab]').forEach(t => { const on = t.dataset.tab === view.tab; t.setAttribute('aria-selected',on); t.tabIndex = on ? 0 : -1; });
      body.setAttribute('aria-labelledby','growth-tab-'+view.tab);
      if (!data) return;
      box.querySelector('#growth-goals').innerHTML = goals(data.growth);
      body.innerHTML = view.tab === 'ideas' ? sponsors(data.growth,view) : view.tab === 'partners' ? partners(data.growth,view) : readers(data.growth,data.can_open);
      body.querySelectorAll('[data-fold]').forEach(el => { el.open = opened.has(el.dataset.fold); el.ontoggle = () => { opened[el.open ? 'add' : 'delete'](el.dataset.fold); }; });
    }
    async function call(fields) {
      const response = await fetch(FEED,{...(fields && {method:'POST',body:fields instanceof URLSearchParams ? fields : new URLSearchParams(fields)}),headers:{Authorization:'Bearer '+await currentUser.getIdToken()},cache:'no-store'}), answer = await response.json();
      const changed = answer.growth && JSON.stringify(answer) !== JSON.stringify(data); if (answer.growth) data = answer;
      if (!response.ok) throw Object.assign(new Error(answer.error),{said:Boolean(answer.growth)});
      return changed;
    }
    const again = () => { clearTimeout(timer); if (allowed()) timer = setTimeout(() => { if (!document.hidden) load(); },60000); };
    async function load() {
      clearTimeout(timer); if (!allowed() || asking) return; asking = true;
      // A form that someone is filling in is never redrawn under their hands.
      try { const changed = await call(); if (allowed()) { if (changed && view.edit === null && !body.querySelector('#idea-note')?.value) show(); tell(data.growth.readers ? 'Numbers read '+new Date(data.growth.readers.at).toLocaleString('en-GB',{...IST,day:'numeric',month:'long',hour:'numeric',minute:'2-digit',hour12:true})+'. They are read once a day.' : ''); } }
      catch (_) { if (allowed()) tell(data ? 'The latest could not be loaded. We will try again in a minute.' : 'Growth could not be loaded. Press Refresh to try again.',true); }
      finally { asking = false; again(); }
    }
    async function send(fields, busyText, done) {
      if (asking || !allowed()) return false; asking = true; clearTimeout(timer); tell(busyText); let ok = false;
      try { await call(fields); ok = true; } catch (error) { if (allowed()) { const text = error.said ? error.message : 'That may not have gone through. Press Refresh to check.', wrong = body.querySelector('[data-wrong]'); if (wrong) wrong.textContent = text; tell(text,true); } }
      asking = false; if (allowed()) { if (ok) { show(); tell(done); } again(); } return ok;
    }
    box.onclick = async e => {
      const t = e.target.closest('button'); if (!t || e.detail > 1) return; const d = t.dataset;
      if (d.tab) { view.tab = d.tab; view.edit = null; show(); }
      else if (d.edit !== undefined) { view.edit = d.edit === '' ? null : d.edit; show(); body.querySelector('.growth-form input')?.focus(); }
      else if (d.pitch !== undefined) { view.pitch = d.pitch || null; show(); }
      else if (d.copy !== undefined) { try { await navigator.clipboard.writeText(d.copy); tell('Copied.'); } catch (_) { tell('Your browser did not allow copying. Select the words and copy them.',true); } }
      else if (d.ask) send({do:'ask',kind:d.ask,ref:d.ref || ''},'Asking the marketing desk...','Asked. The marketing desk is on it, and you will get an email when it is ready.');
      else if (d.answer) send({do:'answer',id:d.id,reply:d.answer},'Saving...',{run:'The campaign is running.',finish:'Finished. You can ask for the next one.',close:'Closed.'}[d.answer]);
      else if (d.idea) send({do:'idea',id:d.id,stage:d.idea},'Saving...',{like:'Kept. Next, press Find brands for this.',no:'Noted. The desk will not suggest it again.',new:'It is back.'}[d.idea]);
      else if (d.stage) send({do:'stage',id:d.id,stage:d.stage},'Saving...',{no:'Noted. The desk will not suggest them again.',later:'Parked under Not now.',agreed:'Well done. The paying partners goal has moved.'}[d.stage] || 'Saved, with the next step and a date.');
      else if (d.send) send({do:'send',id:d.send},'Getting it ready...','Ready. Open the email you just got, read it, and give your code there to send it.');
      else if (t.id === 'desk-refresh') { tell('Checking...'); load(); }
    };
    box.onkeydown = e => { if (e.target.dataset.tab && ['ArrowLeft','ArrowRight'].includes(e.key)) { const tabs = ['readers','ideas','partners']; view.tab = tabs[(tabs.indexOf(view.tab)+(e.key === 'ArrowRight' ? 1 : 2))%3]; view.edit = null; show(); box.querySelector(`[data-tab="${view.tab}"]`).focus(); } };
    box.onsubmit = async e => { e.preventDefault(); const f = new URLSearchParams(new FormData(e.target)); if (e.target.dataset.ask) { f.set('do','ask'); f.set('kind',e.target.dataset.ask); e.target.reset(); return send(f,'Asking the marketing desk...','Asked. You will get an email when the ideas are ready.'); } f.set('do','save'); f.set('id',e.target.dataset.form); const was = view.edit; view.edit = null; if (!(await send(f,'Saving...','Saved.'))) view.edit = was; };
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange',back);
    teardown = () => { active = false; clearTimeout(timer); document.removeEventListener('visibilitychange',back); };
    show(); load();
  };
}());
