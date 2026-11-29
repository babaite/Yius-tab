import {describe,expect,it} from 'vitest';
import {ICON_ALGORITHM,iconPreferencePinned,retryDelay,siteRefreshDue,thirdPartyRefreshDue} from '../../../core/icons/policy.js';

const now=2_000_000_000_000;
const icon={width:128,height:128,vector:false};

describe('icon refresh policy',()=>{
 it('pins only explicit or legacy non-default icon settings',()=>{
  expect(iconPreferencePinned(undefined)).toBe(false);
  expect(iconPreferencePinned({appearance:'image',source:'auto',scale:100,color:null})).toBe(false);
  expect(iconPreferencePinned({appearance:'image',source:'auto',scale:100,color:null,customized:true})).toBe(true);
  expect(iconPreferencePinned({appearance:'image',source:'auto',scale:100,color:null,customized:false})).toBe(false);
  expect(iconPreferencePinned({appearance:'image',source:'https://example.com/icon.png',scale:100})).toBe(true);
  expect(iconPreferencePinned({appearance:'letter',source:'auto',scale:100})).toBe(true);
  expect(iconPreferencePinned({appearance:'image',source:'auto',scale:125})).toBe(true);
 });

 it('keeps usable cached icons when only secondary sources were unknown',()=>{
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now-60_000,items:[icon],unknownSources:[{kind:'html',url:'https://example.com'}]},false,now)).toBe(false);
 });

 it('retries when no usable artwork was cached',()=>{
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now,items:[],unknownSources:[{kind:'icon',url:'https://example.com/favicon.ico'}]},false,now)).toBe(true);
 });

 it('refresh work is limited to migrations and the weekly fallback',()=>{
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM-1,time:now,items:[icon]},false,now)).toBe(true);
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now-7*86400000-1,items:[icon]},false,now)).toBe(true);
 });

 it('does not repeatedly replace low-resolution icons within the same day',()=>{
  const low={width:32,height:32,vector:false};
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now-60_000,items:[low]},false,now)).toBe(false);
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now-24*60*60000-1,items:[low]},false,now)).toBe(true);
 });

 it('uses source-level retry windows before attempting unknown sources again',()=>{
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now,items:[],siteRetryAfter:now+1000},false,now)).toBe(false);
  expect(siteRefreshDue({algorithm:ICON_ALGORITHM,time:now,items:[],siteRetryAfter:now+1000},true,now)).toBe(true);
  expect(thirdPartyRefreshDue({thirdParty:{blob:new Blob(['x']),url:'https://icons.example/x'},thirdPartyRetryAfter:now+1000},'https://icons.example/x',false,now)).toBe(false);
  expect(retryDelay(1)).toBe(15000);
  expect(retryDelay(4)).toBe(30*60000);
 });
});
