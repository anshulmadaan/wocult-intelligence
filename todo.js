/* Team tasks share Idea Board surfaces, with independent data and listeners. */
(function () {
  'use strict';
  const labels = {open:'Open', working:'Working on it', done:'Done'};
  const filters = {all:'All', mine:'My tasks', ...labels, overdue:'Overdue'};
  const empty = {all:'No tasks yet. Create the first task for the team.', mine:'Nothing assigned to you.',
    open:'No open tasks.', working:'No tasks in progress.', done:'No completed tasks yet.', overdue:'No overdue tasks.'};
  const priorities = {high:'High', medium:'Medium', low:'Low'};
  const esc = value => escapeHtml(String(value ?? ''));
  const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
  const date = (value,time=false) => value?.toDate ? value.toDate().toLocaleString(undefined,{
    day:'numeric',month:'short',year:'numeric',...(time ? {hour:'numeric',minute:'2-digit'} : {})
  }) : 'Saving...';
  const options = values => Object.entries(values).map(([key,label])=>`<option value="${key}">${label}</option>`).join('');
  const button = (action,label,cls='') => `<button type="button" class="btn ${cls}" data-task-action="${action}">${label}</button>`;
  const identity = () => ({createdByUid:currentUser.uid,createdByEmail:currentUser.email,createdByName:currentUser.displayName || currentUser.email});

  // Convert the local calendar day to an integer so DST cannot shift a deadline.
  function day(year,month,number) {
    return Date.UTC(year,month-1,number)/86400000;
  }
  function daysLeft(dueDate,now=new Date()) {
    if (!dueDate) return Infinity;
    return day(...dueDate.split('-').map(Number))-day(now.getFullYear(),now.getMonth()+1,now.getDate());
  }
  function overdue(task) { return task.status !== 'done' && daysLeft(task.dueDate)<0; }
  function compare(a,b) {
    const rank = t => t.status==='done' ? 2 : overdue(t) ? 0 : 1;
    return rank(a)-rank(b) || daysLeft(a.dueDate)-daysLeft(b.dueDate)
      || (b.createdAt?.toMillis() ?? Infinity)-(a.createdAt?.toMillis() ?? Infinity) || a.id.localeCompare(b.id);
  }
  function due(task) {
    if (!task.dueDate) return '';
    const n=daysLeft(task.dueDate);
    const formatted=new Date(task.dueDate+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
    const text=overdue(task) ? 'Overdue by '+(-n)+(n===-1?' day':' days') :
      n===0 ? 'Due today' : n===1 ? 'Due tomorrow' : 'Due '+formatted;
    return `<time class="todo-due${overdue(task)?' todo-late':''}" datetime="${esc(task.dueDate)}" title="${esc(formatted)}">${esc(text)}</time>`;
  }
  function activity(t,detail=false) {
    if (t.status==='done') return 'Done by '+t.completedByName+' \u00b7 '+date(t.completedAt,detail);
    if (t.status==='working') return 'Working on it \u00b7 '+t.statusChangedByName+(detail?' \u00b7 '+date(t.statusChangedAt,true):'');
    return detail && t.statusChangedByUid ? 'Reopened by '+t.statusChangedByName+' \u00b7 '+date(t.statusChangedAt,true) : '';
  }
  const priority = t => `<span class="idea-priority idea-priority-${esc(t.priority)}">${priorities[t.priority]} priority</span>`;
  let teardown;
  window.stopTodo = function () {
    if (teardown) teardown();
    teardown=null;
  };
  window.mountTodo = function (root) {
    window.stopTodo();
    if (currentAccessMode!=='staff' || !isStaffUser(currentUser)) return;
    const uid=currentUser.uid, email=currentUser.email.toLowerCase();
    let active=true, tasks=[], people=[], filter='all', loaded=false, rosterReady=false;
    let dialog, selected, stopComments, busy=false, focusReturn, timer;
    const allowed=()=>active && currentAccessMode==='staff' && isStaffUser(currentUser) && currentUser.uid===uid;
    const admin=()=>allowed() && isAdminUser(currentUser);
    const editable=t=>allowed() && (t.createdByUid===uid || admin());
    const person=address=>people.find(p=>p.email===address);
    const todos=db.collection('todos');
    root.innerHTML=`<div class="app-overview idea-board todo-board">
      <header class="app-page-header"><div><h1>To-do</h1><p>Keep track of what needs to get done across the team.</p></div>
      ${button('new','+ New task','idea-new')}</header>
      <div class="idea-filters" role="group" aria-label="Filter tasks">
        ${Object.entries(filters).map(([key,label])=>`<button type="button" data-task-filter="${key}" aria-pressed="${key==='all'}">${label}</button>`).join('')}
      </div><p id="todo-roster" role="status"></p><p id="todo-feedback" role="status"></p>
      <div id="todo-list" aria-live="polite">Loading tasks...</div></div>`;
    const list=root.querySelector('#todo-list'), feedback=root.querySelector('#todo-feedback');
    function matches(t) {
      if (filter==='mine') return t.assignedToEmail===email;
      if (filter==='overdue') return overdue(t);
      return filter==='all' || filter===t.status;
    }
    function draw() {
      if (!allowed() || !loaded) return;
      const visible=tasks.filter(matches).sort(compare);
      list.className=visible.length?'idea-grid':'app-dashboard-panel idea-empty';
      list.innerHTML=visible.length ? visible.map(t=>{
        const inactive=rosterReady && !person(t.assignedToEmail);
        return `<button type="button" class="idea-card todo-card" data-task-id="${esc(t.id)}" data-status="${esc(t.status)}">
          <span class="idea-badges">${priority(t)}<span class="idea-status">${labels[t.status]}</span></span>
          <h2>${esc(t.title)}</h2>${t.description?`<span class="idea-preview">${esc(t.description)}</span>`:''}
          <span class="todo-assigned">Assigned to ${esc(t.assignedToName)}${inactive?' (inactive)':''}</span>
          ${due(t)}${activity(t)?`<span class="idea-working">${esc(activity(t))}</span>`:''}
          <span class="idea-meta">Created by ${esc(t.createdByName)} \u00b7 ${esc(date(t.createdAt))}</span>
        </button>`;
      }).join('') : empty[filter];
    }
    function close() {
      if (stopComments) stopComments();
      stopComments=null;
      const id=selected?.id;
      selected=null;
      if (!dialog) return;
      dialog.close();dialog.remove();dialog=null;
      if (active) {
        const card=Array.from(list.children).find(el=>el.dataset.taskId===id);
        (card || (focusReturn?.isConnected && focusReturn) || root.querySelector('.idea-new')).focus();
      }
    }
    function open(title,markup) {
      close();
      focusReturn=document.activeElement;
      dialog=document.createElement('dialog');
      dialog.className='idea-dialog todo-dialog';
      dialog.setAttribute('aria-labelledby','todo-title');
      dialog.innerHTML=`<header class="idea-dialog-header"><h2 id="todo-title">${esc(title)}</h2>${button('close','Close')}</header>
        <p id="todo-error" role="alert"></p>${markup}`;
      dialog.oncancel=e=>{e.preventDefault();if(!busy)close();};
      dialog.onclick=e=>{if(!busy && e.target.closest('[data-task-action="close"]'))close();};
      document.body.append(dialog);dialog.showModal();
    }
    function controls() {
      dialog.querySelectorAll('button,select,input,textarea').forEach(el=>el.disabled=busy || (el.id==='todo-person' && !rosterReady));
    }
    async function save(operation,message,success) {
      if (!allowed() || busy || !dialog) return;
      const current=dialog;
      const error=dialog.querySelector('#todo-error');
      busy=true;controls();error.textContent='';
      try {
        await operation();
        if (active && dialog===current) success();
      } catch (_) {
        if (active && dialog===current) {
          refresh();
          error.textContent=message+' Please try again.';
          error.scrollIntoView({block:'nearest'});
        }
      } finally {
        busy=false;
        if (active && dialog===current) controls();
      }
    }
    const picker='<label class="wf-label" for="todo-person">Assigned to</label><select class="wf-input" id="todo-person" required></select>';
    function fillPicker() {
      const select=dialog?.querySelector('#todo-person');
      if (!select) return;
      const target=selected?.assignedToEmail || select.value;
      const previous=selected && !person(target);
      const hint=previous ? selected.assignedToName+(rosterReady?' (inactive)':'') : rosterReady?'Select a team member':'Loading team...';
      select.replaceChildren(new Option(hint,''));
      select.options[0].disabled=true;
      for(const p of people) select.add(new Option(p.name,p.email));
      select.value=person(target)?target:'';
      select.disabled=busy || !rosterReady;
    }
    function assignment() {
      const p=person(dialog.querySelector('#todo-person').value);
      if (!p) throw Error('Select an active team member');
      return {assignedToEmail:p.email,assignedToName:p.name};
    }
    function edit(t) {
      if (!allowed() || (t && !editable(t))) return;
      open(t?'Edit task':'New task',`<form id="todo-form">
        <label class="wf-label" for="todo-name">Task title</label><input class="wf-input" id="todo-name" maxlength="200" required>
        <label class="wf-label" for="todo-description">Description (optional)</label><textarea class="wf-textarea" rows="4" maxlength="10000" id="todo-description"></textarea>
        ${t?'':picker}
        <div class="todo-fields"><div><label class="wf-label" for="todo-priority">Priority</label>
        <select class="wf-input" id="todo-priority" required><option value="">Select priority</option>${options(priorities)}</select></div>
        <div><label class="wf-label" for="todo-date">Due date (optional)</label><input class="wf-input" type="date" id="todo-date" min="1000-01-01" max="9999-12-31"></div></div>
        <div class="idea-actions">${button('close','Cancel')}<button type="submit" class="btn">${t?'Save changes':'Create task'}</button></div></form>`);
      const field=id=>dialog.querySelector('#todo-'+id);
      fillPicker();
      field('name').value=t?.title || '';field('description').value=t?.description || '';
      field('priority').value=t?.priority || '';field('date').value=t?.dueDate || '';
      field('name').focus();
      field('form').onsubmit=e=>{
        e.preventDefault();
        const title=field('name').value.trim();
        if (!title) { field('error').textContent='Enter a task title.';field('name').focus();return; }
        if (t && !editable(t)) return;
        const content={title,description:field('description').value.trim(),priority:field('priority').value,
          dueDate:field('date').value || null,updatedAt:stamp()};
        save(()=>t ? todos.doc(t.id).update(content) :
          todos.add({...content,...assignment(),...identity(),status:'open',createdAt:stamp()}),
          'Could not save the task.',()=>{close();feedback.textContent=t?'Task updated.':'Task created.';});
      };
    }
    function refresh() {
      if (!selected || !dialog) return;
      const t=tasks.find(row=>row.id===selected.id);
      if (!t) {
        if (!busy) {close();feedback.textContent='This task was deleted.';}
        return;
      }
      selected=t;
      const el=id=>dialog.querySelector('#todo-'+id);
      el('title').textContent=t.title;
      el('summary').innerHTML=`<div class="idea-badges">${priority(t)}${due(t)}</div>
        ${t.description?`<p class="idea-description">${esc(t.description)}</p>`:''}
        <p class="idea-meta">Created by ${esc(t.createdByName)} \u00b7 ${esc(date(t.createdAt,true))}</p>`;
      el('status').value=t.status;
      el('activity').textContent=activity(t,true);
      fillPicker();
    }
    function move(status) {
      const done=status==='done', actor=identity(), remove=firebase.firestore.FieldValue.delete();
      return {status,updatedAt:stamp(),statusChangedAt:stamp(),statusChangedByUid:actor.createdByUid,
        statusChangedByEmail:actor.createdByEmail,statusChangedByName:actor.createdByName,
        completedAt:done?stamp():remove,completedByUid:done?actor.createdByUid:remove,
        completedByEmail:done?actor.createdByEmail:remove,completedByName:done?actor.createdByName:remove};
    }
    function removeTask(t) {
      if (!admin()) return;
      open('Delete this task?',`<p class="idea-description">${esc(t.title)}</p><p>This permanently removes the task and its comments.</p>
        <div class="idea-actions">${button('close','Cancel')}${button('confirm','Delete task','idea-danger')}</div>`);
      const ref=todos.doc(t.id);
      let removed=false;
      dialog.querySelector('[data-task-action="confirm"]').onclick=()=>{
        if (!admin()) return;
        save(async()=>{
          if (!removed) {await ref.delete();removed=true;}
          while (admin()) {
            const page=await ref.collection('comments').limit(400).get({source:'server'});
            if (page.empty) break;
            const batch=db.batch();
            page.docs.forEach(row=>batch.delete(row.ref));
            await batch.commit();
          }
        },'Could not finish deleting the task and comments.',()=>{close();feedback.textContent='Task deleted.';});
      };
    }
    function detail(t) {
      open(t.title,`<div id="todo-summary"></div>
        <div class="todo-fields"><div>${picker}</div><div><label class="wf-label" for="todo-status">Status</label>
        <select class="wf-input" id="todo-status">${options(labels)}</select></div></div>
        <p class="idea-meta" id="todo-activity" role="status"></p>
        <div class="idea-actions">${editable(t)?button('edit','Edit task'):''}${admin()?button('delete','Delete task','idea-danger'):''}</div>
        <section class="idea-discussion"><h3>Comments</h3><div id="todo-comments" aria-live="polite">Loading comments...</div>
        <form><label class="wf-label" for="todo-comment">Add a comment</label>
        <textarea class="wf-textarea" rows="3" required maxlength="4000" id="todo-comment"></textarea>
        <button class="btn" type="submit">Post comment</button></form></section>`);
      selected=t;refresh();
      const ref=todos.doc(t.id), comments=ref.collection('comments');
      const find=id=>dialog.querySelector('#todo-'+id);
      find('person').onchange=()=>save(()=>ref.update({...assignment(),updatedAt:stamp()}),'Could not reassign the task.',refresh);
      find('status').onchange=e=>save(()=>ref.update(move(e.target.value)),'Could not change status.',refresh);
      dialog.addEventListener('click',e=>{
        const action=e.target.closest('[data-task-action]')?.dataset.taskAction;
        if (!allowed() || busy || !selected) return;
        if (action==='edit') edit(selected);
        if (action==='delete') removeTask(selected);
      });
      const box=find('comments');
      stopComments=comments.orderBy('createdAt','asc').onSnapshot(snap=>{
        if (!allowed() || !box.isConnected) return;
        box.innerHTML=snap.empty?'<p class="idea-meta">No comments yet.</p>':snap.docs.map(row=>{
          const c=row.data();
          return `<article class="idea-comment"><p class="idea-meta">${esc(c.createdByName)} \u00b7 ${esc(date(c.createdAt,true))}</p>
            <p class="idea-description">${esc(c.body)}</p></article>`;
        }).join('');
      },()=>{if(box.isConnected) box.textContent='Could not load comments. Reopen this task to retry.';});
      dialog.querySelector('form').onsubmit=e=>{
        e.preventDefault();
        const field=find('comment'),body=field.value.trim();
        if (!body) {find('error').textContent='Enter a comment.';return;}
        save(()=>comments.add({body,...identity(),createdAt:stamp()}),'Could not post comment.',()=>{field.value='';});
      };
    }
    root.onclick=e=>{
      if (!allowed()) return;
      const chip=e.target.closest('[data-task-filter]');
      if (chip) {
        filter=chip.dataset.taskFilter;
        root.querySelectorAll('[data-task-filter]').forEach(el=>el.setAttribute('aria-pressed',String(el===chip)));
        draw();return;
      }
      feedback.textContent='';
      if (e.target.closest('[data-task-action="new"]')) return edit(null);
      const card=e.target.closest('[data-task-id]');
      const task=card && tasks.find(t=>t.id===card.dataset.taskId);
      if (task) detail(task);
    };
    const stopTasks=todos.orderBy('createdAt','desc').onSnapshot(snap=>{
      if (!allowed()) return;
      loaded=true;
      tasks=snap.docs.map(row=>({...row.data(),id:row.id}));
      draw();refresh();
    },()=>{
      if (!active) return;
      loaded=false;tasks=[];close();list.textContent='Could not load tasks. Reopen To-do to retry.';
    });
    const stopPeople=db.collection('staff_access').where('status','==','active').onSnapshot(snap=>{
      if (!allowed()) return;
      people=snap.docs.map(row=>row.data()).filter(p=>p.status==='active' && ['staff','admin'].includes(p.role))
        .sort((a,b)=>a.name.localeCompare(b.name));
      rosterReady=true;fillPicker();draw();
    },()=>{
      if (!active) return;
      people=[];rosterReady=false;fillPicker();draw();
      root.querySelector('#todo-roster').textContent='Could not load the team. Reopen To-do to retry.';
    });
    function schedule() {
      clearTimeout(timer);
      const next=new Date();next.setHours(24,0,0,0);
      timer=setTimeout(()=>{draw();refresh();schedule();},next.getTime()-Date.now()+100);
    }
    function resume(){if(!document.hidden){draw();refresh();schedule();}}
    schedule();document.addEventListener('visibilitychange',resume);
    teardown=()=>{
      active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',resume);
      stopTasks();stopPeople();close();root.onclick=null;root.replaceChildren();
    };
  };
}());
