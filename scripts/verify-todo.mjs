import {readFileSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(pathToFileURL(resolve(process.argv[2]||'tmp/theme-reference-15.24/tooling/node_modules/playwright/index.mjs')));
const out=resolve(process.argv[3]||'tmp/todo-15.38/browser');mkdirSync(out,{recursive:true});
const source=resolve(process.argv[4]||'.');
const browser=await chromium.launch({channel:'chrome',headless:true,ignoreDefaultArgs:['--hide-scrollbars']});
const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:"America/Los_Angeles",hasTouch:true,reducedMotion:'reduce'});
await page.route('**/*',async route=>{
 const url=new URL(route.request().url());
 if(url.hostname!=='theme.test')return route.fulfill({status:503,body:'{"error":"Read-only fixture"}',contentType:'application/json'});
 const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
 if(!['index.html','todo.js','desk-board.js','idea-board.js','app-navigation.js','app-ui.css','app-ui.js'].includes(name)&&!name.startsWith('assets/fonts/'))return route.fulfill({status:404,body:''});
 return route.fulfill({body:readFileSync(resolve(source,name)),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'}[extname(name)]});
});
await page.goto('http://theme.test');await page.waitForFunction(()=>typeof showAppSection==='function');


await page.evaluate(()=>{
 const records=new Map(),listeners=new Set();let id=0,tick=0;
 window.fixture={records,listeners,fail:false};
 const stamp=()=>{const time=1791360000000+(++tick)*1000;return {toDate:()=>new Date(time),toMillis:()=>time};};
 window.firebase={firestore:{FieldValue:{serverTimestamp:stamp,delete:()=>null}}};
 function snapshot(path,field,direction,limit){let rows=[...records.entries()].filter(([key])=>key.startsWith(path+'/')&&key.split('/').length===path.split('/').length+1).map(([key,value])=>({id:key.split('/').at(-1),data:()=>value,ref:documentRef(key)}));if(field)rows.sort((a,b)=>(a.data()[field].toDate()-b.data()[field].toDate())*(direction==='desc'?-1:1));if(limit)rows=rows.slice(0,limit);return {docs:rows,empty:!rows.length};}
 function emit(){listeners.forEach(l=>l.cb(snapshot(l.path,l.field,l.direction,l.limit)));}
 function check(){if(fixture.fail)throw Error('Fixture write failure');}
 function documentRef(path){return {id:path.split('/').at(-1),collection:n=>query(path+'/'+n),update:async data=>{check();const next={...records.get(path),...data};for(const key of Object.keys(next))if(next[key]===null)delete next[key];records.set(path,next);emit();},delete:async()=>{check();records.delete(path);emit();}};}
 function query(path,field,direction,limit){return {where:(k,op,v)=>{if(k!=='status'||op!=='=='||v!=='active')throw Error('Wrong roster query');return query(path);},doc:id=>documentRef(path+'/'+id),orderBy:(f,d)=>query(path,f,d,limit),limit:n=>query(path,field,direction,n),get:async()=>snapshot(path,field,direction,limit),add:async data=>{check();records.set(path+'/'+(++id),data);emit();return {id:String(id)};},onSnapshot:(cb,error)=>{const l={path,field,direction,limit,cb,error};listeners.add(l);if(fixture.readFail)error(Error('Fixture read failure'));else if(!fixture.loading)cb(snapshot(path,field,direction,limit));return ()=>listeners.delete(l);}};}
 db={collection:n=>query(n),batch:()=>{const refs=[];return {delete:r=>refs.push(r),commit:async()=>{if(fixture.cleanupFail)throw Error('Fixture cleanup failure');for(const ref of refs)await ref.delete();}}}};
 window.asUser=(role='staff',mode='staff')=>{
   hideAllAppScreens();currentUser={uid:'me',displayName:'Maya',email:'me@example.test',emailVerified:true};
   staffAccess={email:currentUser.email,role,status:'active'};currentAccessMode=mode;renderAppShell();showAppSection('todo');
 };
 window.emitTasks=emit;
 for(const [email,name,role,status] of [['me','Maya','staff','active'],['a','Alex','admin','active'],['z','Zara','staff','revoked']]){
   records.set('staff_access/'+email,{name,email:email+'@example.test',role,status});
 }
 asUser();
});
page.setDefaultTimeout(4500);
const el=s=>page.locator(s), press=name=>page.getByRole('button',{name,exact:true}).click();
const filter=key=>el('[data-task-filter="'+key+'"]').click();
const titles=()=>el('.todo-card h2').allTextContents();
const close=()=>page.keyboard.press('Escape');
const card=name=>el('.todo-card').filter({hasText:name});
const check=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
 [...document.querySelectorAll('.todo-dialog,.todo-board .idea-filters,.todo-card')].every(x=>x.scrollWidth<=x.clientWidth+1 && x.getBoundingClientRect().right<=innerWidth+1)));
try {
 assert.equal(await el('#todo-list').textContent(),'No tasks yet. Create the first task for the team.');
 assert.equal(await el('[data-section="admin"]').count(),0);
 await press('+ New task');
 assert.equal(await el('#todo-status').count(),0);
 assert.deepEqual(await el('#todo-person option').allTextContents(),['Select a team member','Alex','Maya']);
 await el('#todo-name').fill('No date');
 await el('#todo-person').selectOption('me@example.test');
 await el('#todo-priority').selectOption('high');
 await page.evaluate(()=>fixture.fail=true);await press('Create task');
 assert.match(await el('#todo-error').textContent(),/Could not/);
 await page.evaluate(()=>fixture.fail=false);await press('Create task');
 assert.equal(await el('.todo-card').getAttribute('data-status'),'open');
 assert.equal(await el('.todo-due').count(),0);
 await page.evaluate(()=>{
   const base=fixture.records.get('todos/1');
   for (const [id,title,status,offset] of [['2','Past','open',-2],['3','Today','working',0],['4','Finished','done',-4],['5','Next','open',1]]){
     const d=new Date();d.setDate(d.getDate()+offset);
     fixture.records.set('todos/'+id,{...base,title,status,description:'Review the latest copy.',createdByUid:'a',createdByName:'Alex',
       assignedToEmail:'a@example.test',assignedToName:'Alex',statusChangedByName:'Alex',statusChangedByUid:'a',
       completedByName:'Alex',completedAt:base.createdAt,statusChangedAt:base.createdAt,
       dueDate:[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
   }
   emitTasks();
 });
 for(const [key,expected] of Object.entries({mine:['No date'],open:['Past','Next','No date'],working:['Today'],done:['Finished'],overdue:['Past'],all:['Past','Today','Next','No date','Finished']})){
   await filter(key);assert.deepEqual(await titles(),expected);
 }
 assert.equal(await el('.todo-late').textContent(),'Overdue by 2 days');
 assert.equal(await el('.todo-card[data-task-id="3"] time').textContent(),'Due today');
 assert.equal(await el('.todo-card[data-task-id="5"] time').textContent(),'Due tomorrow');
 await card('Past').click();
 assert.equal(await el('[data-task-action="edit"],[data-task-action="delete"]').count(),0);
 await el('#todo-comment').fill('Keep this text while another person updates the task.');
 await page.evaluate(()=>{fixture.records.get('staff_access/a').status='revoked';emitTasks();});
 assert.match(await el('#todo-person option').first().textContent(),/inactive/);
 await el('#todo-person').selectOption('me@example.test');
 await el('#todo-status').selectOption('done');
 assert.match(await el('#todo-activity').textContent(),/Done by Maya/);
 await el('#todo-status').selectOption('working');
 assert.equal(await page.evaluate(()=>'completedAt' in fixture.records.get('todos/2')),false);
 await press('Post comment');assert.match(await el('.idea-comment').textContent(),/Keep this text/);
 await close();
 await page.evaluate(()=>{fixture.records.get('staff_access/a').status='active';emitTasks();});
 await card('No date').click();await press('Edit task');await el('#todo-description').fill('Updated');await press('Save changes');
 assert.match(await card('No date').textContent(),/Updated/);
 for(const width of [360,390,430,768,1440]){
   await page.setViewportSize({width,height:780});
   for(const theme of ['light','dark']){
     await page.evaluate(t=>{if(document.documentElement.dataset.theme!==t)toggleAppTheme();},theme);
     await check();
     assert.match(await card('Past').textContent(),/Working on it \u00b7 Maya/);
     const cols=await el('.idea-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
     assert.equal(cols,width<=600?1:width<=1200?2:3);
     for(const [state,light,dark] of [['working','rgb(255, 244, 204)','rgb(57, 52, 33)'],['done','rgb(236, 234, 230)','rgb(50, 49, 48)']]){
       assert.equal(await el('.todo-card[data-status="'+state+'"]').first().evaluate(e=>getComputedStyle(e).backgroundColor),theme==='light'?light:dark);
     }
     await page.screenshot({path:resolve(out,'board-'+width+'-'+theme+'.png')});
     await card('Past').tap();await check();
     assert((await el('dialog').boundingBox()).height<=780);
     for(const id of ['#todo-person','#todo-status'])assert((await el(id).boundingBox()).height>=44);
     await el('#todo-person').selectOption('a@example.test');await el('#todo-status').selectOption('open');
     await el('#todo-status').selectOption('working');await el('#todo-person').selectOption('me@example.test');
     await page.screenshot({path:resolve(out,'detail-'+width+'-'+theme+'.png')});
     await close();await press('+ New task');await check();await close();
   }
 }
 await page.evaluate(()=>asUser('admin'));await card('Past').click();await press('Delete task');await press('Cancel');
 assert.equal(await card('Past').count(),1);
 await card('Past').click();await press('Delete task');await press('Delete task');
 assert.equal(await page.evaluate(()=>[...fixture.records.keys()].some(k=>k.startsWith('todos/2'))),false);
 await page.evaluate(()=>{showAppSection('todo');showAppSection('todo');});
 assert.equal(await page.evaluate(()=>fixture.listeners.size),2);
 await page.evaluate(()=>showAppSection('draft'));
 assert.equal(await page.evaluate(()=>fixture.listeners.size),0);
 for(const mode of ['guest','guest_writer','podcast_prep_guest']){
   await page.evaluate(m=>asUser('staff',m),mode);
   assert.equal(await el('[data-section="todo"]').count(),0);
   assert.equal(await page.evaluate(()=>fixture.listeners.size),0);
 }
 console.log('PASS To-do creation, errors, filters, ordering, assignments, completion, comments, deletion, listeners, guest isolation and 10 responsive theme cases');
} finally {await browser.close();}
