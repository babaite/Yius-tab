import {describe,expect,it} from 'vitest';
import {checkConfig,MAX_PASSWORD_LENGTH,MAX_USERNAME_LENGTH} from '../../../core/net/cloud-config.js';

describe('cloud credential bounds',()=>{
 it('rejects non-HTTP WebDAV schemes',()=>{
  expect(()=>checkConfig({url:'ftp://dav.example.com/dav/',username:'',password:'',remember:false})).toThrow(/invalidCloudURL/);
 });

 it('accepts missing credential fields',()=>{
  expect(()=>checkConfig({url:'https://dav.example.com/file.json'})).not.toThrow();
 });

 it('rejects an oversized username',()=>{
  expect(()=>checkConfig({url:'https://dav.example.com/file.json',username:'u'.repeat(MAX_USERNAME_LENGTH+1),password:'',remember:true})).toThrow(/syncInvalidData/);
 });

 it('rejects an oversized password',()=>{
  expect(()=>checkConfig({url:'https://dav.example.com/file.json',username:'',password:'p'.repeat(MAX_PASSWORD_LENGTH+1),remember:true})).toThrow(/syncInvalidData/);
 });
});
