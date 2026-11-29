/** Display-only resize boundary. Phaser refresh() reads cached parentSize first. */
export function refreshVisibleViewport(scale:{getParentBounds:()=>unknown;refresh:()=>unknown},bounds:{width:number;height:number}):boolean{
 if(!Number.isFinite(bounds.width)||!Number.isFinite(bounds.height)||bounds.width<=0||bounds.height<=0)return false;
 scale.getParentBounds();
 scale.refresh();
 return true;
}
