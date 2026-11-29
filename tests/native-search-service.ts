import { DecisionIntelligenceService } from '../server/ai/DecisionIntelligenceService';
import type { ResponseClient } from '../server/ai/AIProvider';
// Existing Phase 2.3 cases keep testing the retained native-search chain explicitly.
export class NativeSearchDecisionService extends DecisionIntelligenceService{
  constructor(factory?:()=>ResponseClient){super(factory,{evidenceMode:'native_search'});}
}
