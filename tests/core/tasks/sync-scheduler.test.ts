import {describe,expect,it,vi} from 'vitest';
import {createSyncScheduler,SYNC_DEBOUNCE_MS,SYNC_RECHECK_DELAY_MS} from '../../../core/tasks/sync-scheduler.js';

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

 it('debounces repeated icon-change events into one scheduled run',async()=>{
  vi.useFakeTimers();
  try{
   const run=vi.fn(async()=>{}),scheduler=createSyncScheduler({engine:{dirty:()=>true,run} as any,api:api() as any});
   await scheduler.queue();await scheduler.queue();await scheduler.queue();
   await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS-1);
   expect(run).not.toHaveBeenCalled();
   await vi.advanceTimersByTimeAsync(1);
   expect(run).toHaveBeenCalledOnce();
  }finally{vi.useRealTimers();}
 });

 it('waits for the last queued change before starting one follow-up run',async()=>{
  vi.useFakeTimers();
  try{
   let release:()=>void=()=>{};const first=new Promise<void>(resolve=>{release=resolve;}),run=vi.fn(async()=>{if(run.mock.calls.length===1)await first;}),scheduler=createSyncScheduler({engine:{dirty:()=>true,run} as any,api:api() as any});
   const active=scheduler.execute({force:true});
   await Promise.resolve();
   await scheduler.queue();await scheduler.queue();
   release();
   await vi.advanceTimersByTimeAsync(SYNC_DEBOUNCE_MS+1);
   await active;
   expect(run).toHaveBeenCalledTimes(2);
  }finally{vi.useRealTimers();}
 });

 it('rechecks a pending post-write state after 250ms instead of 30 seconds',async()=>{
  vi.useFakeTimers();
  try{
   const mock=api(),run=vi.fn(async()=>{});
   mock.data.syncState.dirty=true;
   mock.data.syncStatus={state:'pending',errorKey:null,retryAt:Date.now()+SYNC_RECHECK_DELAY_MS};
   const scheduler=createSyncScheduler({engine:{dirty:()=>true,run} as any,api:mock as any});
   await scheduler.execute();
   expect(run).toHaveBeenCalledOnce();
   await vi.advanceTimersByTimeAsync(SYNC_RECHECK_DELAY_MS-1);
   expect(run).toHaveBeenCalledOnce();
   await vi.advanceTimersByTimeAsync(1);
   expect(run).toHaveBeenCalledTimes(2);
  }finally{vi.useRealTimers();}
 });
});
