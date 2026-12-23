// Read-only browser regression checks. Install Playwright in a temporary tooling
// directory, then pass its index.mjs path as the first argument. No backend calls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(resolve(process.argv[2] || 'tmp/theme-reference-15.24/tooling/node_modules/playwright/index.mjs')));
const source = resolve('.');
const browser = await chromium.launch({channel:'chrome',headless:true});
const context = await browser.newContext({viewport:{width:1440,height:860},reducedMotion:'reduce'});
await context.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.hostname !== 'shell.test') return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Offline visual fixture"}'});
  const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!['index.html','idea-board.js','app-navigation.js','app-ui.js','app-ui.css'].includes(path) && !path.startsWith('assets/fonts/')) return route.fulfill({status:404,body:''});
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'};
  return route.fulfill({contentType:types[extname(path)],body:readFileSync(resolve(source,path))});
});
const page = await context.newPage();
await page.goto('http://shell.test/');
await page.waitForFunction(()=>typeof showAppSection === 'function');

page.setDefaultTimeout(4000);
try {
  await page.evaluate(()=>{
    window.users=[
      {email:'z@example.test',name:'Zed',role:'staff',status:'active'},
      {email:'a@example.test',name:'Ada',role:'staff',status:'revoked'},
      {email:'me@example.test',name:'Me',role:'admin',status:'active'},
      {email:'pending@example.test',name:'Pending',role:'admin',status:'invited'},
      {email:'unregistered@example.test',name:'Unregistered',role:'staff',status:'active'}
    ];
    window.stops=[];
    window.writes=[];
    window.db={collection(name){
      const q={doc:()=>q,where:()=>q,orderBy:()=>q,limit:()=>q,
        onSnapshot(opts,next){window.emit=(role,status='active',fromCache=false)=>next({
          metadata:{fromCache},exists:true,data:()=>({...users[2],role,status})});return ()=>stops.push('access');},
        async get(){return {empty:true,forEach(){},docs:name==='staff_access'?users.map(row=>({data:()=>row})):[]};}};
      return q;
    }};
    window.auth={signOut(){sessionStorage.setItem('qaStops',stops.join(','));return Promise.resolve();}};
    window.workerFetch=async(path,opts)=>{
      const input=JSON.parse(opts.body);
      if(path==='/admin/setup-eligibility') return {ok:true,json:async()=>({eligible:input.email==='unregistered@example.test'})};
      writes.push(input);
      return {ok:true};
    };
    handleAuthStateChanged({email:'Me@example.test',uid:'me',emailVerified:true});
    emit('admin','active',true);
    if(isStaffUser(currentUser))throw Error('Cache authorized');
    emit('staff');
    emit('admin');
    showAppSection('admin');
  });
  await page.getByText('User access',{exact:true}).first().click();
  const rows=page.locator('.access-row:not(.access-labels)');
  await rows.first().waitFor();
  assert.deepEqual(await rows.locator('div:first-child').allTextContents(),['Me','Unregistered','Zed','Pending','Ada']);
  assert.equal(await rows.first().locator('button').count(),1);
  assert.deepEqual(await rows.nth(3).locator('button').allTextContents(),['Resend invitation','Revoke invitation','Access history']);
  await rows.nth(1).getByText('Send invitation',{exact:true}).waitFor();
  assert.equal(await rows.nth(2).getByText('Send invitation',{exact:true}).count(),0);
  await page.getByText('+ Add user',{exact:true}).click();
  await page.locator('#landing-user-access input[name=fullName]').fill('New');
  await page.locator('#landing-user-access input[name=email]').fill('NEW@Example.test');
  await page.getByRole('dialog',{name:'Add user'}).getByRole('button',{name:'Send invitation',exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>writes[0]),{action:'invite',role:'staff',email:'new@example.test',name:'New'});
  page.once('dialog',async d=>{assert.match(d.message(),/Revoke access for Zed/);await d.dismiss();});
  await rows.nth(2).getByText('Revoke',{exact:true}).click();
  assert.equal(await page.evaluate(()=>writes.length),1);
  await rows.nth(1).getByText('Send invitation',{exact:true}).click();
  assert.deepEqual(await page.evaluate(()=>writes[1]),{email:'unregistered@example.test',action:'send_setup_invitation'});
  await rows.first().getByText('Access history').click();
  await page.evaluate(()=>emit('staff'));
  assert.equal(await page.locator('#app-nav [data-section=admin]').count(),0);
  assert.equal(await rows.count(),0);
  assert.equal(await page.evaluate(()=>isStaffUser(currentUser)),true);
  await page.evaluate(()=>{
    editorialCalendarState.unsubscribe=()=>stops.push('calendar');
    window.stopIdeaBoard=()=>stops.push('ideas');
    emit('staff','revoked');
  });
  await page.waitForFunction(()=>sessionStorage.qaStops && document.body.style.visibility!=='hidden');
  assert.equal(await page.evaluate(()=>sessionStorage.qaStops),'access,ideas,calendar');
  await page.evaluate(()=>handleAuthStateChanged(null));
  assert.match(await page.locator('#access-error').textContent(),/access has been revoked/);
  console.log('PASS live role transitions, Admin UI, cache denial, revocation, listener cleanup and sign-out notice');
} finally { await browser.close(); }
