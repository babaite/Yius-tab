export const BOOKMARK_DELETE_BATCH_SIZE=20;

/**
 * @template T
 * @param {{
 *  items:T[],
 *  remove:(item:T)=>unknown|Promise<unknown>,
 *  batchSize?:number,
 *  onBatch?:(batch:T[])=>void|Promise<void>,
 *  yieldTask?:()=>void|Promise<void>
 * }} options
 * @returns {Promise<{failures:{item:T,reason:unknown}[]}>}
 */
export async function deleteBookmarkBatches({
 items,
 remove,
 batchSize=BOOKMARK_DELETE_BATCH_SIZE,
 onBatch=async()=>{},
 yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0))
}){
 const size=Math.max(1,Math.floor(Number(batchSize)||BOOKMARK_DELETE_BATCH_SIZE));
 const failures=[];
 for(let start=0;start<items.length;start+=size){
  const batch=items.slice(start,start+size);
  await onBatch(batch);
  const results=await Promise.allSettled(batch.map(item=>Promise.resolve().then(()=>remove(item))));
  results.forEach((result,index)=>{if(result.status==='rejected')failures.push({item:batch[index],reason:result.reason});});
  if(start+size<items.length)await yieldTask();
 }
 return {failures};
}
