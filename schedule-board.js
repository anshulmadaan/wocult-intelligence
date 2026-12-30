/* Schedule: every open story and post, and the day and time each one goes out. Setting a time needs the 6-digit code, which is given on the story's own page. */
(function () {
  'use strict';
  const {esc,num,btn,feed,IST,staff} = window.boardKit;
  const KIND = {story:'Web story',linkedin:'LinkedIn post',instagram:'Instagram post',reel:'Reel'}, HAND = net => net === 'instagram' || net === 'reel';
  const SHOW = {all:'Everything',story:'Web stories',linkedin:'LinkedIn',instagram:'Instagram'};
  const fits = (r, show) => show === 'all' || r.net === show || (show === 'instagram' && r.net === 'reel');
  const dayKey = t => new Date(t).toLocaleDateString('en-CA',IST), clock = t => new Date(t).toLocaleTimeString('en-GB',{...IST,hour:'numeric',minute:'2-digit',hour12:true}).toLowerCase();
  const dayName = t => dayKey(t) === dayKey(Date.now()) ? 'Today' : dayKey(t) === dayKey(Date.now()+86400000) ? 'Tomorrow' : new Date(t).toLocaleDateString('en-GB',{...IST,weekday:'long',day:'numeric',month:'long'});
  const kind = r => `<span class="today-kind" data-kind="${r.net === 'reel' ? 'instagram' : r.net}">${KIND[r.net]}${r.angle ? `, angle ${esc(r.angle)}` : ''}</span>`;
  const open = (r, words, main) => r.open ? `<a class="btn desk-open${main?' desk-main':''}" href="${esc(r.open)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(words)}: ${esc(KIND[r.net])}, ${esc(r.title)}">${words}</a>` : '';
  const key = r => r.id+':'+r.net;
  function planned(r, view, may) {
    const sure = view.asked === key(r), posts = r.net === 'story' && !r.live ? `<div class="desk-chips">${[['LinkedIn',r.linkedin],['Instagram',r.instagram]].filter(x => x[1] !== 'posted').map(([n,s]) => `<span class="desk-chip">${n}: ${s === 'off' ? 'dropped' : s === 'with_editors' ? 'ready' : s ? 'being made' : 'not made yet'}</span>`).join('')}</div>` : '';
    return `<li class="desk-row"><div class="desk-copy"><p class="plan-line"><strong class="plan-time">${esc(clock(r.at))}</strong> ${kind(r)}</p><h3>${esc(r.title)}</h3><p>${sure ? `Cancel this time?${r.net === 'story' ? ' Any LinkedIn or Instagram time set for this story is cancelled too.' : ''}` : r.state === 'going' ? 'Going out now.' : `${esc(r.by)} set this.${HAND(r.net) ? ' You both get a reminder to post it by hand.' : ''}`}</p>${posts}</div><div class="desk-actions">${sure ? btn('Keep it',{keep:1})+btn('Yes, cancel',{cancel:key(r)}) : r.state === 'going' ? '' : (may ? btn('Cancel',{ask:key(r)},false,`Cancel: ${KIND[r.net]}, ${r.title}`) : '')+open(r,'Change the time')}</div></li>`;
  }
  const ready = (r, may) => `<li class="desk-row"><div class="desk-copy">${kind(r)}<h3>${esc(r.title)}</h3><p>${esc(r.section)}. ${r.net === 'story' ? `Draft ${esc(r.version)}, ready to read.` : r.live ? 'The web story is live.' : 'The web story is not live yet, so set its time first.'}</p></div><div class="desk-actions">${may && r.net !== 'story' ? btn('Drop',{off:key(r)},false,`Drop: ${KIND[r.net]}, ${r.title}`) : ''}${open(r,'Set a time',r.net === 'story')}</div></li>`;
  const WAS = {done:'Done',stopped:'Stopped',cancelled:'Cancelled'};
  const past = r => `<li class="desk-row"><div class="desk-copy">${kind(r)}<h3>${esc(r.title)}</h3><p><strong>${WAS[r.state] || ''}.</strong> ${esc(r.said)}${/[.!?]$/.test(r.said || '') ? '' : '.'} It was set for ${esc(dayName(r.at).replace(/^To/,'to'))}, ${esc(clock(r.at))}.</p></div><div class="desk-actions">${open(r,'Open')}</div></li>`;
  function draw(data, view) {
    const g = data.schedule, may = data.can_open, w = g.waiting.filter(r => fits(r,view.show)), all = g.ready.filter(r => fits(r,view.show)), list = view.all ? all : all.slice(0,8), week = Date.now()-7*86400000, old = g.past.filter(r => fits(r,view.show) && Date.parse(r.ended) > week).slice(0,20);
    const days = w.reduce((m,r) => { const k = dayKey(r.at); (m[k] = m[k] || []).push(r); return m; },{});
    const count = k => g.waiting.filter(r => fits(r,k)).length + g.ready.filter(r => fits(r,k)).length;
    return `<p class="growth-intro">Finish a story or a post now, and choose when it goes out. You give your code when you set the time. If anything in it changes after that, the time is cancelled and you are both told.</p>
      <div class="uh-chips" role="group" aria-label="Show">${Object.entries(SHOW).map(([k,v]) => `<button type="button" data-show="${k}" aria-pressed="${view.show === k}">${v} <span>${num(count(k))}</span></button>`).join('')}</div>
      <section class="desk-part"><header><h2>Going out</h2><span class="desk-count">${w.length}</span></header>${w.length ? Object.values(days).map(d => `<h3 class="plan-day">${esc(dayName(d[0].at))}</h3><ul>${d.map(r => planned(r,view,may)).join('')}</ul>`).join('') : '<p class="desk-empty">Nothing has a time yet.</p>'}</section>
      <section class="desk-part"><header><h2>Ready, with no time yet</h2><span class="desk-count">${all.length}</span></header>${all.length ? `<ul>${list.map(r => ready(r,may)).join('')}</ul>${list.length < all.length ? `<p class="desk-empty">${btn(`Show all ${all.length}`,{all:1})}</p>` : ''}` : '<p class="desk-empty">Nothing is waiting for a time.</p>'}${may ? '' : '<p class="desk-empty">Only Anshul and Divya can set a time.</p>'}</section>
      ${old.length ? `<details class="desk-part" data-fold="past"><summary><h2>Last seven days</h2><span class="desk-count">${old.length}</span></summary><ul>${old.map(past).join('')}</ul></details>` : ''}`;
  }
  let stop;
  window.stopScheduleBoard = () => { if (stop) stop(); stop = null; };
  window.mountScheduleBoard = function (root) {
    window.stopScheduleBoard(); if (!staff()) return;
    const view = {show:'all',all:false,asked:null}, opened = new Set();
    root.innerHTML = '<div class="app-overview desk-board today-board growth-board schedule-board"><div class="today-top"><p id="desk-note" role="status">Loading...</p><button type="button" class="btn" id="desk-refresh">Refresh</button></div><h1 class="today-title">Schedule</h1><div id="plan-body"></div></div>';
    const box = root.querySelector('.schedule-board'), body = root.querySelector('#plan-body'), note = root.querySelector('#desk-note');
    const tell = (text, bad) => { note.textContent = text; note.className = bad ? 'desk-problem' : ''; };
    const show = data => { body.innerHTML = draw(data,view); body.querySelectorAll('[data-fold]').forEach(el => { el.open = opened.has(el.dataset.fold); el.ontoggle = () => { opened[el.open ? 'add' : 'delete'](el.dataset.fold); }; }); };
    const f = feed('schedule','schedule',{show,tell,editing:() => view.asked !== null}); stop = f.stop;
    box.onclick = async e => {
      const t = e.target.closest('button'); if (!t || e.detail > 1) return; const d = t.dataset;
      if (t.id === 'desk-refresh') { tell('Checking...'); return f.load(); } if (!f.data) return;
      if (d.show) { view.show = d.show; view.all = false; show(f.data); body.querySelector(`[data-show="${d.show}"]`).focus(); }
      else if (d.all) { view.all = true; show(f.data); }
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
    return [...g.waiting,...g.past.filter(x => x.state === 'done')].map(x => ({id:'desk-'+x.id+'-'+x.net,_source:'desk',title:x.title,publishDate:dayKey(x.at),publishTime:new Date(x.at).toLocaleTimeString('en-GB',{...IST,hour:'2-digit',minute:'2-digit'}),contentType:x.net === 'story' && x.section !== 'News brief' ? 'Long view' : TYPE[x.net],channels:[CHANNEL[x.net]],owner:x.by,status:x.state === 'done' ? 'Published' : 'Scheduled'}));
  };
}());
