import { describe, expect, it } from 'vitest';
import { initialWorkspace, initialWorkspaceForPageLoad, createInitialRehearsal } from '../src/state/storage';
import { isInitialRehearsal, restoreInitialRehearsal } from '../src/simulation/runtime/RehearsalLifecycle';

describe('homepage rehearsal lifecycle',()=>{
  it('starts a page load at the campus initial world while retaining saved work',()=>{
    const saved=initialWorkspace();
    const advanced=createInitialRehearsal(saved);advanced.step(90);
    saved.activeId=saved.scenarios[1].id;
    saved.settings.speed=4;
    saved.run={scenarioId:'campus',time:90,schedule:advanced.schedule,decisions:[],halted:false,checkpoint:advanced.exportCheckpoint()};
    const next=initialWorkspaceForPageLoad(saved), e=createInitialRehearsal(next), s=e.snapshot();
    expect(next.activeId).toBe('campus');
    expect(next.scenarios).toEqual(saved.scenarios);
    expect(next.reports).toEqual(saved.reports);
    expect(next.run).toBeUndefined();expect(next.settings.speed).toBe(1);
    expect(saved.run.time).toBe(90);
    expect(isInitialRehearsal(e)).toBe(true);
    expect(s.time).toBe(0);expect(s.rain).toBe(false);
    expect(s.agents).toHaveLength(210);
    expect(s.agents.filter(a=>a.role==='attendee')).toHaveLength(200);
    expect(s.agents.filter(a=>a.role!=='attendee')).toHaveLength(10);
    expect(s.agents.filter(a=>a.state==='pending')).toHaveLength(200);
    expect(s.metrics.arrived).toBe(0);expect(s.metrics.checkedIn).toBe(0);expect(s.metrics.waiting).toBe(0);
    expect(s.serviceStations.find(x=>x.id==='outdoor')?.enabled).toBe(true);
    expect(s.events.some(x=>x.type==='rain')).toBe(false);
  });
  it('does not mutate the world or trigger the script merely by reading it',()=>{
    const e=createInitialRehearsal(initialWorkspace()), before=e.exportCheckpoint();
    for(let i=0;i<100;i++)e.snapshot();
    expect(e.exportCheckpoint()).toEqual(before);
    expect(isInitialRehearsal(e)).toBe(true);
  });
  it('uses the existing rain script at tick 25 and records real reroutes',()=>{
    const e=createInitialRehearsal(initialWorkspace());
    e.step(24);
    expect(e.rain).toBe(false);
    expect(e.snapshot().serviceStations.find(x=>x.id==='outdoor')?.enabled).toBe(true);
    e.step();
    const s=e.snapshot();
    expect(e.rain).toBe(true);
    expect(s.serviceStations.find(x=>x.id==='outdoor')?.enabled).toBe(false);
    expect(s.events.filter(x=>x.type==='rain')).toHaveLength(1);
    const redirected=s.causalEvents.find(x=>x.eventType==='ARRIVAL_REDIRECTED');
    expect(redirected?.occurredAt).toBe(25);
    expect(redirected?.affectedEntities).toHaveLength(26);
    expect(s.agents.some(a=>a.role==='attendee'&&a.route.length>0)).toBe(true);
    expect(isInitialRehearsal(e)).toBe(false);
  });
  it('restores the identical initial snapshot and reproduces the subsequent run after repeated resets',()=>{
    let e=createInitialRehearsal(initialWorkspace());
    const initial=e.exportCheckpoint();e.step(95);const result=e.snapshot();
    for(let i=0;i<3;i++){
      e=restoreInitialRehearsal(e);
      expect(e.exportCheckpoint()).toEqual(initial);
      expect(isInitialRehearsal(e)).toBe(true);
      e.step(95);
      expect(e.snapshot()).toEqual(result);
      expect(e.events.filter(x=>x.type==='rain')).toHaveLength(1);
    }
  });
  it('rejects an advanced or manually disturbed world as a new rehearsal',()=>{
    const e=createInitialRehearsal(initialWorkspace());e.trigger('rain');
    expect(isInitialRehearsal(e)).toBe(false);
    const restored=restoreInitialRehearsal(e);restored.step();
    expect(isInitialRehearsal(restored)).toBe(false);
    expect(createInitialRehearsal(initialWorkspace()).exportCheckpoint()).toEqual(restoreInitialRehearsal(e).exportCheckpoint());
  });
});
