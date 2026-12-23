import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const email = 'admin@example.test';
const to = 'test+mail@example.test';
const url = 'https://worker.test/admin/test-microsoft-mail';

function setup(t) {
  const env = {
    MS_TENANT_ID: 'tenant', MS_CLIENT_ID: 'client', MS_CLIENT_SECRET: crypto.randomUUID() + '&+',
    MS_SENDER_EMAIL: 'studio@wocult.com', FIREBASE_PROJECT_ID: 'demo-mail',
    FIREBASE_ACCESS_TOKEN: crypto.randomUUID(), WORKER_ADMIN_TOKEN: crypto.randomUUID(),
  };
  const bearer = crypto.randomUUID();
  const token = crypto.randomUUID();
  const state = { role: 'admin', status: 'active', verified: true, calls: [], logs: [], env, token };
  t.mock.method(console, 'warn', (...args) => state.logs.push(args));
  t.mock.method(globalThis, 'fetch', async (target, init) => {
    if (target.includes('accounts:lookup')) {
      if (JSON.parse(init.body).idToken !== bearer) return Response.json({}, {status:400});
      return Response.json({users:[{localId:'local',email,emailVerified:state.verified}]});
    }
    if (target.endsWith('/staff_access/admin%40example.test')) {
      if (state.offline) throw Error('offline');
      return Response.json({fields:{email:{stringValue:email},role:{stringValue:state.role},status:{stringValue:state.status}}});
    }
    state.calls.push({target,init});
    if (state.calls.length === 1) return state.oauth?.() ?? Response.json({access_token:token});
    return state.graph?.() ?? new Response(null,{status:202});
  });
  state.send = (body = {to}, credential = bearer, method = 'POST') => worker.fetch(new Request(url,{
    method, headers:credential ? {Authorization:'Bearer '+credential,'Content-Type':'application/json'} : {},
    body:method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  }),env);
  state.probe = (credential = bearer, method = 'POST') => worker.fetch(new Request('https://worker.test/admin/test-microsoft-token',{
    method, headers:credential ? {Authorization:'Bearer '+credential} : {},
    body:method === 'POST' ? JSON.stringify({to,scope:'ignored'}) : undefined,
  }),env);
  state.checkSafe = async response => {
    const output = JSON.stringify(state.logs) + await response.text();
    for (const value of [token,bearer,env.MS_CLIENT_SECRET,env.FIREBASE_ACCESS_TOKEN,env.WORKER_ADMIN_TOKEN,to]) {
      if (value) assert.ok(!output.includes(value));
    }
  };
  return state;
}

test('verified active Admin sends exactly one fixed HTML message via app-only Graph', async t => {
  const s = setup(t);
  const response = await s.send();
  assert.equal(response.status,202);
  assert.deepEqual(await response.clone().json(),{ok:true,status:'accepted_for_delivery'});
  await s.checkSafe(response);
  assert.equal(s.calls.length,2);
  const [oauth,mail] = s.calls;
  for (const {init} of s.calls) {
    assert.equal(init.method,'POST');
    assert.equal(init.redirect,'manual');
  }
  assert.equal(oauth.target,'https://login.microsoftonline.com/tenant/oauth2/v2.0/token');
  assert.equal(oauth.init.headers['Content-Type'],'application/x-www-form-urlencoded');
  assert.equal(typeof oauth.init.body,'string');
  const form = new URLSearchParams(oauth.init.body);
  assert.ok(form.get('client_secret') === s.env.MS_CLIENT_SECRET);
  form.delete('client_secret');
  assert.deepEqual(Object.fromEntries(form),{client_id:'client',grant_type:'client_credentials',scope:'https://graph.microsoft.com/.default'});
  assert.equal(mail.target,'https://graph.microsoft.com/v1.0/users/studio%40wocult.com/sendMail');
  assert.ok(mail.init.headers.Authorization === 'Bearer '+s.token);
  assert.equal(mail.init.headers['Content-Type'],'application/json');
  assert.deepEqual(JSON.parse(mail.init.body),{message:{
    subject:'Wocult Intelligence email test',
    body:{contentType:'HTML',content:'Microsoft 365 email delivery for Wocult Intelligence is working.'},
    toRecipients:[{emailAddress:{address:to}}],
  }});
});

test('mail rejects missing or invalid Firebase auth, service token, Staff, revoked, unverified and registry outages', async t => {
  const s = setup(t);
  for (const credential of ['',s.env.WORKER_ADMIN_TOKEN,'invalid']) assert.equal((await s.send({to},credential)).status,401);
  for (const change of [{role:'staff'},{status:'revoked'},{verified:false},{offline:true}]) {
    Object.assign(s,{role:'admin',status:'active',verified:true},change);
    assert.equal((await s.send()).status,403);
  }
  assert.equal(s.calls.length,0);
});

test('only POST with a single valid recipient and no overrides reaches Microsoft', async t => {
  const s = setup(t);
  assert.equal((await s.send({},undefined,'GET')).status,405);
  for (const body of ['{','null',{}, {to:[to]}, {to:to+','+email}, {to:to+'\r\nBcc: '+email}, {to:'x@bad'}, {to,from:email}, {to,subject:'override'}]) {
    assert.equal((await s.send(body)).status,400);
  }
  assert.equal(s.calls.length,0);
});

test('missing OAuth configuration or different sender fails before token acquisition', async t => {
  const s = setup(t);
  s.env.MS_SENDER_EMAIL = email;
  assert.equal((await s.send()).status,502);
  s.env.MS_SENDER_EMAIL = 'studio@wocult.com';
  delete s.env.MS_CLIENT_SECRET;
  assert.equal((await s.send()).status,502);
  assert.equal(s.calls.length,0);
});

for (const stage of ['oauth','graph']) {
  test(stage+' errors are sanitized and never retried', async t => {
    const s = setup(t);
    const code = stage === 'oauth' ? 'invalid_client' : 'ErrorAccessDenied';
    for (const failure of [
      () => Response.json({error:stage==='oauth'?code:{code,message:s.token},error_description:s.env.MS_CLIENT_SECRET},{status:403}),
      () => Response.json({error:{code:s.token}},{status:500}),
      () => new Response(s.token,{status:200}),
      () => { throw Error(s.token); },
    ]) {
      s.calls.length = 0;
      s[stage] = failure;
      const response = await s.send();
      assert.equal(response.status,502);
      assert.equal(s.calls.length,stage==='oauth'?1:2);
      await s.checkSafe(response);
    }
    assert.equal(s.logs[0][1].status,403);
    assert.equal(s.logs[0][1].code,code);
  });
}

test('Microsoft values are trimmed before use and form data is encoded once', async t => {
  const s = setup(t);
  const secret = s.env.MS_CLIENT_SECRET + '%2B +';
  s.env.MS_CLIENT_SECRET = ' ' + secret + '\r\n';
  s.env.MS_CLIENT_ID = '\tclient ';
  s.env.MS_TENANT_ID = ' tenant\n';
  s.env.MS_SENDER_EMAIL = ' studio@wocult.com ';
  assert.equal((await s.send()).status,202);
  const [oauth] = s.calls;
  assert.equal(oauth.target,'https://login.microsoftonline.com/tenant/oauth2/v2.0/token');
  const fields = new URLSearchParams(oauth.init.body);
  assert.equal(fields.get('client_id'),'client');
  assert.ok(fields.get('client_secret') === secret);
});

test('network exceptions return only safe diagnostics and do not retry either stage', async t => {
  const s = setup(t);
  for (const [key,stage,count] of [['oauth','token',1],['graph','send',2]]) {
    s.calls.length = 0;
    s[key] = () => { throw Object.assign(new Error(s.env.MS_CLIENT_SECRET),{name:s.token}); };
    const response = await s.send();
    await s.checkSafe(response.clone());
    const diagnostic = {stage,status:0,code:'network_error',message:'No HTTP response was received from Microsoft.'};
    assert.equal(response.status,502);
    assert.deepEqual(await response.json(),{ok:false,...diagnostic});
    assert.deepEqual(s.logs.at(-1)[1],diagnostic);
    assert.equal(s.calls.length,count);
    delete s[key];
  }
});

test('OAuth and Graph redirects fail closed without additional requests', async t => {
  const s = setup(t);
  for (const key of ['oauth','graph']) {
    s.calls.length = 0;
    s[key] = () => Response.redirect('https://example.test/',307);
    const response = await s.send();
    assert.equal(response.status,502);
    assert.equal((await response.json()).status,307);
    assert.equal(s.calls.length,key==='oauth'?1:2);
    delete s[key];
  }
});

test('a token is read once and an empty Graph 202 is never read or resent', async t => {
  const s = setup(t);
  let tokenReads = 0, graphReads = 0;
  s.oauth = () => ({status:200,async json(){tokenReads++; return {access_token:s.token};}});
  s.graph = () => new Proxy(new Response(null,{status:202}),{
    get(target, key) {
      if (key === 'then') return undefined; // Promise resolution checks for thenables.
      if (key !== 'status') { graphReads++; throw Error('Graph success must be body independent'); }
      return target.status;
    },
  });
  const response = await s.send();
  assert.equal(response.status,202);
  assert.deepEqual(await response.json(),{ok:true,status:'accepted_for_delivery'});
  assert.equal(tokenReads,1);
  assert.equal(graphReads,0);
  assert.equal(s.calls.length,2);
  assert.equal(s.logs.length,0);
});

test('Graph 403 retains only safe codes, messages and Microsoft correlation IDs', async t => {
  const s = setup(t);
  const requestId = crypto.randomUUID(), clientId = crypto.randomUUID();
  s.graph = () => Response.json({error:{
    code:'ErrorAccessDenied',message:s.token,
    innerError:{'client-request-id':clientId,'request-id':s.env.MS_CLIENT_SECRET,detail:s.token},
  }},{status:403,headers:{'request-id':requestId}});
  const r = await s.send();
  await s.checkSafe(r.clone());
  assert.equal(r.status,502);
  const diagnostic = {stage:'send',status:403,code:'ErrorAccessDenied',message:'Microsoft denied access.',
    'request-id':requestId,'client-request-id':clientId};
  assert.deepEqual(await r.json(),{ok:false,...diagnostic});
  assert.deepEqual(s.logs[0][1],diagnostic);
  assert.equal(s.calls.length,2);
});

test('unknown errors and malformed or reflected IDs cannot leak through diagnostics', async t => {
  const s = setup(t);
  s.graph = () => Response.json({error:{code:s.token,message:s.token}},
    {status:400,headers:{'request-id':s.token,'client-request-id':s.env.MS_CLIENT_SECRET}});
  const r = await s.send();
  await s.checkSafe(r.clone());
  assert.deepEqual(await r.json(),{ok:false,stage:'send',status:400,code:'unexpected_response',
    message:'Microsoft did not confirm acceptance of the message.'});
  assert.equal(s.calls.length,2);
});

test('OAuth rejection stops before send and excludes the raw description', async t => {
  const s = setup(t);
  const id = crypto.randomUUID();
  s.oauth = () => Response.json({error:'invalid_client',error_description:s.env.MS_CLIENT_SECRET},
    {status:401,headers:{'request-id':id}});
  const r = await s.send();
  await s.checkSafe(r.clone());
  assert.deepEqual(await r.json(),{ok:false,stage:'token',status:401,code:'invalid_client',
    message:'Microsoft rejected the application credentials.','request-id':id});
  assert.equal(s.calls.length,1);
});

test('unexpected token setup exceptions retain the stage and suppress raw error values', async t => {
  const s = setup(t);
  s.env.MS_CLIENT_ID = {trim(){throw Error(s.token);}};
  const r = await s.send();
  await s.checkSafe(r.clone());
  assert.deepEqual(await r.json(),{ok:false,stage:'token',status:0,code:'internal_error',
    message:'The Worker could not complete the Microsoft request.'});
  assert.equal(s.calls.length,0);
});

test('token diagnostic allows only verified active Admin POST requests', async t => {
  const s = setup(t);
  assert.equal((await s.probe(undefined,'GET')).status,405);
  for (const auth of ['',s.env.WORKER_ADMIN_TOKEN,'invalid']) assert.equal((await s.probe(auth)).status,401);
  for (const change of [{role:'staff'},{status:'revoked'},{verified:false},{offline:true}]) {
    Object.assign(s,{role:'admin',status:'active',verified:true},change);
    assert.equal((await s.probe()).status,403);
  }
  assert.equal(s.calls.length,0);
});

test('token diagnostic submits exactly one encoded form and drops the successful token', async t => {
  const s = setup(t);
  const tenant = crypto.randomUUID(), client = crypto.randomUUID();
  s.env.MS_TENANT_ID = ' '+tenant;
  s.env.MS_CLIENT_ID = client;
  s.env.MS_CLIENT_SECRET += ' %=\n';
  const r = await s.probe();
  assert.equal(r.status,200);
  assert.equal(r.headers.get('cache-control'),'no-store');
  await s.checkSafe(r.clone());
  assert.deepEqual(await r.json(),{status:200,checks:{
    tenantIdLength:37,clientIdLength:36,clientSecretLength:s.env.MS_CLIENT_SECRET.length,
    tenantIdTrimChanged:true,clientIdTrimChanged:false,clientSecretTrimChanged:true,
    tenantIdIsGuid:true,clientIdIsGuid:true,tokenHostname:'login.microsoftonline.com',
    scope:'https://graph.microsoft.com/.default',grantType:'client_credentials',
  }});
  assert.equal(s.calls.length,1);
  const [{target,init}] = s.calls;
  assert.ok(target === 'https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token');
  assert.equal(init.method,'POST');
  assert.deepEqual(init.headers,{'Content-Type':'application/x-www-form-urlencoded'});
  const form = new URLSearchParams(init.body);
  assert.deepEqual([...form.keys()].sort(),['client_id','client_secret','grant_type','scope']);
  assert.ok(form.get('client_id')===client && form.get('client_secret')===s.env.MS_CLIENT_SECRET.trim());
  assert.equal(form.get('scope'),'https://graph.microsoft.com/.default');
  assert.equal(form.get('grant_type'),'client_credentials');
  assert.ok(init.body===form.toString());
  assert.equal(s.logs.length,0);
});

test('token diagnostic only returns safe Microsoft fields and structural checks', async t => {
  const s = setup(t);
  const trace_id = crypto.randomUUID(), correlation_id = crypto.randomUUID(), timestamp='2026-12-23 12:34:56Z';
  s.oauth = () => Response.json({
    error:'invalid_request',error_codes:[900144,s.token,-1,1.5],
    error_description:"AADSTS900144: The request body must contain the following parameter: 'client_id'. "+s.env.MS_CLIENT_SECRET,
    trace_id,correlation_id,timestamp,access_token:s.token,extra:s.env.FIREBASE_ACCESS_TOKEN,
  },{status:400});
  const r = await s.probe();
  assert.equal(r.status,502);
  await s.checkSafe(r.clone());
  const {checks,...details} = await r.json();
  assert.equal(checks.clientIdIsGuid,false);
  assert.deepEqual(details,{status:400,error:'invalid_request',error_codes:[900144],aadsts:'AADSTS900144',
    error_description:'Missing required request body parameter. Parameter: client_id.',trace_id,correlation_id,timestamp});
  assert.equal(s.calls.length,1);
  assert.equal(s.logs.length,0);
});

test('token diagnostics never expose reflected values or retry malformed, missing and failed token responses', async t => {
  const s = setup(t);
  for (const [oauth,status] of [
    [()=>Response.json({error:s.token,trace_id:s.env.WORKER_ADMIN_TOKEN,correlation_id:s.env.FIREBASE_ACCESS_TOKEN,
      timestamp:s.token,error_description:s.env.MS_CLIENT_SECRET,access_token:s.token},{status:400}),400],
    [()=>new Response(s.token,{status:503}),503],
    [()=>Response.json({}),200],
    [()=>{throw Error(s.token);},0],
  ]) {
    s.calls.length=0;
    s.oauth=oauth;
    const r=await s.probe();
    assert.equal(r.status,502);
    await s.checkSafe(r.clone());
    assert.equal((await r.json()).status,status);
    assert.equal(s.calls.length,1);
    assert.equal(s.logs.length,0);
  }
  s.calls.length=0;
  delete s.env.MS_CLIENT_SECRET;
  assert.equal((await (await s.probe()).json()).checks.clientSecretLength,0);
  assert.equal(s.calls.length,0);
});
