import {describe,expect,it} from 'vitest';
import {cloudFileURL} from '../../../core/config/settings.js';

describe('WebDAV configuration',()=>{
 it('resolves directory URLs with a trailing slash',()=>{
  expect(cloudFileURL('https://app.koofr.net/dav/Koofr/')).toBe('https://app.koofr.net/dav/Koofr/yius-tab.json');
 });

 it('rejects a URL without a protocol',()=>{
  expect(()=>cloudFileURL('dav.example.com/dav/')).toThrow();
 });

 it('rejects non-HTTP schemes',()=>{
  expect(()=>cloudFileURL('ftp://dav.example.com/dav/')).toThrow();
 });
});

