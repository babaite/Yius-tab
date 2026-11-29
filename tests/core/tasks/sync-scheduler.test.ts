import {describe,expect,it,vi} from 'vitest';
import {createSyncScheduler} from '../../../core/tasks/sync-scheduler.js';

function api(){
 const data:any={settings:{cloud:{enabled:true}},syncState:{dirty:true},syncStatus:{}};
 return {data,storage:{local:{async get(keys:any){const list=Array.isArray(keys)?keys:[keys];return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,data[key]]));},async set(value:any){Object.assign(data,value);}}},alarms:{async clear(){},async create(){},async get(){return true;}}};
}

describe('sync scheduler',()=>{
 it('coalesces requests made while a run is active',async()=>{
  let release:()=>void=()=>{};const first=new Promise<void>(resolve=>{release=resolve;});const calls:any[]=[];
  const engine={dirty:()=>true,run:vi.fn(async(options:any)=>{calls.push(options);if(calls.length===1)await first;})};
  const scheduler=createSyncScheduler({engine:engine as any,api:api() as any});
  const one=scheduler.execute({force:true});await Promise.resolve();
  const two=scheduler.execute({resolution:'local'});release();await Promise.all([one,two]);
  expect(engine.run).toHaveBeenCalledTimes(2);
  expect(calls[1].resolution).toBe('local');
 });
});
