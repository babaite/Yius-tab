import {describe,expect,it} from 'vitest';
import {computeGridWindow,gridIndexAtPoint,gridPosition} from '../../../newtab/js/virtual-grid.js';

const base={gridWidth:1200,gridTop:120,paddingLeft:24,paddingRight:24,paddingTop:120,paddingBottom:80,columnGap:24,rowGap:20,viewportHeight:800,viewportTop:0,minHeight:900};

describe('virtual bookmark grid',()=>{
 it('mounts only the viewport and overscan for 500 bookmarks',()=>{
  const result=computeGridWindow({...base,count:500});
  expect(result.columns).toBeGreaterThan(1);
  expect(result.renderedCount).toBeGreaterThan(0);
  expect(result.renderedCount).toBeLessThan(100);
  expect(result.height).toBeGreaterThan(5000);
 });

 it('returns the trailing rows at the bottom of the page',()=>{
  const all=computeGridWindow({...base,count:500,minHeight:0});
  const result=computeGridWindow({...base,count:500,viewportTop:all.height-base.viewportHeight,viewportHeight:800,minHeight:0});
  expect(result.endIndex).toBe(500);
  expect(result.startIndex).toBeLessThan(500);
  expect(result.renderedCount).toBeLessThan(100);
 });

 it('positions absolute cells and maps pointer coordinates back to an index',()=>{
  const result=computeGridWindow({...base,count:500});
  const position=gridPosition(25,result);
  expect(position.x).toBeGreaterThanOrEqual(result.startX);
  expect(gridIndexAtPoint(position.x+72,position.y+52,result)).toBe(25);
 });

 it('uses the measured cell width when mapping a dragged pointer',()=>{
  const result=computeGridWindow({...base,count:30,cellWidth:180});
  const position=gridPosition(17,result);
  expect(result.cellWidth).toBe(180);
  expect(gridIndexAtPoint(position.x+90,position.y+52,result)).toBe(17);
 });

 it('handles an empty grid',()=>{
  const result=computeGridWindow({...base,count:0});
  expect(result.startIndex).toBe(0);
  expect(result.endIndex).toBe(0);
  expect(result.renderedCount).toBe(0);
 });

 it('centers a small grid and moves the top upward as rows are added',()=>{
  const oneRow=computeGridWindow({...base,count:2});
  const threeRows=computeGridWindow({...base,count:18});
  const overflowing=computeGridWindow({...base,count:42});
  expect(oneRow.rows).toBe(1);
  expect(oneRow.paddingTop).toBe(348);
  expect(threeRows.rows).toBe(3);
  expect(threeRows.paddingTop).toBe(224);
  expect(oneRow.paddingTop).toBeGreaterThan(threeRows.paddingTop);
  expect(threeRows.paddingTop).toBeGreaterThan(overflowing.paddingTop);
  expect(overflowing.paddingTop).toBe(120);
 });

 it('can preserve an explicitly top-aligned layout',()=>{
  const result=computeGridWindow({...base,count:2,adaptiveTop:false});
  expect(result.paddingTop).toBe(base.paddingTop);
 });
});
