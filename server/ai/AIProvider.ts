import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import type { AIErrorCode,EvidenceBundle } from '../../src/types/intelligence';
import type { SearchDiagnostics,SearchState } from './SearchDiagnostics';

// Historical business port; no runtime dependency on the OpenAI SDK.
export type ResponseEnvelope={transportDiagnostic?:import('./TransportDiagnostic').TransportDiagnostic;id?:string;responseIds?:string[];model?:string;status?:string;output:unknown[];usage?:{input_tokens:number;output_tokens:number;total_tokens:number}|null;searchDiagnostics?:SearchDiagnostics;fromCache?:boolean};
export type ResponseClient={create:(params:ResponseCreateParamsNonStreaming,options:{signal:AbortSignal})=>Promise<ResponseEnvelope>};
export type ProviderRequest=ResponseCreateParamsNonStreaming;
export interface AIProvider {
  analyze(params:ProviderRequest,signal:AbortSignal):Promise<ResponseEnvelope>;
  research(params:ProviderRequest,signal:AbortSignal):Promise<ResponseEnvelope>;
  getStatus():ProviderStatus;
}
export type ProviderStatus={configured:boolean;provider:string;model:string;baseURL:string;mode:'LIVE_AI'|'LOCAL_DEMO';providerReachable:boolean|null;availability:'local_only'|'not_verified'|'verified'|'unavailable';search:{modelCapability:'documented_protocol_only'|'verified';gatewayCapability:'not_verified'|'verified'|'unavailable';lastRequestSucceeded:boolean|null;state?:SearchState}};
export class AIServiceError extends Error {
  schemaIssues?:{path:string;code:string}[];
  requestDiagnostic?:import('../../src/types/requestDiagnostic').RequestDiagnostic;
  transportDiagnostic?:import('./TransportDiagnostic').TransportDiagnostic;
  executionFailure?:import('../../src/types/intelligence').ExecutionFailureReceipt;
  cachedEvidence?:EvidenceBundle;
  searchDiagnostics?:SearchDiagnostics;
  constructor(public code:AIErrorCode,message:string,public status=502,public retryable=false){super(message);}
}
