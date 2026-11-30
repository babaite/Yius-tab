export const ICON_DISCOVERY_ORIGINS=['https://*/*','http://*/*'];

export function originPattern(value){
 try{
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol))return null;
  return `${url.origin}/*`;
 }catch{return null;}
}

export async function requestHostAccess(value,{api=globalThis.chrome}={}){
 const origin=originPattern(value);
 if(!origin)return false;
 const permissions=api?.permissions;
 if(!permissions?.request)return true;
 try{
  if(await permissions.contains({origins:[origin]}))return true;
  return await permissions.request({origins:[origin]});
 }catch{return false;}
}

export async function requestIconDiscoveryAccess({api=globalThis.chrome}={}){
 const permissions=api?.permissions;
 if(!permissions?.request)return true;
 try{
  if(await permissions.contains({origins:ICON_DISCOVERY_ORIGINS}))return true;
  return await permissions.request({origins:ICON_DISCOVERY_ORIGINS});
 }catch{return false;}
}
