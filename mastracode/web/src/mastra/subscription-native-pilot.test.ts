import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, symlinkSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSubscriptionPilotWorker, createSubscriptionDispatcher, pilotArguments, subscriptionEnvironment, PILOT_SKILL, loadSubscriptionPilotConfiguration } from './subscription-native-pilot.js';

const WC = '00000000-0000-4000-8000-000000000001';
const MS = '00000000-0000-4000-8000-000000000002';
const HTAI = 'e184905a-bda5-4adb-8a4a-af64602dcda3';
const OTHER = '00000000-0000-4000-8000-000000000003';
const ORG = 'fixture-organization';
const REQUEST = '3bc34837-c545-4d49-a83a-864d86036e88';
const SECOND = '7f67cc72-1c8d-4481-b06a-d3246678b05a';
const RUN = '852bfe2c-0f31-48d0-ab2d-06471d6945ac';
const ITEM = '48839458-2671-4806-a146-72cf32566f04';
const NOW = 1796866080;
const HEAD = 'a'.repeat(40);
const approver = 'explicit-owner-approval';
function configuration(root: string) {
  return {root,projects:{
    [WC]:{orgId:ORG,repository:'example/fixture-one',repositoryId:'101',root:join(root,'fixture-one')},
    [MS]:{orgId:ORG,repository:'example/fixture-two',repositoryId:'102',root:join(root,'fixture-two')},
  }};
}
const goodResult = {name:'fixture-one',scriptCount:15,usage:{input_tokens:40,output_tokens:10},eventSha256:'a'.repeat(64)};
type Input = Parameters<ReturnType<typeof createSubscriptionPilotWorker>>[0];
function fixture(projectId=WC, requestId=REQUEST): Input {
  const modelspend=projectId===MS;
  return {record:{id:RUN,factoryProjectId:projectId,orgId:ORG,workItemId:ITEM,
    status:'leased',leaseOwner:'native-worker',leaseExpiresAt:new Date((NOW+60)*1000),
    approvedAt:new Date((NOW-5)*1000),approvedBy:approver,
    actor:{type:'system',id:'factory-external-orchestrator'}},
    item:{id:ITEM,orgId:ORG,factoryProjectId:projectId,externalSource:{
      type:'issue',integrationId:'github',externalId:'github:'+(modelspend?'102':'101')+':issue:78',
      url:'https://github.com/example/'+(modelspend?'fixture-two':'fixture-one')+'/issues/78'}},
    decision:{role:'triage',skillName:PILOT_SKILL,idempotencyKey:'external-orchestrator:'+requestId}};
}
function grant(projectId=WC,requestId=REQUEST) {
  return {projectId,orgId:ORG,workItemId:ITEM,requestId,issueNumber:78,mainHead:HEAD,approvedBy:approver,issuedAt:NOW-30,expiresAt:NOW+60};
}
function setup(t: TestContext) {
  const root=mkdtempSync(join(tmpdir(),'subscription-pilot-'));
  chmodSync(root,0o700);
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return {root,put:(value:ReturnType<typeof grant>,mode=0o600)=>writeFileSync(join(root,'grant-'+value.requestId+'.json'),JSON.stringify(value),{mode})};
}
test('both project identities are protected even with pilot disabled; HTAI is preserved and unrelated project not intercepted',async()=>{
  let htaiCalls=0;
  const d=createSubscriptionDispatcher({htaiEnabled:true,pilotEnabled:false,configuration:configuration('/fixture'),htaiWorker:async()=>{htaiCalls++;return true;}});
  for(const id of [WC,MS]){
    assert.equal(d.denyModelPendingStart(id),true);
    await assert.rejects(()=>d.externalSkillExecutor(fixture(id)),/SUBSCRIPTION_PILOT_DISABLED/);
  }
  assert.equal(d.denyModelPendingStart(HTAI),true);
  assert.equal(await d.externalSkillExecutor(fixture(HTAI)),true);
  assert.equal(htaiCalls,1);
  assert.equal(d.denyModelPendingStart(OTHER),false);
  assert.equal(await d.externalSkillExecutor(fixture(OTHER)),false);
  const off=createSubscriptionDispatcher({htaiEnabled:false,pilotEnabled:false});
  assert.equal(off.denyModelPendingStart(HTAI),false);
  assert.equal(await off.externalSkillExecutor(fixture(HTAI)),false);
});
test('an external pilot callback returning false cannot invoke the standard model',async()=>{
  const d=createSubscriptionDispatcher({htaiEnabled:true,pilotEnabled:true,configuration:configuration('/fixture'),pilotWorker:async()=>false});
  await assert.rejects(()=>d.externalSkillExecutor(fixture()),/SUBSCRIPTION_PILOT_FALLBACK_FORBIDDEN/);
});
test('both canonical projects produce separately bound, one-shot native receipts',async t=>{
  for(const id of [WC,MS]){
    await t.test(id,async st=>{
      const {root,put}=setup(st);put(grant(id));
      let calls=0;
      const worker=createSubscriptionPilotWorker({enabled:true,configuration:configuration(root),now:()=>NOW,run:async(project,g)=>{
        calls++;
        assert.equal(project.repositoryId,id===WC?'101':'102');
        assert.equal(g.mainHead,HEAD);
        return goodResult;
      }});
      assert.equal(await worker(fixture(id)),true);
      const receipt=JSON.parse(readFileSync(join(root,'run-'+RUN,'receipt.json'),'utf8'));
      assert.equal(receipt.status,'read_only_pilot_passed');
      assert.equal(receipt.projectId,id);
      assert.equal(receipt.orgId,ORG);assert.equal(receipt.workItemId,ITEM);
      assert.equal(receipt.requestId,REQUEST);assert.equal(receipt.nativeRunId,RUN);
      assert.equal(receipt.apiKeyFallback,false);assert.equal(receipt.issueCompletionVerified,false);
      assert.ok(existsSync(join(root,'attempt-'+REQUEST+'.json')));
      assert.equal(existsSync(join(root,'active.lock')),false);
      await assert.rejects(()=>worker(fixture(id)),/EEXIST/);
      assert.equal(calls,1);
    });
  }
});
test('scope, lease, actor, native approval, grant binding and issue identity all fail before model execution',async t=>{
  const cases: Array<[string,(i:Input,g:ReturnType<typeof grant>)=>void,RegExp]>=[
    ['foreign org',i=>{i.record.orgId='foreign';},/PILOT_NATIVE_SCOPE_MISMATCH/],
    ['other project card',i=>{i.item.factoryProjectId=MS;},/PILOT_NATIVE_SCOPE_MISMATCH/],
    ['other work item',i=>{i.record.workItemId=SECOND;},/PILOT_NATIVE_SCOPE_MISMATCH/],
    ['not leased',i=>{i.record.status='pending';},/PILOT_NATIVE_LEASE_REQUIRED/],
    ['expired lease',i=>{i.record.leaseExpiresAt=new Date(NOW*1000);},/PILOT_NATIVE_LEASE_REQUIRED/],
    ['normal skill',i=>{i.decision.skillName='factory-plan';},/PILOT_EXPLICIT_SKILL_REQUIRED/],
    ['work role',i=>{i.decision.role='work';},/PILOT_EXPLICIT_SKILL_REQUIRED/],
    ['foreign actor',i=>{i.record.actor={type:'system',id:'another-worker'};},/PILOT_EXPLICIT_SKILL_REQUIRED/],
    ['arguments injection',i=>{i.decision.arguments='implement the issue';},/PILOT_EXPLICIT_SKILL_REQUIRED/],
    ['resume',i=>{i.decision.resume=true;},/PILOT_EXPLICIT_SKILL_REQUIRED/],
    ['bad request id',i=>{i.decision.idempotencyKey='ordinary-rule';},/PILOT_REQUEST_ID_INVALID/],
    ['unapproved',i=>{i.record.approvedAt=null;},/PILOT_GRANT_EXPIRED_OR_UNAPPROVED/],
    ['wrong approver',i=>{i.record.approvedBy='different';},/PILOT_GRANT_BINDING_MISMATCH/],
    ['expired grant',(_i,g)=>{g.expiresAt=NOW-1;},/PILOT_GRANT_EXPIRED_OR_UNAPPROVED/],
    ['unbounded grant',(_i,g)=>{g.expiresAt=NOW+1000;},/PILOT_GRANT_EXPIRED_OR_UNAPPROVED/],
    ['foreign issue id',i=>{i.item.externalSource!.externalId='github:102:issue:78';},/PILOT_ISSUE_SOURCE_MISMATCH/],
    ['foreign issue url',i=>{i.item.externalSource!.url='https://github.com/example/fixture-two/issues/78';},/PILOT_ISSUE_SOURCE_MISMATCH/],
    ['wrong grant project',(_i,g)=>{g.projectId=MS;},/PILOT_GRANT_BINDING_MISMATCH/],
  ];
  for(const [name,change,expected] of cases) await t.test(name,async st=>{
    const {root,put}=setup(st);const i=fixture(),g=grant();change(i,g);put(g);
    let calls=0;
    const worker=createSubscriptionPilotWorker({enabled:true,configuration:configuration(root),now:()=>NOW,run:async()=>{calls++;return goodResult;}});
    await assert.rejects(()=>worker(i),expected);
    assert.equal(calls,0);assert.equal(existsSync(join(root,'attempt-'+REQUEST+'.json')),false);
  });
});
test('owner-private grant required: missing, public and symlink sources refused',async t=>{
  for(const mode of ['missing','public','symlink'] as const) await t.test(mode,async st=>{
    const {root,put}=setup(st);
    if(mode==='public')put(grant(),0o644);
    if(mode==='symlink'){
      const target=join(root,'target');writeFileSync(target,JSON.stringify(grant()),{mode:0o600});
      symlinkSync(target,join(root,'grant-'+REQUEST+'.json'));
    }
    let calls=0;
    const worker=createSubscriptionPilotWorker({enabled:true,configuration:configuration(root),now:()=>NOW,run:async()=>{calls++;return goodResult;}});
    await assert.rejects(()=>worker(fixture()));
    assert.equal(calls,0);
  });
});
test('failure consumes the request once, with a durable non-retryable failure record',async t=>{
  const {root,put}=setup(t);put(grant());
  let calls=0;
  const worker=createSubscriptionPilotWorker({enabled:true,configuration:configuration(root),now:()=>NOW,run:async()=>{calls++;throw new Error('simulated quota');}});
  await assert.rejects(()=>worker(fixture()),/PILOT_FAILED_NO_FALLBACK_OR_RETRY/);
  const failed=JSON.parse(readFileSync(join(root,'run-'+RUN,'failure.json'),'utf8'));
  assert.equal(failed.retryable,false);assert.equal(failed.issueCompletionVerified,false);
  assert.equal(existsSync(join(root,'run-'+RUN,'receipt.json')),false);
  await assert.rejects(()=>worker(fixture()),/EEXIST/);
  assert.equal(calls,1);
});
test('cross-project concurrent pilots and crashed lock are refused without consuming second grant',async t=>{
  const {root,put}=setup(t);put(grant());put(grant(MS,SECOND));
  let release!:()=>void;
  const held=new Promise<void>(resolve=>{release=resolve;});
  let calls=0;
  const worker=createSubscriptionPilotWorker({enabled:true,configuration:configuration(root),now:()=>NOW,run:async()=>{calls++;await held;return goodResult;}});
  const first=worker(fixture());
  const i=fixture(MS,SECOND);i.record.id=SECOND;
  await assert.rejects(()=>worker(i),/EEXIST/);
  assert.equal(existsSync(join(root,'attempt-'+SECOND+'.json')),false);
  release();assert.equal(await first,true);
  assert.equal(calls,1);
  writeFileSync(join(root,'active.lock'),'crashed',{mode:0o600});
  await assert.rejects(()=>worker(i),/EEXIST/);
  assert.equal(existsSync(join(root,'attempt-'+SECOND+'.json')),false);
});
test('Codex invocation pins subscription authentication and strips provider and integration environment',()=>{
  const env=subscriptionEnvironment({PATH:'/usr/bin',HOME:'/home/test',OPENAI_API_KEY:'fake',
    ANTHROPIC_API_KEY:'fake',CODEX_HOME:'/unexpected',GH_TOKEN:'fake',DATABASE_URL:'fake'});
  assert.deepEqual(env,{PATH:'/usr/bin',HOME:'/home/test'});
  const args=pilotArguments('/workspace','/receipt','prompt');
  for(const value of ['--ignore-user-config','--ignore-rules','--ephemeral','read-only',
    'approval_policy="never"','forced_login_method="chatgpt"','model_provider="openai"','gpt-5.6-terra'])
    assert.ok(args.includes(value),value);
  assert.equal(args.includes('danger-full-access'),false);
});

test('private deployment config is required for enabling pilots and validates duplicate/foreign bindings',t=>{
  const {root}=setup(t), path=join(root,'config.json');
  assert.equal(loadSubscriptionPilotConfiguration(undefined,false),undefined);
  assert.throws(()=>loadSubscriptionPilotConfiguration(undefined,true),/PILOT_CONFIG_REQUIRED/);
  const good=configuration(root);
  mkdirSync(good.projects[WC].root);mkdirSync(good.projects[MS].root);
  writeFileSync(path,JSON.stringify(good),{mode:0o600});
  assert.deepEqual({...loadSubscriptionPilotConfiguration(path,true)?.projects},good.projects);
  for(const bad of [
    {...good,projects:{...good.projects,[HTAI]:good.projects[WC]}},
    {...good,projects:{...good.projects,[MS]:{...good.projects[MS],repositoryId:'101'}}},
    {...good,projects:{...good.projects,[MS]:{...good.projects[MS],root:good.projects[WC].root}}},
  ]){
    writeFileSync(path,JSON.stringify(bad));
    assert.throws(()=>loadSubscriptionPilotConfiguration(path,true),/PILOT_PROJECT_CONFIG_INVALID/);
  }
  writeFileSync(path,JSON.stringify(good));chmodSync(path,0o644);
  assert.throws(()=>loadSubscriptionPilotConfiguration(path,true),/PILOT_PRIVATE_FILE_REQUIRED/);
});
