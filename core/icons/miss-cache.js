export const ICON_CACHE_VERSION=2;
export const ICON_MISS_TTL=7*86400000;
export const ICON_MISS_PREFIX='logo-cache:v2';

function sourceID(source){return typeof source==='string'?source:source?.kind+':'+source?.url;}
export function missCacheKey(pageURL,source,version=ICON_CACHE_VERSION){
 const host=new URL(pageURL).hostname.toLowerCase(),id=sourceID(source);
 if(!id)throw new TypeError('Invalid icon source');
 return ICON_MISS_PREFIX+':'+host+':'+id+':'+version;
}
export function createMissCache({read,write,prune=async()=>{},now=()=>Date.now()}){
 async function isMiss(pageURL,source){
  const value=await read(missCacheKey(pageURL,source)).catch(()=>null);
  return Boolean(value&&value.expiresAt>now());
 }
 async function remember(pageURL,source){
  const at=now();
  await write(missCacheKey(pageURL,source),{state:'miss',version:ICON_CACHE_VERSION,createdAt:at,expiresAt:at+ICON_MISS_TTL});
 }
 async function rememberMany(pageURL,sources){
  for(const source of sources)await remember(pageURL,source);
 }
 return {isMiss,remember,rememberMany,prune};
}
