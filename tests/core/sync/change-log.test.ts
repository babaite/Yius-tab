import {describe,expect,it} from 'vitest';
import {
 ZERO_HASH,
 appendChanges,
  cursorProof,
 createChange,
 hashEntity,
 newULID,
 reconcileChanges
} from '../../../core/sync/change-log.js';
import {references} from '../../../sync/model.js';

const preference={appearance:'image',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0};
const siteId=newULID(10),deviceA=newULID(20),deviceB=newULID(30);
const baseSite={title:'Base',url:'https://example.com/',preference};
const basePayload={kind:'site',site:baseSite};
const baseHash=await hashEntity('upsert',basePayload);
const initial=createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:basePayload,device_id:deviceB,created_at:10});
const log=(changes:any[]):any=>({format:'yius-tab-change-log',schema:2,log_id:newULID(1),created_at:1,documents:{settings:newULID(2),order:newULID(3)},changes});

describe('change-log invariants',()=>{
 it('deduplicates repeated URL references',()=>{
  const refs=references({a:{asset:'https://cdn.example/icon.png'},b:{asset:'https://cdn.example/icon.png'}});
  expect([...refs]).toEqual(['https://cdn.example/icon.png']);
 });

 it('replays an identical log idempotently',async()=>{
  const first=await appendChanges({},[initial]);
  const second=await appendChanges({},[initial]);
  expect(second).toEqual(first);
 });

 it('keeps chain order when timestamps are out of order',async()=>{
  const newerFirst=createChange({entity_id:siteId,operation:'upsert',prev_hash:baseHash,payload:{kind:'site',site:{...baseSite,title:'Newer'}},device_id:deviceB,created_at:50});
  const olderSecond=createChange({entity_id:siteId,operation:'upsert',prev_hash:await hashEntity('upsert',newerFirst.payload),payload:{kind:'site',site:{...baseSite,title:'Older timestamp'}},device_id:deviceB,created_at:40});
  const entities=await appendChanges({[siteId]:{entity_id:siteId,operation:'upsert',payload:basePayload,hash:baseHash}},[newerFirst,olderSecond]);
  expect(entities[siteId].payload.site.title).toBe('Older timestamp');
 });

 it('merges disjoint concurrent changes without a conflict',async()=>{
  const localPayload={kind:'site',site:{...baseSite,preference:{...preference,color:'#ff0000'}}};
  const remotePayload={kind:'site',site:{...baseSite,title:'Remote title'}};
  const local=createChange({entity_id:siteId,operation:'upsert',prev_hash:baseHash,payload:localPayload,device_id:deviceA,created_at:20});
  const remote=createChange({entity_id:siteId,operation:'upsert',prev_hash:baseHash,payload:remotePayload,device_id:deviceB,created_at:10});
  const result=await reconcileChanges({log:log([initial,remote]),baseEntities:{[siteId]:{entity_id:siteId,operation:'upsert',payload:basePayload,hash:baseHash}},localChanges:[local],remoteCursor:1} as any);
  expect(result.conflicts).toHaveLength(0);
  expect(result.outgoing).toHaveLength(1);
  expect(result.outgoing[0].payload.site.title).toBe('Remote title');
  expect(result.outgoing[0].payload.site.preference.color).toBe('#ff0000');
 });

 it('detects a divergent branch as a conflict',async()=>{
  const local=createChange({entity_id:siteId,operation:'upsert',prev_hash:'a'.repeat(64),payload:basePayload,device_id:deviceA,created_at:20});
  const remote=createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:basePayload,device_id:deviceB,created_at:10});
  const result=await reconcileChanges({log:log([remote]),baseEntities:{},localChanges:[local],remoteCursor:0} as any);
  expect(result.conflicts).toHaveLength(1);
  expect(result.outgoing).toHaveLength(0);
 });

 it('treats delete versus concurrent edit as a conflict',async()=>{
  const remote=createChange({entity_id:siteId,operation:'upsert',prev_hash:baseHash,payload:{kind:'site',site:{...baseSite,title:'Remote edit'}},device_id:deviceB,created_at:20});
  const local=createChange({entity_id:siteId,operation:'delete',prev_hash:baseHash,payload:{deleted_at:30},device_id:deviceA,created_at:30});
  const result=await reconcileChanges({log:log([initial,remote]),baseEntities:{[siteId]:{entity_id:siteId,operation:'upsert',payload:basePayload,hash:baseHash}},localChanges:[local],remoteCursor:1} as any);
  expect(result.conflicts).toHaveLength(1);
  expect(result.outgoing).toHaveLength(0);
 });

 it('drops a duplicate delete without creating a conflict',async()=>{
  const deletedAt=10;const base=createChange({entity_id:siteId,operation:'delete',prev_hash:ZERO_HASH,payload:{deleted_at:deletedAt},device_id:deviceB,created_at:10});
  const local=createChange({entity_id:siteId,operation:'delete',prev_hash:ZERO_HASH,payload:{deleted_at:deletedAt+1},device_id:deviceA,created_at:11});
  const result=await reconcileChanges({log:log([base]),baseEntities:{},localChanges:[local],remoteCursor:0} as any);
  expect(result.conflicts).toHaveLength(0);
  expect(result.outgoing).toHaveLength(0);
 });

 it('detects a rewritten remote prefix with the same length',async()=>{
  const first=log([initial]);
  const rewritten=log([{...initial,payload:{kind:'site',site:{...baseSite,title:'Rewritten'}}}]);
  const before=await cursorProof(first,1),after=await cursorProof(rewritten,1);
  expect(after.prefix_hash).not.toBe(before.prefix_hash);
  expect(after.last_change_hash).not.toBe(before.last_change_hash);
 });

 it('rejects unknown and malformed upsert payloads',async()=>{
  expect(()=>createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'unknown'},device_id:deviceA,created_at:1})).toThrow('syncInvalidData');
  expect(()=>createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'site',site:{...baseSite,preference:{...preference,scale:999}}},device_id:deviceA,created_at:1})).toThrow('syncInvalidData');
 });
});

