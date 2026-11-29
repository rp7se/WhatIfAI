import type { CausalEvent, CausalEventType } from "../../types/causality";
export class EventCausalityEngine {
  private events: CausalEvent[] = [];
  constructor(events: CausalEvent[] = []) {
    this.events = structuredClone(events);
  }
  emit(input: Omit<CausalEvent, "eventId">): CausalEvent {
    const existing = this.events.find((e) => e.eventKey === input.eventKey);
    if (existing) return structuredClone(existing);
    for (const parent of input.causedBy) {
      const event = this.events.find((e) => e.eventId === parent);
      if (!event || event.occurredAt > input.occurredAt)
        throw new Error("事件前因不存在或晚于结果");
    }
    const event = {
      ...structuredClone(input),
      eventId: `cause-${this.events.length + 1}`,
    };
    this.events.push(event);
    return structuredClone(event);
  }
  latest(type: CausalEventType) {
    return [...this.events].reverse().find((e) => e.eventType === type)
      ?.eventId;
  }
  id(key: string) {
    return this.events.find((e) => e.eventKey === key)?.eventId;
  }
  has(key: string) {
    return this.events.some((e) => e.eventKey === key);
  }
  count() {
    return this.events.length;
  }
  snapshot() {
    return structuredClone(this.events);
  }
}
