import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { activeRole, changeAccess, requireWorkerAdmin, requireFirebaseAdminEmailRoute } from '../src/newsBriefAutomation.js';

const env = { FIREBASE_PROJECT_ID:'demo-access', FIREBASE_ACCESS_TOKEN:'owner' };
const identity = { email:'New.Admin@example.test', email_verified:true, uid:'example' };
const request = new Request('https://worker.test/admin/staff-access', {method:'POST',headers:{Authorization:'Bearer example'}});

test('access management rejects missing credentials, unverified accounts, invalid names and emails', async () => {
  assert.equal((await worker.fetch(request.clone(), {})).status,401);
  assert.equal(await changeAccess({...identity,email_verified:false},{email:'staff@example.test'},env),403);
  for (const email of ['bad','stuff/other@example.test','a..b@example.test','a@invalid','a@.example.test']) {
    assert.equal(await changeAccess(identity,{email,action:'invite',role:'admin'},env),400);
  }
  const deps={fetch:async url=>url.includes('new.admin%40') ?
    Response.json({fields:{email:{stringValue:identity.email.toLowerCase()},role:{stringValue:'admin'},status:{stringValue:'active'}}}) :
    new Response(null,{status:404})};
  assert.equal(await changeAccess(identity,{email:'staff@example.test',name:' ',role:'admin',action:'invite'},env,deps),400);
});

test('protected Worker routes recheck registry on every call and fail closed on outages', async () => {
  let role='staff',status='active',verified=true;
  const deps={fetch:async url=>{
    if (url.includes('accounts:lookup')) return Response.json({users:[{email:identity.email,emailVerified:verified,localId:identity.uid}]});
    if (status==='offline') throw Error('offline');
    assert.ok(url.endsWith('/staff_access/new.admin%40example.test'));
    return Response.json({fields:{email:{stringValue:identity.email.toLowerCase()},role:{stringValue:role},status:{stringValue:status}}});
  }};
  assert.equal((await requireWorkerAdmin(request,env,deps)).ok,true);
  assert.equal((await requireFirebaseAdminEmailRoute(request,env,deps)).status,403);
  role='admin';
  assert.equal((await requireFirebaseAdminEmailRoute(request,env,deps)).ok,true);
  verified=false;
  assert.equal((await requireWorkerAdmin(request,env,deps)).ok,false);
  verified=true;
  for (status of ['revoked','offline']) {
    assert.equal((await requireWorkerAdmin(request,env,deps)).ok,false);
    assert.equal((await requireFirebaseAdminEmailRoute(request,env,deps)).status,403);
  }
  assert.equal(await activeRole(identity,{}),null);
});

import { migration, migrationState, nextStep } from '../../scripts/staff-access-migration.mjs';

test('cutover resumes forward only, rejecting partial, divergent and zero-Admin snapshots',()=>{
  const project='demo-access';
  const docs=migration(project).writes.map(({update,updateTransforms})=>{
    for (const {fieldPath} of updateTransforms) update.fields[fieldPath]={timestampValue:'2026-12-22T00:00:00Z'};
    return update;
  });
  assert.equal(migrationState(project,[]),'empty');
  assert.equal(migrationState(project,docs.reverse()),'verified');
  assert.throws(()=>migrationState(project,docs.slice(1)));
  for(const name of ['Anshul Madaan','Poorvi Arya']){
    const changed=structuredClone(docs);
    changed.find(d=>d.fields.name?.stringValue===name).fields.status.stringValue=name.startsWith('Poorvi')?'active':'revoked';
    assert.throws(()=>migrationState(project,changed));
  }
  const plan=['stage','seed','firestore','storage','complete'];
  const states=[['baseline','baseline','empty'],['staged','baseline','empty'],['staged','baseline','verified'],
    ['final','baseline','verified'],['final','final','verified']];
  assert.deepEqual(states.map(args=>nextStep(...args)),plan);
  for(const f of ['baseline','staged','final','unknown']) for(const s of ['baseline','final','unknown'])
    for(const data of ['empty','verified','unknown']) {
      if(!states.some(row=>row.join() === [f,s,data].join())) assert.throws(()=>nextStep(f,s,data));
    }
});

test('legacy draft handoff authenticates its Firestore read and stops before publishing on denial',async t=>{
  let status='active',reads=0,handoffs=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const path=String(url);
    if(path.includes('accounts:lookup')) return Response.json({users:[{email:identity.email,emailVerified:true,localId:identity.uid}]});
    if(path.includes('/staff_access/')) return Response.json({fields:{
      email:{stringValue:identity.email.toLowerCase()},role:{stringValue:'staff'},status:{stringValue:status}
    }});
    if(path.endsWith('/articles/example')){
      reads++;
      assert.equal(options.headers.Authorization,'Bearer '+env.FIREBASE_ACCESS_TOKEN);
      return Response.json({fields:{title:{stringValue:'Draft'}}});
    }
    if(path.startsWith('https://api.webflow.com/')){
      handoffs++;
      assert.equal(JSON.parse(options.body).fieldData.name,'Draft');
      assert.equal(JSON.parse(options.body).isDraft,true);
      return Response.json({ok:true});
    }
    throw Error('Unexpected request');
  });
  const call=()=>worker.fetch(new Request('https://worker.test/webflow-from-firebase',{
    method:'POST',headers:request.headers,body:JSON.stringify({docId:'example'})
  }),env);
  assert.equal((await call()).status,200);
  status='revoked';
  assert.equal((await call()).status,401);
  assert.deepEqual([reads,handoffs],[1,1]);
});
