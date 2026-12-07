export const GRID_CELL_WIDTH=144;
export const GRID_CELL_HEIGHT=104;
export const GRID_OVERSCAN=280;

const finite=value=>Number.isFinite(value)?value:0;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

export function computeGridWindow({
 count=0,
 gridWidth=0,
 gridTop=0,
 paddingLeft=0,
 paddingRight=0,
 paddingTop=0,
 paddingBottom=0,
 columnGap=24,
 rowGap=20,
 cellWidth=GRID_CELL_WIDTH,
 cellHeight=GRID_CELL_HEIGHT,
 viewportTop=0,
 viewportHeight=0,
 overscan=GRID_OVERSCAN,
  minHeight=0,
  adaptiveTop=true
}={}){
 const safeCount=Math.max(0,Math.floor(finite(count)));
 const available=Math.max(0,finite(gridWidth)-finite(paddingLeft)-finite(paddingRight));
 const capacity=Math.max(1,Math.floor((available+finite(columnGap))/(finite(cellWidth)+finite(columnGap))));
 const columns=Math.max(1,Math.min(safeCount||1,capacity));
 const rows=Math.ceil(safeCount/columns);
 const stepX=finite(cellWidth)+finite(columnGap);
 const stepY=finite(cellHeight)+finite(rowGap);
 const contentWidth=columns*finite(cellWidth)+Math.max(0,columns-1)*finite(columnGap);
 const startX=finite(paddingLeft)+(available-contentWidth)/2;
 const rowsHeight=rows*finite(cellHeight)+Math.max(0,rows-1)*finite(rowGap);
 const effectivePaddingTop=adaptiveTop&&rows?Math.max(finite(paddingTop),(finite(viewportHeight)-rowsHeight)/2):finite(paddingTop);
 const top=Math.max(0,finite(viewportTop)-finite(gridTop));
 const bottom=top+Math.max(0,finite(viewportHeight));
 const firstRow=rows?clamp(Math.floor((top-effectivePaddingTop-finite(overscan))/stepY),0,rows-1):0;
 const lastRow=rows?clamp(Math.floor((bottom-effectivePaddingTop+finite(overscan))/stepY),firstRow,rows-1):-1;
 const startIndex=rows?firstRow*columns:0;
 const endIndex=rows?Math.min(safeCount,(lastRow+1)*columns):0;
 const contentHeight=effectivePaddingTop+rowsHeight+finite(paddingBottom);
 return {count:safeCount,columns,rows,startX,stepX,stepY,cellWidth:finite(cellWidth),cellHeight:finite(cellHeight),paddingTop:effectivePaddingTop,contentWidth,startIndex,endIndex,firstRow,lastRow,height:Math.max(finite(minHeight),contentHeight),renderedCount:Math.max(0,endIndex-startIndex)};
}

export function gridPosition(index,metrics){
 const safe=clamp(Math.floor(finite(index)),0,Math.max(0,metrics.count-1));
 return {x:metrics.startX+(safe%metrics.columns)*metrics.stepX,y:metrics.paddingTop+Math.floor(safe/metrics.columns)*metrics.stepY};
}

export function gridIndexAtPoint(x,y,metrics){
 if(!metrics.count)return -1;
 const cellWidth=Number.isFinite(metrics.cellWidth)?metrics.cellWidth:GRID_CELL_WIDTH;
 const column=clamp(Math.round((finite(x)-metrics.startX-cellWidth/2)/metrics.stepX),0,metrics.columns-1);
 const row=clamp(Math.floor((finite(y)-metrics.paddingTop)/metrics.stepY),0,metrics.rows-1);
 return clamp(row*metrics.columns+column,0,metrics.count-1);
}
