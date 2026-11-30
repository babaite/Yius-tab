import {describe,expect,it,vi} from 'vitest';
import {originPattern,requestHostAccess,requestIconDiscoveryAccess} from '../../../core/net/host-permissions.js';

describe('host permissions',()=>{
 it('requests only the configured WebDAV origin',async()=>{
  const contains=vi.fn(async()=>false),request=vi.fn(async()=>true);
  await expect(requestHostAccess('https://dav.example.com/folder/sync.json',{api:{permissions:{contains,request}} as any})).resolves.toBe(true);
  expect(contains).toHaveBeenCalledWith({origins:['https://dav.example.com/*']});
  expect(request).toHaveBeenCalledWith({origins:['https://dav.example.com/*']});
 });

 it('never turns a URL with embedded credentials into a permission pattern',()=>{
  expect(originPattern('https://user:pass@example.com/icon')).toBe('https://example.com/*');
  expect(originPattern('ftp://example.com/icon')).toBeNull();
 });

 it('requests broad icon discovery access only on demand',async()=>{
  const request=vi.fn(async()=>true);
  await expect(requestIconDiscoveryAccess({api:{permissions:{contains:async()=>false,request}} as any})).resolves.toBe(true);
  expect(request).toHaveBeenCalledWith({origins:['https://*/*','http://*/*']});
 });
});
