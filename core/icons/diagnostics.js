export const ICON_DIAGNOSTIC_LIMIT=50;

function host(value){
 try{return new URL(value).hostname.toLowerCase();}catch{return 'invalid';}
}
/**
 * @param {{stage:string,state?:string,source:string,error?:any,retryAt?:number|null,attempt?:number,now?:number}} options
 */
export function createIconDiagnostic({stage,state='unknown',source,error=null,retryAt=null,attempt=1,now=Date.now()}){
 return {
  at:now,
  stage:String(stage||'unknown').slice(0,64),
  state:['hit','miss','unknown'].includes(state)?state:'unknown',
  host:host(source),
  attempt:Number.isFinite(attempt)?Math.max(1,Math.floor(attempt)):1,
  status:Number.isInteger(error?.status)?error.status:null,
  error:error?(error.uiKey||error.message||error.name||'unknown').toString().slice(0,160):null,
  retryAt:Number.isFinite(retryAt)?retryAt:null
 };
}
export function appendIconDiagnostic(list,entry,limit=ICON_DIAGNOSTIC_LIMIT){
 return [...(Array.isArray(list)?list:[]),entry].slice(-Math.max(1,limit));
}
