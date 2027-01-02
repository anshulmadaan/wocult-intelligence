/* Schedule: every open story and post, and the day and time each one goes out. Setting a time needs the 6-digit code, which is given on the story's own page. */
(function () {
  'use strict';
  const {esc,btn,feed,IST,staff,storyCard,moreRow,dayOf,clockOf,keyOf} = window.boardKit;
  const NAME = {story:'Web story',linkedin:'LinkedIn',instagram:'Instagram',reel:'Reel'}, dayKey = keyOf;
  const key = r => r.id+':'+r.net;
  // The feed has one row for each thing that has a time or could have one. A story gets one card, whatever it has.
  function stories(g) {
    const all = new Map();
    for (const [list,k] of [[g.waiting,'plans'],[g.ready,'ready']]) for (const r of list) { const s = all.get(r.id) || {...r,plans:[],ready:[],planned:{}}; s[k].push(r); if (k === 'plans') s.planned[r.net] = r.at; all.set(r.id,s); }
    return [...all.values()].map(s => ({...s,next:s.plans.length ? s.plans.map(p => p.at).sort()[0] : ''}));
  }
  function more(s, view) {
    const sure = view.asked, rows = s.plans.filter(r => r.state !== 'going').map(r => sure === key(r) ? moreRow(NAME[r.net],`Cancel this time?${r.net === 'story' && s.plans.length > 1 ? ' The other times for this story are cancelled too.' : ''}`,btn('Keep it',{keep:1})+btn('Yes, cancel',{cancel:key(r)}))
      : moreRow(NAME[r.net]+(r.angle ? `, angle ${r.angle}` : ''),`${esc(dayOf(r.at))}, ${esc(clockOf(r.at))}. ${esc(r.by)} set this.${r.net === 'instagram' || r.net === 'reel' ? ' You both get a reminder to post it by hand.' : ''}`,btn('Cancel the time',{ask:key(r)},false,`Cancel the time: ${NAME[r.net]}, ${r.title}`)));
    return rows.concat(s.ready.filter(r => r.net !== 'story').map(r => moreRow(NAME[r.net],'Ready, with no time yet.',btn(`Not doing ${r.net === 'linkedin' ? 'LinkedIn' : 'Instagram'}`,{off:key(r)},false,`Not doing ${NAME[r.net]}: ${r.title}`)))).join('');
  }
  const WAS = {done:'went out',stopped:'was stopped',cancelled:'was cancelled'};
  const past = rows => `<li class="desk-row"><div class="desk-copy"><h3>${esc(rows[0].title)}</h3>${rows.map(r => `<p><strong>${NAME[r.net]}</strong> ${r.state === 'done' && r.net === 'story' ? 'went live' : r.state === 'done' && r.net !== 'linkedin' ? 'reminder sent' : WAS[r.state] || ''}, set for ${esc(dayOf(r.at).replace(/^(To|Yes)/,x => x.toLowerCase()))}, ${esc(clockOf(r.at))}.${r.state === 'done' ? '' : ' '+esc(r.said)+(/[.!?]$/.test(r.said || '') ? '' : '.')}</p>`).join('')}</div></li>`;
  function draw(data, view) {
    const g = data.schedule, may = data.can_open, all = stories(g), going = all.filter(s => s.next).sort((a,b) => a.next < b.next ? -1 : 1), idle = all.filter(s => !s.next), list = view.all ? idle : idle.slice(0,6);
    const by = (rows, k) => [...rows.reduce((m,r) => m.set(k(r),[...(m.get(k(r)) || []),r]),new Map()).values()], week = Date.now()-7*86400000, old = by(g.past.filter(r => Date.parse(r.ended) > week),r => r.id).slice(0,20);
    return `<section class="desk-part"><header><h2>Going out</h2><span class="desk-count">${going.length}</span></header>${going.length ? by(going,s => dayKey(s.next)).map(d => `<h3 class="plan-day">${esc(dayOf(d[0].next))}</h3><ul>${d.map(s => storyCard(s,{words:'Open',more:may && more(s,view)})).join('')}</ul>`).join('') : '<p class="desk-empty">Nothing has a time yet.</p>'}</section>
      <section class="desk-part"><header><h2>No time yet</h2><span class="desk-count">${idle.length}</span></header>${idle.length ? `<ul>${list.map(s => storyCard(s,{words:'Set a time',main:!s.live,more:may && more(s,view)})).join('')}</ul>${list.length < idle.length ? `<p class="desk-empty">${btn(`Show all ${idle.length}`,{all:1})}</p>` : ''}` : '<p class="desk-empty">Nothing is waiting for a time.</p>'}<p class="desk-empty">${may ? 'You give your code when you set a time. If the story or post changes after that, the time is cancelled and you are both told.' : 'Only Anshul and Divya can set a time.'}</p></section>
      ${old.length ? `<details class="desk-part" data-fold="past"><summary><h2>Last seven days</h2><span class="desk-count">${old.length}</span></summary><ul>${old.map(past).join('')}</ul></details>` : ''}`;
  }
  let stop;
  window.stopScheduleBoard = () => { if (stop) stop(); stop = null; };
  window.mountScheduleBoard = function (root) {
    window.stopScheduleBoard(); if (!staff()) return;
    const view = {all:false,asked:null}, opened = new Set();
    root.innerHTML = '<div class="app-overview desk-board today-board growth-board schedule-board"><div class="today-top"><p id="desk-note" role="status">Loading...</p><button type="button" class="btn" id="desk-refresh">Refresh</button></div><h1 class="today-title">Schedule</h1><div id="plan-body"></div></div>';
    const box = root.querySelector('.schedule-board'), body = root.querySelector('#plan-body'), note = root.querySelector('#desk-note');
    const tell = (text, bad) => { note.textContent = text; note.className = bad ? 'desk-problem' : ''; };
    const show = data => { body.innerHTML = draw(data,view); body.querySelectorAll('[data-fold]').forEach(el => { el.open = opened.has(el.dataset.fold); el.ontoggle = () => { opened[el.open ? 'add' : 'delete'](el.dataset.fold); }; }); };
    const f = feed('schedule','schedule',{show,tell,editing:() => view.asked !== null}); stop = f.stop;
    box.onclick = async e => {
      const t = e.target.closest('button'); if (!t || e.detail > 1) return; const d = t.dataset;
      if (t.id === 'desk-refresh') { tell('Checking...'); return f.load(); } if (!f.data) return;
      if (d.all) { view.all = true; show(f.data); }
      else if (d.ask) { view.asked = d.ask; show(f.data); body.querySelector('[data-keep]').focus(); }
      else if (d.keep) { const was = view.asked; view.asked = null; show(f.data); body.querySelector(`[data-ask="${was}"]`)?.focus(); }
      else if (d.off) { const [id,net] = d.off.split(':'); await f.send({do:'off',id,net},'Dropping...',`${net === 'linkedin' ? 'LinkedIn' : 'Instagram'} is dropped for this story. You can bring it back on Desk, under Published.`); }
      else if (d.cancel) { const [id,net] = d.cancel.split(':'); view.asked = null; if (!(await f.send({do:'cancel',id,net},'Cancelling...','Cancelled. Nothing goes out until one of you sets a new time.')) && f.data) show(f.data); }
    };
    f.load();
  };
  // The same plans on the editorial calendar. They are shown there and changed here, so there is only ever one time for each.
  const TYPE = {story:'News piece',linkedin:'Social post',instagram:'Social post',reel:'Video/Reel'}, CHANNEL = {story:'Wocult',linkedin:'LinkedIn',instagram:'Instagram',reel:'Instagram'};
  window.scheduleForCalendar = async function () {
    if (!staff()) return [];
    const r = await fetch('https://wocult-claude.anmadaan.workers.dev/desk/board?view=schedule',{headers:{Authorization:'Bearer '+await currentUser.getIdToken()},cache:'no-store'}); if (!r.ok) throw new Error('schedule');
    const g = (await r.json()).schedule;
    // An editor's own idea stands on the day they asked for, or the day they gave it, until it has a set time of its own.
    const own = (g.own || []).map(x => ({id:'desk-'+x.id+'-idea',_source:'desk',title:x.title,publishDate:x.day,publishTime:x.at ? new Date(x.at).toLocaleTimeString('en-GB',{...IST,hour:'2-digit',minute:'2-digit'}) : '',contentType:x.section === 'News brief' ? 'News piece' : 'Long view',channels:['Wocult'],owner:x.by,status:x.state}));
    return [...own,...[...g.waiting,...g.past.filter(x => x.state === 'done')].map(x => ({id:'desk-'+x.id+'-'+x.net,_source:'desk',title:x.title,publishDate:dayKey(x.at),publishTime:new Date(x.at).toLocaleTimeString('en-GB',{...IST,hour:'2-digit',minute:'2-digit'}),contentType:x.net === 'story' && x.section !== 'News brief' ? 'Long view' : TYPE[x.net],channels:[CHANNEL[x.net]],owner:x.by,status:x.state === 'done' ? 'Published' : 'Scheduled'}))];
  };
}());
