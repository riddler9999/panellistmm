import test from 'node:test';
import assert from 'node:assert/strict';
import { changePassword } from './password.ts';
const token='old.jwt.token', fresh='new.jwt.token';
const user={id:'account-1',email:'admin@example.com',app_metadata:{panellist_dashboard_role:'admin'}};
function setup({current=user,signed=user,signStatus=200,updateStatus=200}={}) {
  const calls=[];
  const session=async(path,init)=>{
    calls.push({path,init});
    if(path==='user'&&init.method!=='PUT')return Response.json(current,{status:current?200:401});
    if(path==='token?grant_type=password')return Response.json({user:signed,access_token:fresh},{status:signStatus});
    if(path==='user')return Response.json({}, {status:updateStatus});
    return new Response(null,{status:204});
  };
  const run=(old='old-password',next='new-password-123')=>changePassword(session,u=>u?.app_metadata?.panellist_dashboard_role==='admin',t=>typeof t==='string'&&t.split('.').length===3,token,old,next);
  return {calls,run};
}
test('changes only the authenticated account using a fresh password-verified token',async()=>{const {calls,run}=setup();assert.equal(await run(),200);const update=calls.find(c=>c.init.method==='PUT');assert.equal(update.init.headers.Authorization,'Bearer '+fresh);assert.deepEqual(JSON.parse(update.init.body),{password:'new-password-123',current_password:'old-password'});assert.equal(JSON.parse(calls[1].init.body).email,user.email);});
test('rejects wrong current password without update',async()=>{const {calls,run}=setup({signStatus:400});assert.equal(await run(),401);assert.equal(calls.some(c=>c.init.method==='PUT'),false);});
test('rejects a different authenticated user',async()=>{const {calls,run}=setup({signed:{...user,id:'other'}});assert.equal(await run(),403);assert.equal(calls.some(c=>c.init.method==='PUT'),false);});
test('rejects expired or unauthorized session',async()=>{for(const current of [null,{...user,app_metadata:{}}]){const {calls,run}=setup({current});assert.ok([401,403].includes(await run()));assert.equal(calls.length,1);}});
test('rejects same or short password before contacting auth',async()=>{const {calls,run}=setup();assert.equal(await run('old-password','old-password'),422);assert.equal(await run('old-password','short'),422);assert.equal(calls.length,0);});
test('handles provider password policy rejection',async()=>{const {run}=setup({updateStatus:422});assert.equal(await run(),422);});
