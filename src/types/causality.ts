export type CausalEventType =
  | "WORLD_INITIALIZED"
  | "DECISION_APPROVED"
  | "RAIN_START"
  | "OUTDOOR_CHECKIN_CLOSED"
  | "ARRIVAL_REDIRECTED"
  | "QUEUE_THRESHOLD_REACHED"
  | "SECOND_DESK_REQUESTED"
  | "SECOND_DESK_OPENED"
  | "STAFF_REASSIGNED"
  | "ENTRANCE_BOTTLENECK"
  | "CATERING_DELAY"
  | "PROGRAM_REORDERED"
  | "ARRIVALS_STAGGERED"
  | "HALL_COVERAGE_REDUCED"
  | "REHEARSAL_COMPLETED"
  | "EMERGENCY_STOP";
export type StateValue = string | number | boolean | null | string[];
export type StateChange = {
  entity: string;
  field: string;
  before: StateValue;
  after: StateValue;
};
export type CausalEvent = {
  eventId: string;
  eventKey: string;
  eventType: CausalEventType;
  occurredAt: number;
  triggerCondition: { rule: string; observed: Record<string, StateValue> };
  affectedEntities: string[];
  affectedZones: string[];
  stateChanges: StateChange[];
  causedBy: string[];
  nextPossibleEvents: CausalEventType[];
};
