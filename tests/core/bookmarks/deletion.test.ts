import {describe,expect,it,vi} from 'vitest';
import {deleteBookmarkBatches} from '../../../core/bookmarks/deletion.js';

describe('bookmark batch deletion',()=>{
 it('removes 45 bookmarks in batches of 20 and yields between batches',async()=>{
  const items=Array.from({length:45},(_,index)=>({id:String(index)}));
  const batchSizes:number[]=[],removed:string[]=[];
  const yieldTask=vi.fn(async()=>{});
  const result=await deleteBookmarkBatches({
   items,
   remove:item=>removed.push(item.id),
   onBatch:batch=>{batchSizes.push(batch.length);},
   yieldTask
  });
  expect(batchSizes).toEqual([20,20,5]);
  expect(removed).toEqual(items.map(item=>item.id));
  expect(yieldTask).toHaveBeenCalledTimes(2);
  expect(result.failures).toEqual([]);
 });

 it('reports rejected writes and continues deleting later batches',async()=>{
  const items=Array.from({length:25},(_,index)=>({id:String(index)}));
  const attempted:string[]=[];
  const result=await deleteBookmarkBatches({
   items,
   remove:item=>{
    attempted.push(item.id);
    if(item.id==='3')throw new Error('write failed');
   },
   yieldTask:async()=>{}
  });
  expect(attempted).toHaveLength(25);
  expect(result.failures).toHaveLength(1);
  expect(result.failures[0]?.item.id).toBe('3');
  expect(result.failures[0]?.reason).toBeInstanceOf(Error);
 });
});
