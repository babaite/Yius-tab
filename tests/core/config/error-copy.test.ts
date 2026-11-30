import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';

const localeRoot=resolve(process.cwd(),'_locales');
const locales=['en','ja','ko','zh_CN','zh_TW'];
const errorKeys=[
 'openFailed','orderFailed','missingFolder','bookmarksFailed','deleteFailed','folderMarkerDuplicate',
 'syncEmptyGuard','syncNoRecovery','noWebsiteIcon','noAppStoreIcon','noThirdPartyIcon',
 'fetchFailed','saveFailed','extensionOnly','fileTooLarge','emptyResponse','imageTooLarge',
 'imageTimeout','imageUnreadable','httpError','operationFailed','invalidBackup','backupTooLarge',
 'invalidTemplate','invalidCloudURL','syncConflict','syncOffline','syncAuth','syncUnsupported',
 'syncFolder','syncInvalidData','syncTooLarge','syncRemember','syncHTTP','syncAsset','syncBusy',
 'syncRace','syncLocalChanged','syncFailed','syncIncompleteApply','syncFormat',
 'syncNetworkFailure','syncRemoteMissing','syncIncompleteListing','syncRemoteReset','syncDeleteGuard'
];

describe('plain-language error copy',()=>{
 it('provides readable wording for every user-facing error in every locale',()=>{
  for(const locale of locales){
   const messages=JSON.parse(readFileSync(`${localeRoot}/${locale}/messages.json`,'utf8'));
   for(const key of errorKeys)expect(messages[key]?.message?.trim(),`${locale}:${key}`).toBeTruthy();
  }
 });

 it('keeps protocol and storage terminology out of visible Chinese errors',()=>{
  const messages=JSON.parse(readFileSync(`${localeRoot}/zh_CN/messages.json`,'utf8'));
  const visible=errorKeys.map(key=>messages[key].message).join('\n');
  for(const term of ['ETag','PROPFIND','基线','游标','日志 ID','载体','[test-diagnostic'] )expect(visible).not.toContain(term);
  expect(messages.syncRemoteReset.message).toContain('为了不覆盖数据');
 });
});
