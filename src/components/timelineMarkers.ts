import type { CausalEvent } from '../types/causality';
export type TimelineMarker = { id: string; time: number; title: string; event?: CausalEvent; recommendation?: boolean };
export function groupTimelineMarkers(markers: TimelineMarker[], limit: number) {
  const groups = new Map<number, TimelineMarker[]>();
  for (const marker of [...markers].sort((a,b)=>a.time-b.time)) {
    const position=Math.min(98, Math.max(0,Math.floor(marker.time/Math.max(1,limit)*50)*2));
    const group=groups.get(position)??[]; group.push(marker);groups.set(position,group);
  }
  return [...groups].map(([position,items])=>({position,items}));
}
