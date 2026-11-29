import {createMessageRouter} from './core/protocol.js';
import './sync/background.js';

let creating;
async function ensureThemeObserver(){
  const url=chrome.runtime.getURL('theme-observer.html');
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]});
  if(contexts.length)return;
  if(!creating)creating=chrome.offscreen.createDocument({url:'theme-observer.html',reasons:['MATCH_MEDIA'],justification:'Observe the system color scheme to keep the extension toolbar icon visible.'}).finally(()=>creating=null);
  await creating;
}
chrome.runtime.onMessage.addListener(createMessageRouter({api:chrome,handlers:{'yiu-theme':async()=>({ok:true})}}));
chrome.runtime.onInstalled.addListener(()=>ensureThemeObserver().catch(()=>{}));
chrome.runtime.onStartup.addListener(()=>ensureThemeObserver().catch(()=>{}));
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL('newtab/index.html')}));
ensureThemeObserver().catch(()=>{});

