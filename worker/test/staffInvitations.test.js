import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

function fixture(t) {
  const admin = 'owner@example.test', email = 'new@example.test';
  const env = {
    FIREBASE_PROJECT_ID:'demo-access', FIREBASE_ACCESS_TOKEN:crypto.randomUUID(),
    MS_TENANT_ID:'tenant', MS_CLIENT_ID:'client', MS_CLIENT_SECRET:crypto.randomUUID(),
    MS_SENDER_EMAIL:'studio@wocult.com',
  };
  const root = 'projects/demo-access/databases/(default)/documents/staff_access/';
  const identity = {email:admin,emailVerified:true,localId:'owner'};
  const actor = {name:root+admin,updateTime:'2026-01-01T00:00:00Z',fields:{
    email:{stringValue:admin},name:{stringValue:'Owner'},status:{stringValue:'active'},role:{stringValue:'admin'},
  }};
  const state = {identity,actor,email,commits:[],messages:[],logs:[]};
  for (const method of ['warn','error','log','info']) t.mock.method(console,method,(...args)=>state.logs.push(args));
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if (url.includes('accounts:lookup')) return Response.json({users:[identity]});
    if (url.endsWith('/staff_access/'+encodeURIComponent(admin))) return Response.json(actor);
    if (url.endsWith('/staff_access/'+encodeURIComponent(email))) {
      return state.doc ? Response.json(state.doc) : new Response(null,{status:404});
    }
    if (url.endsWith(':commit')) {
      const {writes} = JSON.parse(init.body);
      state.commits.push(writes);
      const row = writes.find(w=>w.update?.name===root+email);
      if (row) state.doc = {...row.update,updateTime:'2026-01-02T00:00:00Z'};
      return Response.json({writeResults:writes.map(()=>({updateTime:state.doc.updateTime}))});
    }
    if (url.endsWith(':runQuery')) {
      const hash = JSON.parse(init.body).structuredQuery.where.fieldFilter.value.stringValue;
      return Response.json(hash===state.doc?.fields.inviteTokenHash?.stringValue ? [{document:state.doc}] : []);
    }
    if (url.startsWith('https://login.microsoftonline.com/')) return Response.json({access_token:crypto.randomUUID()});
    if (url==='https://graph.microsoft.com/v1.0/users/studio%40wocult.com/sendMail') {
      state.messages.push(JSON.parse(init.body).message);
      return new Response(null,{status:202});
    }
    throw Error('Unexpected request');
  });
  state.post=(path,data,authenticated=true)=>worker.fetch(new Request('https://worker.test/'+path,{
    method:'POST',body:JSON.stringify(data),headers:authenticated?{Authorization:'Bearer '+crypto.randomUUID()}:{},
  }),env);
  state.invite=role=>state.post('admin/staff-access',{action:'invite',email,name:'New user',role});
  return state;
}

for (const role of ['admin','staff']) test('Admin invitation through Graph, validation and verified activation as '+role, async t=>{
  const s=fixture(t);
  const result=await s.invite(role);
  assert.equal(result.status,200);
  assert.equal(s.messages.length,1);
  const [mail]=s.messages;
  assert.equal(mail.subject,"You're invited to Wocult Intelligence");
  assert.equal(mail.body.contentType,'HTML');
  assert.equal(mail.toRecipients[0].emailAddress.address,s.email);
  const token=mail.body.content.match(/href="https:\/\/intelligence\.wocult\.com\/\?invite=([a-f0-9]{64})"/)?.[1];
  assert.ok(token && !mail.body.content.includes(s.email));
  assert.equal(s.doc.fields.status.stringValue,'invited');
  assert.ok(!JSON.stringify(s.commits).includes(token));
  assert.ok(!JSON.stringify(await result.json()).includes(token));
  const view=await s.post('invitations/validate',{token},false);
  assert.deepEqual(await view.json(),{email:s.email,role});
  const activate=(auth=true)=>s.post('invitations/activate',{token,role:'admin',email:s.email},auth);
  assert.equal((await activate(false)).status,401);
  assert.equal((await activate()).status,403);
  Object.assign(s.identity,{email:s.email,localId:'new',emailVerified:false});
  assert.equal((await activate()).status,403);
  s.identity.emailVerified=true;
  assert.equal((await activate()).status,200);
  assert.equal(s.doc.fields.status.stringValue,'active');
  assert.equal(s.doc.fields.role.stringValue,role);
  assert.equal(s.doc.fields.inviteTokenHash,undefined);
  assert.equal((await activate()).status,403);
  assert.equal((await s.post('invitations/validate',{token},false)).status,403);
  assert.equal(s.messages.length,1);
  assert.ok(!JSON.stringify([...s.logs,...s.commits]).includes(token));
});

test('invitation route rejects unverified, Staff, revoked and legacy direct grants',async t=>{
  const s=fixture(t);
  s.identity.emailVerified=false;
  assert.equal((await s.invite('admin')).status,403);
  s.identity.emailVerified=true;
  s.actor.fields.role.stringValue='staff';
  assert.equal((await s.invite('admin')).status,403);
  s.actor.fields.role.stringValue='admin';
  s.actor.fields.status.stringValue='revoked';
  assert.equal((await s.invite('staff')).status,403);
  s.actor.fields.status.stringValue='active';
  assert.equal((await s.post('admin/staff-access',{action:'grant',role:'staff',email:s.email,name:'New'})).status,409);
  assert.equal(s.commits.length,0);
  assert.equal(s.messages.length,0);
});
