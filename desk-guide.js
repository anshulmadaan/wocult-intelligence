/* Two reference tabs on the Desk screen: how we find stories, and our standards. Read only: the words come from the desk and are changed from Claude. */
(function () {
  'use strict';
  const TABS = [['stories','Stories'],['flow','How we find stories'],['standards','Our standards']];
  const esc = value => escapeHtml(String(value ?? ''));
  const safe = url => /^https:\/\//.test(url || '') ? esc(url) : '';
  // Bold is written as **words** and a link as [words](address). Everything else is plain text.
  const rich = value => esc(value).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const paras = value => String(value || '').split(/\n\n+/).filter(Boolean).map(p => `<p>${rich(p)}</p>`).join('');

  const node = (n, extra = '') => `<div class="flow-node ${extra}">${n.tag ? `<span class="flow-tag">${esc(n.tag)}</span>` : ''}<h4>${rich(n.title)}</h4>${paras(n.text)}</div>`;
  const STEP = {
    start: s => node(s,'flow-start'),
    step: s => node(s),
    end: s => node(s,'flow-end'),
    key: s => node(s,'flow-key'),
    part: s => `<div class="flow-part"><h3>${esc(s.title)}</h3>${paras(s.text)}</div>`,
    split: s => `<div class="flow-split">${s.title ? `<p class="flow-split-title">${esc(s.title)}</p>` : ''}<ul>${s.items.map(i => `<li>${node(i)}</li>`).join('')}</ul></div>`,
    lanes: s => `<div class="flow-lanes">${s.lanes.map(l => `<section><h4>${esc(l.title)}</h4><p class="flow-when">${esc(l.when)}</p><ol>${l.steps.map(x => `<li>${node(x)}</li>`).join('')}</ol></section>`).join('')}</div>`,
    ask: s => `<div class="flow-ask"><div class="flow-node flow-question"><span class="flow-tag">Question</span><h4>${rich(s.title)}</h4>${paras(s.text)}</div><div class="flow-out"><span class="flow-answer">${esc(s.out_answer || 'No')}</span>${node(s.out,'flow-left')}</div><span class="flow-answer flow-on">${esc(s.answer || 'Yes')}</span></div>`
  };
  const flow = data => `<div class="flow">${data.steps.map(s => `<div class="flow-row" data-kind="${esc(s.kind)}">${(STEP[s.kind] || STEP.step)(s)}</div>`).join('')}</div>`;

  const picture = i => `<figure class="guide-picture"><a href="${safe(i.src)}" target="_blank" rel="noopener noreferrer"><img src="${safe(i.src)}" alt="${esc(i.alt)}" loading="lazy" data-shape="${esc(i.shape || 'wide')}"></a><figcaption><strong>${esc(i.title)}</strong>${i.text ? `<span>${rich(i.text)}</span>` : ''}</figcaption></figure>`;
  const BLOCK = {
    text: b => paras(b.text),
    title: b => `<h3>${esc(b.text)}</h3>`,
    list: b => `<ul>${b.items.map(i => `<li>${rich(i)}</li>`).join('')}</ul>`,
    steps: b => `<ol>${b.items.map(i => `<li>${rich(i)}</li>`).join('')}</ol>`,
    table: b => `<div class="guide-table"><table><thead><tr>${b.head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
    compare: b => `<div class="guide-compare">${b.items.map(i => `<div><p class="guide-no"><span>Weak</span>${rich(i.weak)}</p><p class="guide-yes"><span>Strong</span>${rich(i.strong)}</p>${i.why ? `<p class="guide-why">${rich(i.why)}</p>` : ''}</div>`).join('')}</div>`,
    sample: b => `<blockquote class="guide-sample"><p class="guide-label">${esc(b.label || 'Sample')}</p>${b.title ? `<p><strong>${esc(b.title)}</strong></p>` : ''}${paras(b.text)}${b.note ? `<p class="guide-why">${rich(b.note)}</p>` : ''}</blockquote>`,
    pictures: b => `<div class="guide-pictures" data-shape="${esc(b.shape || 'wide')}">${b.items.map(i => picture({...i,shape:b.shape})).join('')}</div>`
  };
  const standards = data => `<nav class="guide-nav" aria-label="Standards">${data.sections.map(s => `<button type="button" class="btn" data-go="${esc(s.id)}">${esc(s.title)}</button>`).join('')}</nav>${data.sections.map(s => `<section class="desk-part guide-section" id="guide-${esc(s.id)}" tabindex="-1"><header><h2>${esc(s.title)}</h2></header><div class="guide-body">${s.blocks.map(b => BLOCK[b.kind] ? BLOCK[b.kind](b) : '').join('')}</div></section>`).join('')}`;
  const DRAW = {flow, standards};
  const day = t => new Date(t).toLocaleDateString('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'long',year:'numeric'});

  window.deskGuideTabs = () => `<div class="desk-tabs" role="tablist" aria-label="Desk">${TABS.map(([key,name],n) => `<button type="button" role="tab" id="desk-tab-${key}" data-tab="${key}" aria-controls="${key === 'stories' ? 'desk-stories' : 'desk-guide'}" aria-selected="${n === 0}" tabindex="${n ? -1 : 0}">${name}</button>`).join('')}</div>`;
  window.wireDeskGuide = function (root, desk) {
    const tabs = [...root.querySelectorAll('[data-tab]')], stories = root.querySelector('#desk-stories'), box = root.querySelector('#desk-guide'), refresh = root.querySelector('#desk-refresh'), kept = {};
    let open = 'stories';
    async function show(key, focus) {
      open = key;
      tabs.forEach(t => { const on = t.dataset.tab === key; t.setAttribute('aria-selected',on); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
      stories.hidden = key !== 'stories';
      refresh.hidden = key !== 'stories';
      box.hidden = key === 'stories';
      if (key === 'stories') return;
      box.setAttribute('aria-labelledby','desk-tab-'+key);
      if (!kept[key]) {
        box.innerHTML = '<p class="guide-top" role="status">Loading...</p>';
        try {
          const response = await fetch(desk.feed+'?guide='+key,{headers:{Authorization:'Bearer '+await desk.token()},cache:'no-store'});
          const data = await response.json();
          if (!response.ok || data.empty) throw new Error();
          kept[key] = `<p class="guide-top">${esc(data.intro)} Last updated on ${esc(day(data.updated_at))}. For reference only: changes are made from Claude.</p>${DRAW[key](data)}`;
        } catch (_) {
          if (desk.allowed() && open === key) box.innerHTML = '<p class="guide-top desk-problem" role="status">This page could not be loaded. Open the tab again to retry.</p>';
          return;
        }
      }
      if (desk.allowed() && open === key) box.innerHTML = kept[key];
    }
    tabs.forEach((tab,n) => {
      tab.onclick = () => show(tab.dataset.tab);
      tab.onkeydown = e => { const to = {ArrowRight:n+1,ArrowLeft:n-1,Home:0,End:tabs.length-1}[e.key]; if (to === undefined) return; e.preventDefault(); show(tabs[(to+tabs.length)%tabs.length].dataset.tab,true); };
    });
    box.onclick = e => { const go = e.target.closest('[data-go]'), part = go && box.querySelector('#guide-'+go.dataset.go); if (part) { part.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',block:'start'}); part.focus({preventScroll:true}); } };
  };
}());
