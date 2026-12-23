// Run with firebase emulators:exec --only auth --project demo-wocult-auth.
// Pass a Playwright module path and optionally a directory of downloaded app files.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const { chromium } = await import(pathToFileURL(resolve(process.argv[2] || 'tmp/theme-reference-15.24/tooling/node_modules/playwright/index.mjs')));
const source = resolve(process.argv[3] || '.');
const emulator = 'http://127.0.0.1:9099';
const project = 'demo-wocult-auth';
const html = readFileSync(resolve(source,'index.html'),'utf8')
  .replace(/firebase\.initializeApp\(\{[\s\S]*?\}\);/, 'firebase.initializeApp({apiKey:"demo-key",projectId:"demo-wocult-auth",authDomain:"demo-wocult-auth.firebaseapp.com",storageBucket:"demo-wocult-auth.appspot.com"});')
  .replace('auth = firebase.auth();', 'auth = firebase.auth(); auth.useEmulator("'+emulator+'",{disableWarnings:true});')
  .replace('var accessKeyFromUrl =', `
    window.reads = 0;
    window.destination = '';
    db.collection = function(name) {
      if (name !== 'staff_access') throw Error('Unexpected collection');
      reads++;
      return {doc: email => ({onSnapshot: (options, next) => {
        const role = email.split('-')[0];
        next({metadata:{},exists:['staff','admin'].includes(role),data:()=>({email,role,status:'active'})});
        return () => {};
      }})};
    };
    loadNotifications = () => {};
    routeStaffViewFromUrl = () => false;
    goToLanding = () => destination = isAdminUser(currentUser) ? 'admin' : 'staff';
    loadGuestWriterProfile = () => destination = 'writer';
    loadPodcastPrepGuestSession = () => destination = 'podcast';
    var accessKeyFromUrl =`);
assert(html.includes('auth.useEmulator') && html.includes('apiKey:"demo-key"'));
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const context = await browser.newContext({viewport:{width:360,height:760},serviceWorkers:'block'});
  const requests = [];
  let invitedEmail, inviteToken, activations = 0;
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname.startsWith('/invitations/')) {
      const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,Authorization'};
      if (req.method()==='OPTIONS') return route.fulfill({headers,status:204});
      const data = req.postDataJSON();
      assert.deepEqual(Object.keys(data),['token']);
      assert(!url.search);
      if (data.token!==inviteToken) return route.fulfill({headers,status:403,json:{ok:false}});
      if (url.pathname==='/invitations/validate') return route.fulfill({headers,json:{email:invitedEmail,role:'admin'}});
      assert.equal(url.pathname,'/invitations/activate');
      assert.ok(req.headers().authorization?.startsWith('Bearer '));
      activations++;
      return route.fulfill({headers,json:{ok:true}});
    }
    if (url.origin === emulator) {
      if (req.method() === 'POST' && url.pathname.endsWith(':sendOobCode')) {
        const {requestType,continueUrl} = req.postDataJSON();
        requests.push({requestType,continueUrl});
      }
      return route.fulfill({response:await route.fetch(),headers:{"access-control-allow-origin":"*"}});
    }
    if (url.origin === 'http://127.0.0.1:4173') {
      if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:html});
      if (/^\/[\w-]+\.(js|css)$/.test(url.pathname)) return route.fulfill({path:resolve(source,basename(url.pathname))});
    }
    if (/^\/firebasejs\/[\d.]+\/firebase-\w+-compat.js$/.test(url.pathname)) {
      const file = basename(url.pathname), cached = resolve('tmp/auth39',file);
      return route.fulfill({path:existsSync(cached) ? cached : resolve('node_modules/firebase',file)});
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const codes = async email => (await (await fetch(emulator+'/emulator/v1/projects/'+project+'/oobCodes')).json()).oobCodes.filter(c=>c.email===email);
  const wait = selector => page.locator(selector).waitFor();
  const held = async () => {
    await wait('#verify-panel');
    await wait('#verify-check:enabled');
    assert.deepEqual(await page.evaluate(()=>[reads,destination,isStaffUser(currentUser),document.documentElement.scrollWidth<=innerWidth]),[0,'',false,true]);
  };
  for (const role of ['staff','admin','writer','podcast']) {
    const email = role+'-'+randomUUID()+'@example.test', password = randomUUID();
    const login = async () => {
      await page.fill('#login-email',email);
      await page.fill('#login-password',password);
      await page.click('#login-email-submit');
    };
    await page.goto('http://127.0.0.1:4173/'+(role==='podcast'?'?podcastPrep=local-test':''));
    await page.waitForFunction(()=>auth && !auth.currentUser && document.querySelector('#login-mode-toggle').offsetWidth);
    await page.click('#login-mode-toggle');
    await login();
    await held();
    assert.equal(await page.textContent('#verify-address'),email);
    assert.deepEqual(requests.at(-1),{requestType:'VERIFY_EMAIL',continueUrl:'https://intelligence.wocult.com'});
    assert.equal((await codes(email)).length,1);
    if (role==='staff') {
      await page.reload();
      await held();
      await page.click('#verify-signout');
      await login();
      await held();
      assert.equal(requests.length,1);
      await page.click('#verify-check');
      await page.getByText("We haven't detected verification yet.",{exact:false}).waitFor();
      await held();
      await page.click('#verify-resend');
      await page.getByText('Verification email sent again.').waitFor();
      assert.equal(requests.length,2);
    }
    const code = (await codes(email)).at(-1);
    assert.equal(code.requestType,'VERIFY_EMAIL');
    await page.evaluate(value=>auth.applyActionCode(value),code.oobCode);
    await page.click('#verify-check');
    await page.waitForFunction(()=>!!destination);
    assert.deepEqual(await page.evaluate(async()=>[destination,reads,(await auth.currentUser.getIdTokenResult()).claims.email_verified]),[role,1,true]);
    await page.evaluate(()=>logout());
    await page.waitForFunction(()=>!auth.currentUser);
    await wait('#login-fields');
    if (role==='staff') {
      await page.fill('#login-email',email);
      await page.click('.login-forgot-link');
      await page.getByText('Password reset email sent. Check your inbox.').waitFor();
      assert((await codes(email)).some(c=>c.requestType==='PASSWORD_RESET'));
    }
    console.log('PASS password verification and routing',role);
  }
  await page.goto('http://127.0.0.1:4173/');
  await wait('#login-fields');
  invitedEmail = 'admin-'+randomUUID()+'@example.test';
  inviteToken = randomUUID().replaceAll('-','').repeat(2);
  const inviteUrl = 'http://127.0.0.1:4173/?invite=';
  await page.goto(inviteUrl+'invalid');
  await page.getByText('This invitation has expired',{exact:false}).waitFor();
  assert(!await page.isVisible('#invitation-form'));
  assert(!await page.isVisible('#login-fields'));
  await page.goto(inviteUrl+inviteToken);
  await wait('#invitation-form');
  assert(!page.url().includes('invite='));
  assert.equal(await page.inputValue('#invitation-email'),invitedEmail);
  assert(await page.locator('#invitation-email').evaluate(el=>el.readOnly));
  assert.match(await page.textContent('#invitation-role'),/Admin/);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const invitePassword=randomUUID();
  await page.fill('#invitation-password',invitePassword);
  await page.fill('#invitation-confirm','mismatch');
  await page.click('#invitation-submit');
  await page.getByText('Passwords do not match.').waitFor();
  await page.fill('#invitation-confirm',invitePassword);
  await page.click('#invitation-submit');
  await held();
  await page.click('#verify-check');
  await page.getByText("We haven't detected verification yet.",{exact:false}).waitFor();
  assert.equal(activations,0);
  const verification = (await codes(invitedEmail)).at(-1);
  assert.equal(verification.requestType,'VERIFY_EMAIL');
  await page.evaluate(value=>auth.applyActionCode(value),verification.oobCode);
  await page.click('#verify-check');
  await page.waitForFunction(()=>destination==='admin');
  assert.equal(activations,1);
  assert(await page.evaluate(async()=> (await auth.currentUser.getIdTokenResult()).claims.email_verified));
  await page.evaluate(()=>logout());
  await page.waitForFunction(()=>!auth.currentUser);
  await page.goto(inviteUrl+inviteToken);
  await wait('#invitation-form');
  await page.click('#invitation-existing');
  await page.fill('#invitation-password',invitePassword);
  await page.click('#invitation-submit');
  await wait('#invitation-accept');
  assert.equal(activations,1);
  await page.click('#invitation-switch');
  await wait('#invitation-form');
  await page.goto('http://127.0.0.1:4173/');
  await wait('#login-fields');
  console.log('PASS invitation validation, registration, verification gate, activation and existing account sign-in');
  const count = requests.length;
  await page.evaluate(()=>{
    // Substitute only the external provider interaction with a synthetic Google credential.
    auth.signInWithPopup = provider => {
      if (provider.providerId !== 'google.com') throw Error('Unexpected provider');
      return auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(JSON.stringify({
        sub:'local-google',email:'google@example.test',email_verified:true
      })));
    };
  });
  await page.click('#login-google-btn');
  await page.waitForFunction(()=>destination==='writer');
  assert.equal(requests.length,count);
  console.log('PASS Google credential, password reset, restore, resend and verification gate');
} finally {
  await browser.close();
}
