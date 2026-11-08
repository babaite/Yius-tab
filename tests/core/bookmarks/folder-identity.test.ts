import {describe,expect,it} from 'vitest';
import {analyzeFolderTree,isFolderMarker} from '../../../core/bookmarks/folder-identity.js';
import {FOLDER_MARKER_URL} from '../../../core/config/folder.js';

const marker=(id:string,parentId:string,dateAdded=1)=>({id,parentId,title:'Marker',url:FOLDER_MARKER_URL,dateAdded});
const roots=()=>[{id:'0',children:[
 {id:'1',folderType:'toolbar',title:'Bookmarks bar',children:[]},
 {id:'2',folderType:'other',title:'Other bookmarks',children:[]}
]}];

describe('bookmark-tree folder identity',()=>{
 it('handles an empty tree',()=>{
  expect(analyzeFolderTree([]).folder).toBeNull();
 });

 it('handles a single non-folder node',()=>{
  expect(analyzeFolderTree([{id:'single',url:'https://example.com/'}]).folder).toBeNull();
 });

 it('finds a marker in a deeply nested folder',()=>{
  const tree=roots() as any,folder={id:'deep',parentId:'nested',title:'Renamed',children:[marker('m','deep')]};
  tree[0].children[1].children.push({id:'nested',parentId:'2',title:'Nested',children:[folder]});
  expect(analyzeFolderTree(tree).folder?.id).toBe('deep');
 });

 it('terminates on cyclic folder references',()=>{
  const tree=roots() as any,folder:any={id:'cycle',parentId:'2',title:'Cycle',children:[]};
  folder.children.push(folder,marker('cycle-marker','cycle'));
  tree[0].children[1].children.push(folder);
  expect(analyzeFolderTree(tree).folder?.id).toBe('cycle');
 });

 it('selects the shallowest then earliest duplicate marker',()=>{
  const tree=roots() as any;
  tree[0].children[1].children.push(
   {id:'deep-group',children:[{id:'deep',children:[marker('deep-marker','deep',1)]}]},
   {id:'later',children:[marker('later-marker','later',9)]},
   {id:'earlier',children:[marker('earlier-marker','earlier',2)]}
  );
  const result=analyzeFolderTree(tree);
  expect(result.folder?.id).toBe('earlier');
  expect(result.duplicateMarkerCount).toBe(2);
 });

 it('recognizes exact and legacy markers but not normal URLs',()=>{
  expect(isFolderMarker({url:FOLDER_MARKER_URL})).toBe(true);
  expect(isFolderMarker({url:'https://yius-tab.invalid/folder/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})).toBe(true);
  expect(isFolderMarker({url:'chrome-extension://abcdefghijklmnopabcdefghijklmnop/marker'})).toBe(true);
  expect(isFolderMarker({url:'https://example.com/'})).toBe(false);
 });
});

