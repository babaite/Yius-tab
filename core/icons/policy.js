export const ICON_ALGORITHM=4;
export function iconPreferencePinned(preference){
 if(!preference)return false;
 return (preference.appearance??'image')!=='image'||(preference.source??'auto')!=='auto'||Boolean(preference.color)||Number(preference.scale??100)!==100||Boolean(preference.offsetX)||Boolean(preference.offsetY);
}
export function siteRefreshDue(record,force=false,now=Date.now()){
 if(force||!record||record.algorithm!==ICON_ALGORITHM)return true;
 const items=Array.isArray(record.items)?record.items:[],age=now-(record.time||0);
 if(!items.length)return true;
 if(age>7*86400000)return true;
 return items.every(item=>!item.vector&&!item.glyph&&Math.min(item.width||0,item.height||0)<72)&&age>24*60*60000;
}
export function thirdPartyRefreshDue(record,endpoint,force=false,now=Date.now()){
 if(force)return true;
 return !record?.thirdParty?.blob||record.thirdParty.url!==endpoint||now-(record.thirdPartyTime||0)>7*86400000;
}
export function retryDelay(failures){return Math.min(30*60000,60000*2**Math.min(Math.max(0,failures-1),5));}
