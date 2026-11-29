import {describe,expect,it} from 'vitest';
import {createSyncEngine} from '../../../sync/engine.js';
import {configKey} from '../../../core/net/cloud-config.js';
import {hashBlob} from '../../../sync/model.js';
import {newULID} from '../../../core/sync/change-log.js';

describe('sync engine fast path',()=>{
 it('uses one version request when a forced clean sync has an unchanged ETag',async()=>{
  const data:any={
   settings:{cloud:{enabled:true,url:'https://dav.example/sync.json',username:'',password:'',remember:false}},
   syncDeviceId:newULID(20),
   syncStatus:{state:'error',errorKey:'syncHTTP',paused:true},
   syncState:{}
  };
  const config=data.settings.cloud;
  data.syncState={
   endpoint:config.url,
   configKey:await hashBlob(new Blob([configKey(config)])),
   deviceId:data.syncDeviceId,
   last_remote_etag:'"same"',
   logId:newULID(1),
   remoteCursor:70,
   entities:{},
   pendingChanges:[],
   dirty:false,
   dirtySince:1
  };
  const api={storage:{local:{async get(keys:any){const list=Array.isArray(keys)?keys:[keys];return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,structuredClone(data[key])]));},async set(value:any){Object.assign(data,structuredClone(value));}}}};
  const methods:string[]=[];
  const fetcher=async(_url:string,{method}:{method:string})=>{
   methods.push(method);
   if(method==='HEAD')return new Response(null,{status:200,headers:{ETag:'"same"'}});
   throw new Error('Unexpected request: '+method);
  };
  const engine=createSyncEngine({api:api as any,fetcher:fetcher as any,now:()=>100});
  await engine.run({force:true});
  expect(methods).toEqual(['HEAD']);
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,errorKey:null});
  expect(data.syncState.lastError).toBeUndefined();
  expect(data.syncState.dirtySince).toBeUndefined();
 });
});
