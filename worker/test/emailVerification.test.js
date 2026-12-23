import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../index.html',import.meta.url),'utf8');
function fixture() {
  const elements = {};
  const user = {uid:'local',email:'local@example.test',emailVerified:false,providerData:[{providerId:'password'}]};
  const context = {
    auth:{currentUser:user}, showAccessScreen(){},
    document:{getElementById:id=>elements[id] ??= {focus(){}}},
    handleAuthStateChanged(){ throw Error('Unexpected routing'); }
  };
  vm.runInNewContext(html.slice(html.indexOf('var verificationSession ='),html.indexOf('function submitEmailAuth()')),context);
  context.requireEmailVerification(user);
  return {context,user,elements,message:elements['verify-message']};
}

test('verification gate applies to unverified password accounts only',()=>{
  const {context,user} = fixture();
  assert(context.needsPasswordVerification(user));
  assert(!context.needsPasswordVerification({...user,emailVerified:true}));
  assert(!context.needsPasswordVerification({...user,providerData:[{providerId:'google.com'}]}));
});

test('failed initial send permits retry and rapid resends are coalesced',async()=>{
  const {context,user,elements,message} = fixture();
  user.sendEmailVerification = async()=>{ throw {code:'auth/network-request-failed'}; };
  await context.sendAccountVerification(user,false);
  assert.match(message.textContent,/internet connection/);
  assert(elements['login-fields'].hidden);
  let calls = 0;
  user.sendEmailVerification = async()=>{ calls++; throw {code:'auth/too-many-requests'}; };
  const pending = context.sendAccountVerification(user,true);
  assert(elements['verify-resend'].disabled);
  await context.sendAccountVerification(user,true);
  await pending;
  assert.equal(calls,1);
  assert.match(message.textContent,/Please wait/);
  assert(!elements['verify-resend'].disabled);
});

test('token refresh must succeed before resuming normal routing',async()=>{
  const {context,user,message} = fixture();
  const steps = [];
  user.reload = async()=>{ steps.push('reload'); user.emailVerified=true; };
  user.getIdToken = async force=>{ steps.push(force); throw {code:'auth/unexpected'}; };
  context.handleAuthStateChanged = value=>steps.push(value.uid);
  await context.confirmEmailVerification();
  assert.deepEqual(steps,['reload',true]);
  assert.match(message.textContent,/try again/);
  user.getIdToken = async force=>steps.push(force);
  await context.confirmEmailVerification();
  assert.deepEqual(steps,['reload',true,'reload',true,'local']);
});

test('late verification results cannot route a different signed-in account',async()=>{
  const {context,user} = fixture();
  let routed = false;
  context.handleAuthStateChanged = ()=>{ routed=true; };
  user.reload = async()=>{ context.auth.currentUser = {uid:'other',emailVerified:true,getIdToken:async()=>{}}; };
  await context.confirmEmailVerification();
  assert.equal(routed,false);
});
