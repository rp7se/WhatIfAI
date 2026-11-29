import type {AnalysisProgress,DecisionLifecycle} from '../../src/types/intelligence';
import {EvidenceCache} from './EvidenceCache';
import {AIServiceError} from './AIProvider';
const transitions:Record<DecisionLifecycle,DecisionLifecycle[]>={
  ANALYSIS_PENDING:['ANALYSIS_RUNNING','CANCELLED','VALIDATION_FAILED'],ANALYSIS_RUNNING:['ANALYSIS_COMPLETED','INSUFFICIENT_EVIDENCE','VALIDATION_FAILED','CANCELLED','STALE'],
  ANALYSIS_COMPLETED:['READY_FOR_REVIEW','INSUFFICIENT_EVIDENCE','VALIDATION_FAILED'],READY_FOR_REVIEW:['APPROVED','REJECTED','STALE'],
  APPROVED:['EXECUTING','STALE'],EXECUTING:['EXECUTED','EXECUTION_FAILED'],EXECUTION_FAILED:[],INSUFFICIENT_EVIDENCE:['REJECTED'],VALIDATION_FAILED:['REJECTED'],
  REJECTED:[],STALE:['REJECTED'],EXECUTED:[],CANCELLED:[],
};
export class DecisionLifecycleStore{
  private records=new EvidenceCache<AnalysisProgress>(900000,200);
  create(requestId:string){if(this.records.get(requestId))throw new AIServiceError('invalid_context','请求标识已使用，请新建请求。',409);this.records.set(requestId,{requestId,state:'ANALYSIS_PENDING',steps:[],analysisId:null,errorCode:null});}
  get(id:string){return this.records.get(id);}
  step(id:string,step:AnalysisProgress['steps'][number]['step'],status:AnalysisProgress['steps'][number]['status']){
    const record=this.records.get(id);if(!record||record.state==='CANCELLED')return;
    const previous=record.steps.find(s=>s.step===step);if(previous)previous.status=status;else record.steps.push({step,status});this.records.set(id,record);
  }
  move(id:string,state:DecisionLifecycle,analysisId?:string,errorCode?:AnalysisProgress['errorCode']){
    const record=this.records.get(id);if(!record)return;
    if(record.state!==state&&!transitions[record.state].includes(state))throw new AIServiceError('invalid_context','决策状态转换无效，未执行任何操作。',409);
    record.state=state;if(analysisId)record.analysisId=analysisId;if(errorCode)record.errorCode=errorCode;this.records.set(id,record);
  }
}
