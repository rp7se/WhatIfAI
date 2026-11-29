import {expect,it} from 'vitest';
import {RendererMeter} from '../src/game/scenes/RendererStats';
it('keeps the full 60 second render window and separates actual engine ticks from frames',()=>{
 const meter=new RendererMeter();let result=null;
 for(let i=0;i<=3660;i++)result=meter.sample(i*1000/60,2,210,100,'running',Math.floor(i/5),210,120,3)??result;
 expect(result?.sampleSeconds).toBeGreaterThanOrEqual(60);
 expect(result?.sampleFrames).toBeGreaterThan(1800);
 expect(result?.fps).toBeCloseTo(60,1);
 expect(result?.simulationTps).toBeCloseTo(12,0);
 expect(result?.activeAnimations).toBe(120);
 expect(result?.qualified).toBe(true);
});
it('does not certify a one FPS session even when the latest segment is fast',()=>{
 const meter=new RendererMeter();let result=null;
 for(let i=0;i<=65;i++)result=meter.sample(i*1000,.5,210,80,'running',i*12)??result;
 expect(result?.fps).toBe(1);expect(result?.p95FrameMs).toBe(1000);expect(result?.qualified).toBe(false);
});
it('includes a stall in the full average and minimum rather than replacing it with a short healthy window',()=>{
 const meter=new RendererMeter();let result=null;
 for(let i=0;i<=3600;i++){const now=i*1000/60+(i>1800?3000:0);result=meter.sample(now,1,210,80,'running',Math.floor(i/5))??result;}
 expect(result?.sampleSeconds).toBeGreaterThan(60);expect(result?.fps).toBeLessThan(59);expect(result?.minimumSecondFps).toBeLessThan(30);expect(result?.qualified).toBe(false);
});
it('does not certify a short session or a reduced population',()=>{
 for(const [count,frames] of [[210,120],[100,3660]]){const meter=new RendererMeter();let result=null;for(let i=0;i<=frames;i++)result=meter.sample(i*1000/60,1,count,10,'running')??result;expect(result?.qualified).toBe(false);}
});
