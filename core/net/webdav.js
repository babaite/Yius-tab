import {failure} from '../errors.js';
import {hashBlob} from '../../sync/model.js';
import {assetRoot,assetURL,configKey} from './cloud-config.js';
export const LIMIT=4*1024*1024;
export const strong=tag=>typeof tag==='string'&&tag.length<=512&&!tag.startsWith('W/')&&/^(?:"[^"\r\n]+"|[!#-~]+)$/.test(tag);
export const REQUEST_TIMEOUT_MS=10000;
export const MAX_RETRIES=3;
const transientStatus=status=>status===408||status===425||status===429||status>=500;
function decodeXML(value){
 return String(value).replace(/&#x([a-f\d]+);/gi,(_,hex)=>String.fromCodePoint(parseInt(hex,16))).replace(/&#(\d+);/g,(_,decimal)=>String.fromCodePoint(Number(decimal))).replaceAll('&quot;','"').replaceAll('&apos;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
}
function canonicalPath(value,base){
 try{const path=new URL(decodeXML(value).trim(),base).pathname;return decodeURIComponent(path).replace(/\/+/g,'/').replace(/\/$/,'')||'/';}catch{return null;}
}
export function parseMultistatusTag(xml,url){
 const responses=[...String(xml).matchAll(/<(?:[\w.-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?response>/gi)];
 const expected=canonicalPath(url,url);
 let found=false,missing=false,tag=null;
 for(const response of responses){
  const body=response[1]||'';
  const href=body.match(/<(?:[\w.-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?href>/i);
  if(!href||canonicalPath(href[1],url)!==expected)continue;
  found=true;
  const etag=body.match(/<(?:[\w.-]+:)?getetag\b[^>]*>([^<]*)<\/(?:[\w.-]+:)?getetag>/i);
  if(etag){
   const value=decodeXML(etag[1]).trim();
   if(strong(value))tag=value;
  }
  const withoutProperties=body.replace(/<(?:[\w.-]+:)?propstat\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?propstat>/gi,'');
  if(/<(?:[\w.-]+:)?status\b[^>]*>\s*HTTP\/\d(?:\.\d)?\s+404\b/i.test(withoutProperties))missing=true;
 }
 return {found,missing:found&&missing&&!tag,tag};
}
export function createWebDAV({api,fetcher,isOnline,onRequest=()=>{},onResponse=()=>{},sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),random=Math.random,requestTimeout=REQUEST_TIMEOUT_MS,maxRetries=MAX_RETRIES}){
 let consecutiveFailures=0;
 function retryDelay(retry){const base=1000*Math.pow(2,retry);return Math.round(base*(1+Math.min(.999,Math.max(0,random()))));}
 async function request(config,method,url=config.url,{body,headers={},limit=LIMIT,allowDisabled=false}={}){
  {const latest=(await api.storage.local.get('settings')).settings?.cloud;if(!latest||configKey(latest)!==configKey(config)||(!latest.enabled&&!allowDisabled))throw failure('syncLocalChanged');}
  const auth={...headers};if(body instanceof Blob)auth['Content-Type']=body.type||'application/octet-stream';else if(body!==undefined&&!auth['Content-Type'])auth['Content-Type']='application/json';
  if(!auth['Cache-Control'])auth['Cache-Control']='no-cache';
  if(config.username||config.password){let raw='';for(const b of new TextEncoder().encode((config.username||'')+':'+(config.password||'')))raw+=String.fromCharCode(b);auth.Authorization='Basic '+btoa(raw);}
  let lastError;
  for(let attempt=0;attempt<=maxRetries;attempt++){
   onRequest();const requestStarted=performance.now();
   let response=null,error=null;
   try{
    response=await fetcher(url,{method,body,headers:auth,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(requestTimeout)});
    onResponse({method,kind:url===config.url?'configuration':/[a-f0-9]{64}$/.test(url)?'image':'maintenance',status:response.status,durationMs:Math.round(performance.now()-requestStarted),attempt});
   }catch(caught){error=caught;}
   if(response){
    if([401,403].includes(response.status))throw failure('syncAuth',response.status);
    if(Number(response.headers.get('content-length'))>limit)throw failure('syncTooLarge');
    if(!transientStatus(response.status)){consecutiveFailures=0;return response;}
    lastError=failure('syncHTTP',response.status);
    try{if(response.body)await response.body.cancel();}catch{}
   }else{
    if(error?.message==='syncAuth'||error?.message==='syncTooLarge'||error?.message==='syncLocalChanged')throw error;
    lastError=error?.message?error:failure(!isOnline()?'syncOffline':'syncNetworkFailure');
   }
   consecutiveFailures++;
   if(consecutiveFailures>=3)throw failure(lastError?.message==='syncOffline'?'syncOffline':'syncNetworkFailure','3-consecutive');
   if(attempt<maxRetries)await sleep(retryDelay(attempt));
  }
  throw lastError||failure('syncNetworkFailure');
 }
 async function bytes(response,limit=LIMIT){if(!response.body)return new Uint8Array();const reader=response.body.getReader(),parts=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw failure('syncTooLarge');}parts.push(value);}const out=new Uint8Array(total);let offset=0;for(const p of parts){out.set(p,offset);offset+=p.byteLength;}return out;}
 async function versionTag(config,response,url){
  let tag=response.headers.get('etag');if(strong(tag))return tag;

  const properties=await request(config,'PROPFIND',url,{body:'<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>',headers:{Depth:'0','Content-Type':'application/xml'}});
  if(properties.ok){const xml=new TextDecoder().decode(await bytes(properties));const match=xml.match(/<(?:[\w-]+:)?getetag\b[^>]*>([^<]*)<\//i);if(match)tag=match[1].trim().replaceAll('&quot;','"').replaceAll('&amp;','&');}
  return tag;
 }
 async function fallbackTag(config,url,options={}){
  let response=await request(config,'HEAD',url,options);
  if(response.status===404)return null;
  let tag=response.headers.get('etag');
  if(response.ok&&strong(tag))return tag;
  if(![200,204,405,501].includes(response.status))throw failure('syncHTTP',response.status);
  return rangeTag(config,url,options);
 }
 async function rangeTag(config,url,options={}){
  const {headers={},...requestOptions}=options;
  const response=await request(config,'GET',url,{...requestOptions,headers:{...headers,Range:'bytes=0-0'}});
  if(response.status===404)return null;
  if(!response.ok)throw failure('syncHTTP',response.status);
  const tag=response.headers.get('etag');
  try{if(response.body)await response.body.cancel();}catch{}
  if(strong(tag))return tag;
  throw failure('syncUnsupported','read-etag');
 }
 async function readTag(config,url=config.url,options={}){
  const properties=await request(config,'PROPFIND',url,{body:'<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>',headers:{Depth:'0','Content-Type':'application/xml'},...options});
  if(properties.status===404)return null;
  const headerTag=properties.headers.get('etag');
  if(strong(headerTag))return headerTag;
  if(properties.status===207){
   const xml=new TextDecoder().decode(await bytes(properties,1024*1024));
   const parsed=parseMultistatusTag(xml,url);
   if(parsed.tag)return parsed.tag;
   if(parsed.missing)return null;
  }else if(![200,405,501].includes(properties.status))throw failure('syncHTTP',properties.status);
  return fallbackTag(config,url,options);
 }
 async function listDirectory(config,url){
  const properties=await request(config,'PROPFIND',url,{body:'<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>',headers:{Depth:'1','Content-Type':'application/xml'}});
  if([404,405,501].includes(properties.status))return [];
  if(properties.status!==207)throw failure('syncHTTP',properties.status);
  const xml=new TextDecoder().decode(await bytes(properties,1024*1024));
  const self=canonicalPath(url,url),seen=new Set(),out=[];
  for(const match of String(xml).matchAll(/<(?:[\w.-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?response>/gi)){
   const href=match[1]?.match(/<(?:[\w.-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?href>/i);
   if(!href)continue;
   const raw=decodeXML(href[1]).trim(),path=canonicalPath(raw,url);
   if(!path||path===self)continue;
   let absolute;try{absolute=new URL(raw,url);}catch{continue;}
   absolute.hash='';
   if(seen.has(absolute.href))continue;
   seen.add(absolute.href);out.push(absolute.href);
  }
  return out;
 }
 async function headTag(config,url=config.url,options={}){
  if(new URL(url).hostname==='dav.jianguoyun.com')return rangeTag(config,url,options);
  const response=await request(config,'HEAD',url,options);
  if(response.status===404)return null;
  const tag=response.headers.get('etag');
  if(response.ok&&strong(tag))return tag;
  if(![200,204,405,501].includes(response.status))throw failure('syncHTTP',response.status);
  return readTag(config,url,options);
 }
 async function probe(config,meta,key){
  const keyHash=await hashBlob(new Blob([key]));if(meta.probed===keyHash)return;
  const knownProvider=new URL(config.url).hostname==='dav.jianguoyun.com'&&new URL(config.url).pathname.startsWith('/dav/YiusTab/');
  if(knownProvider){const parent=await request(config,'MKCOL',new URL('/dav/YiusTab/',config.url).href);if(![201,204,405].includes(parent.status))throw failure('syncFolder',parent.status);}
  const directory=await request(config,'MKCOL',assetRoot(config).href);if(![201,204,301,405,501].includes(directory.status))throw failure('syncFolder',directory.status);
  if(knownProvider){meta.probed=keyHash;return;}
  const url=assetURL(config,'.probe-'+crypto.randomUUID()),body=JSON.stringify({probe:1});let tag;
  try{
   const created=await request(config,'PUT',url,{body,headers:{'If-None-Match':'*'}});if(![200,201,204].includes(created.status))throw failure('syncHTTP',created.status);
   const got=await request(config,'GET',url);tag=await versionTag(config,got,url);if(!got.ok||!strong(tag))throw failure('syncUnsupported','probe-etag');
   const collision=await request(config,'PUT',url,{body,headers:{'If-Match':'"yius-deliberately-wrong-etag"'}});if(collision.status!==412)throw failure('syncUnsupported','probe-if-match-HTTP-'+collision.status);
   const unchanged=await request(config,'GET',url,{headers:{'If-None-Match':tag}});if(unchanged.status!==304){if(!unchanged.ok||(await versionTag(config,unchanged,url))!==tag||new TextDecoder().decode(await bytes(unchanged))!==body)throw failure('syncUnsupported','probe-readback-HTTP-'+unchanged.status);}
   meta.probed=keyHash;
  }finally{try{await request(config,'DELETE',url);}catch{}}
 }
 return {request,bytes,versionTag,probe,listDirectory,readTag,headTag,fallbackTag,rangeTag,consecutiveFailures:()=>consecutiveFailures};
}
