/* Conversations: people worth talking to, where each approach stands, and the invitation. It never sends by itself. */
(function () {
  'use strict';
  const {esc,num,day,link,btn,field,busy,nothing,today,feed,copy,staff} = window.boardKit;
  const STAGE = {approach:'To invite',invited:'Invited',yes:'Said yes',suggested:'New suggestions',done:'Done',later:'Not now',no:'Not right for us'};
  const SHOW = {all:'Everyone',leader:'CEOs and leaders',expert:'Experts',written:'Writing',spoken:'Video and podcast'};
  const fits = (t, show) => show === 'leader' ? t.leader : show === 'expert' ? !t.leader : show === 'written' ? /written|byline|comment/.test(t.format) : show === 'spoken' ? /video|podcast|round/.test(t.format) : true;
  const form = (t, g) => `<form class="growth-form" data-form="${t.id || 0}"><h3>${t.id ? 'Change '+esc(t.name) : 'Add someone'}</h3><div>${field('name','Name',t.name || '',{must:true,max:80})}${field('role','What they do',t.role || '',{max:120})}${field('organisation','Organisation',t.organisation || '')}${field('format','What we would like',t.format || 'written interview',{options:g.formats.map(f => [f,f[0].toUpperCase()+f.slice(1)])})}${field('email','Their email',t.email || '',{type:'email',max:254})}${field('next_date','Next step by',t.next_date || '',{type:'date'})}${field('next_step','Next step',t.next_step || '',{max:200,wide:true})}${field('subject','What it is about',t.subject || '',{max:200,wide:true})}${field('question','The opening question',t.question || '',{area:true,wide:true,max:400})}${field('why','Why them, why now',t.why || '',{area:true,wide:true})}${field('notes','Notes',t.notes || '',{area:true,wide:true,max:1500})}</div><p class="desk-problem" data-wrong role="alert"></p><div class="desk-actions"><button class="btn desk-main">Save</button>${btn('Cancel',{edit:''})}</div></form>`;
  function person(t, g, view, may) {
    if (view.edit === String(t.id)) return `<li>${form(t,g)}</li>`;
    const j = g.jobs.find(x => x.kind === 'invite' && x.ref === String(t.id)), open = view.open === String(t.id) && t.invite, late = t.next_date && t.next_date <= today() && ['approach','invited','yes'].includes(t.stage);
    const NEXT = {approach:['invited','I have invited them'],invited:['yes','They said yes'],yes:['done','It is done']}[t.stage], n = t.name;
    const acts = !may ? '' : t.stage === 'suggested' ? btn('Invite them',{stage:'approach',id:t.id},true,'Invite '+n)+btn('Not now',{stage:'later',id:t.id},false,n+': not now')+btn('Not right for us',{stage:'no',id:t.id},false,n+' is not right for us') : ['later','no','done'].includes(t.stage) ? btn('Bring back',{stage:'approach',id:t.id},false,'Bring back '+n) : `${t.invite ? btn(open ? 'Hide the invitation' : 'Read the invitation',{open:open?'':t.id},!open,(open?'Hide':'Read')+' the invitation to '+n) : ''}${!j ? btn(t.invite ? 'Write it again' : 'Write the invitation',{ask:'invite',id:t.id},!t.invite,'Write an invitation to '+n) : ''}${btn(NEXT[1],{stage:NEXT[0],id:t.id},false,n+': '+NEXT[1])}${btn('Not now',{stage:'later',id:t.id},false,n+': not now')}`;
    const about = t.live_url ? link(t.live_url,t.subject) : esc(t.subject);
    return `<li class="desk-row growth-tall"><div class="desk-copy"><h3>${esc(n)}<small> ${esc([t.role,t.organisation].filter(Boolean).join(', '))}</small></h3><p class="talk-tags"><span class="today-kind" data-kind="${t.leader?'partner':'linkedin'}">${t.leader?'Leader':'Expert'}</span> <strong>${esc((t.format || '').replace(/^./,c => c.toUpperCase()))}</strong></p>${t.subject ? `<p>About: ${about}</p>` : ''}${t.question ? `<p class="talk-question">${esc(t.question)}</p>` : ''}${t.why ? `<p>${esc(t.why)} ${t.source_url ? link(t.source_url,'See why') : ''}</p>` : ''}${may ? `<p>${t.email ? esc(t.email)+(t.email_source ? ` (${link(t.email_source,'published here')})` : '') : 'No published address yet'}</p>` : ''}${t.next_step ? `<p class="${late?'growth-late':''}">Next: ${esc(t.next_step)}${t.next_date ? `, by ${esc(day(t.next_date))}` : ''}</p>` : ''}${t.notes ? `<p>${esc(t.notes)}</p>` : ''}${busy(j)}${nothing(j)}
      ${open ? `<div class="growth-options"><p><strong>Subject:</strong> ${esc(t.invite.subject)}</p><p class="growth-mail">${esc(t.invite.body)}</p><p><strong>Five questions to ask</strong></p><ol>${t.invite.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ol><div class="desk-actions">${btn('Send from desk@wocult.com',{send:t.id},true)}${btn('Copy the invitation',{copy:t.invite.subject+'\n\n'+t.invite.body})}${btn('Copy the questions',{copy:t.invite.questions.map((q,n) => `${n+1}. ${q}`).join('\n')})}</div><p class="growth-soft">Send gives you an email with the exact text. It leaves only when you enter your 6-digit code there.</p></div>` : ''}</div>${may ? `<div class="desk-actions growth-acts">${acts}${btn('Change',{edit:t.id},false,'Change '+n)}</div>` : ''}</li>`;
  }
  function draw(data, view) {
    const g = data.talks, may = data.can_open, j = g.jobs.find(x => x.kind === 'talks'), people = g.people.filter(t => fits(t,view.show)), most = view.all ? 400 : 8;
    const parts = Object.entries(STAGE).map(([k,title]) => { const list = people.filter(t => t.stage === k); if (!list.length) return ''; const cut = k === 'suggested' ? list.slice(0,most) : list, rows = `<ul>${cut.map(t => person(t,g,view,may)).join('')}</ul>${cut.length < list.length ? `<p class="desk-empty">${btn(`Show all ${list.length}`,{all:1})}</p>` : ''}`, head = `<h2>${title}</h2><span class="desk-count">${list.length}</span>`; return ['later','no','done'].includes(k) ? `<details class="desk-part" data-fold="${k}"><summary>${head}</summary>${rows}</details>` : `<section class="desk-part"><header>${head}</header>${rows}</section>`; }).join('');
    return `<p class="growth-intro">People who could talk to us, and what we would ask them. Every scan adds the people behind its story ideas.</p>
      ${may ? `<section class="desk-part"><div class="growth-body talk-ask">${j && j.status === 'requested' ? busy(j) : `<form data-ask="talks"><label for="talk-note">Who should the desk look for?</label><div><input id="talk-note" name="note" maxlength="400" placeholder="A name, a company or a subject. Leave it empty for our best choices"><button class="btn desk-main">Find people</button></div></form>${nothing(j)}`}<p class="growth-soft">At least half of what comes back will lead an organisation. Or ${btn('Add someone you know',{edit:'0'})}</p></div></section>` : ''}
      ${view.edit === '0' ? `<section class="desk-part">${form({},g)}</section>` : ''}
      <div class="uh-chips" role="group" aria-label="Show">${Object.entries(SHOW).map(([k,v]) => `<button type="button" data-show="${k}" aria-pressed="${view.show===k}">${v} <span>${num(g.people.filter(t => !['later','no','done'].includes(t.stage) && fits(t,k)).length)}</span></button>`).join('')}</div>
      ${parts || '<section class="desk-part"><p class="desk-empty">Nobody here yet. Ask the desk to find people, or add someone you know.</p></section>'}`;
  }
  let stop;
  window.stopTalksBoard = () => { if (stop) stop(); stop = null; };
  window.mountTalksBoard = function (root) {
    window.stopTalksBoard(); if (!staff()) return;
    const view = {edit:null,open:null,show:'all',all:false}, opened = new Set();
    root.innerHTML = '<div class="app-overview desk-board today-board growth-board"><div class="today-top"><p id="desk-note" role="status">Loading...</p><button type="button" class="btn" id="desk-refresh">Refresh</button></div><h1 class="today-title">Conversations</h1><div id="talk-body"></div></div>';
    const box = root.querySelector('.growth-board'), body = root.querySelector('#talk-body'), note = root.querySelector('#desk-note');
    const tell = (text, bad) => { note.textContent = text; note.className = bad ? 'desk-problem' : ''; };
    const show = data => { body.innerHTML = draw(data,view); body.querySelectorAll('[data-fold]').forEach(el => { el.open = opened.has(el.dataset.fold); el.ontoggle = () => { opened[el.open ? 'add' : 'delete'](el.dataset.fold); }; }); };
    const f = feed('talks','talks',{show,tell,editing:() => view.edit !== null || Boolean(body.querySelector('#talk-note')?.value)}); stop = f.stop;
    box.onclick = e => {
      const t = e.target.closest('button'); if (!t || e.detail > 1 || t.type === 'submit') return; const d = t.dataset;
      if (t.id === 'desk-refresh') { tell('Checking...'); return f.load(); } if (!f.data) return;
      if (d.edit !== undefined) { view.edit = d.edit === '' ? null : d.edit; show(f.data); body.querySelector('.growth-form input')?.focus(); }
      else if (d.open !== undefined) { view.open = d.open || null; show(f.data); }
      else if (d.show) { view.show = d.show; show(f.data); body.querySelector(`[data-show="${d.show}"]`).focus(); }
      else if (d.all) { view.all = true; show(f.data); }
      else if (d.copy !== undefined) copy(d.copy,tell);
      else if (d.ask) f.send({do:'ask',kind:d.ask,id:d.id || 0},'Asking the desk...','Asked. You will get an email when the invitation is ready to read.');
      else if (d.answer) f.send({do:'answer',id:d.id,reply:d.answer},'Saving...','Closed.');
      else if (d.stage) f.send({do:'stage',id:d.id,stage:d.stage},'Saving...',{approach:'Moved to To invite. Next, ask the desk to write the invitation.',yes:'Good news. Agree the questions and a date.',done:'Well done.',no:'Noted. The desk will not suggest them again.',later:'Parked under Not now.'}[d.stage] || 'Saved, with a date to follow up.');
      else if (d.send) f.send({do:'send',id:d.send},'Getting it ready...','Ready. Open the email you just got, read it, and give your code there to send it.');
    };
    box.onsubmit = async e => { e.preventDefault(); const p = new URLSearchParams(new FormData(e.target)); if (e.target.dataset.ask) { p.set('do','ask'); p.set('kind','talks'); e.target.reset(); return f.send(p,'Asking the desk...','Asked. You will get an email when there are people to look at.'); } p.set('do','save'); p.set('id',e.target.dataset.form); const was = view.edit; view.edit = null; if (!(await f.send(p,'Saving...','Saved.'))) view.edit = was; };
    f.load();
  };
}());
