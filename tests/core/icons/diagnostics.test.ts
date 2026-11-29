import {describe,expect,it} from 'vitest';
import {appendIconDiagnostic,createIconDiagnostic} from '../../../core/icons/diagnostics.js';

describe('icon diagnostics',()=>{
 it('keeps useful failure metadata without paths or credentials',()=>{
  const error:any=new Error('fetch failed');error.status=503;
  const entry=createIconDiagnostic({stage:'third-party',source:'https://user:secret@icons.example/path/icon.png',error,retryAt:200,attempt:2,now:100});
  expect(entry).toMatchObject({stage:'third-party',host:'icons.example',status:503,attempt:2,retryAt:200});
  expect(JSON.stringify(entry)).not.toContain('secret');
  expect(JSON.stringify(entry)).not.toContain('/path/');
 });

 it('bounds the local diagnostic ring',()=>{
  const list=[1,2,3].map(at=>createIconDiagnostic({stage:'s',source:'https://example.com/',now:at}));
  expect(appendIconDiagnostic(list,createIconDiagnostic({stage:'new',source:'https://example.com/',now:4}),3).map(item=>item.at)).toEqual([2,3,4]);
 });
});
