import {iconError as uiError} from '../errors.js';

export const MAX_BYTES=3*1024*1024;
export const ICON_TIMEOUT_MS=2500;
export const ICON_STATE=Object.freeze({HIT:'hit',MISS:'miss',UNKNOWN:'unknown'});

export function webURL(value,base){
 if(typeof value!=='string'||!value.trim())return null;
 try{const url=new URL(value,base);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}
}

export function iconResultError(result){
 const error=uiError(result.state===ICON_STATE.MISS?'emptyResponse':result.status?'httpError':'fetchFailed',result.status?{code:result.status}:{});
 error.iconState=result.state;
 error.status=result.status;
 return error;
}

/**
 * @param {string} url
 * @param {{signal?:AbortSignal,timeout?:number,fetcher?:Function,accept?:string,referrer?:string,headers?:Record<string,string>}} [options]
 */
export async function request(url,{signal,timeout=ICON_TIMEOUT_MS,fetcher=(...args)=>fetch(...args),accept='*/*',referrer,headers={}}={}){
 const controller=new AbortController();
 const abort=()=>controller.abort(signal?.reason);
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(new DOMException('Icon request timed out','TimeoutError')),timeout);
 try{
  let response;
  try{response=await fetcher(url,{credentials:'omit',referrerPolicy:'no-referrer',...(referrer?{referrer}:{}),headers:{Accept:accept,...headers},signal:controller.signal});}
  catch(error){return {state:ICON_STATE.UNKNOWN,url,error};}
  if(response.status===404)return {state:ICON_STATE.MISS,status:404,url:response.url||url};
  if(response.status===429||response.status>=500||!response.ok)return {state:ICON_STATE.UNKNOWN,status:response.status,url:response.url||url};
  if(Number(response.headers.get('content-length'))>MAX_BYTES)return {state:ICON_STATE.UNKNOWN,status:response.status,url:response.url||url,error:uiError('fileTooLarge')};
  if(!response.body)return {state:ICON_STATE.MISS,status:response.status,url:response.url||url};
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>MAX_BYTES){await reader.cancel();return {state:ICON_STATE.UNKNOWN,status:response.status,url:response.url||url,error:uiError('fileTooLarge')};}
    chunks.push(value);
   }
  }catch(error){
   try{await reader.cancel();}catch{}
   return {state:ICON_STATE.UNKNOWN,status:response.status,url:response.url||url,error};
  }
  if(total===0)return {state:ICON_STATE.MISS,status:response.status,url:response.url||url};
  const contentType=response.headers.get('content-type')||'';
  return {state:ICON_STATE.HIT,status:response.status,url:response.url||url,contentType,blob:new Blob(chunks,{type:contentType})};
 }finally{
  clearTimeout(timer);
  signal?.removeEventListener('abort',abort);
 }
}
