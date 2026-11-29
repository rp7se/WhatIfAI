import type {DecisionAnalysis} from '../types/intelligence';
import {aiText} from './intelligence';
export function analysisModeLabel(analysis:DecisionAnalysis){
  if(analysis.mode==='LOCAL_DEMO'&&analysis.context)return '本地演示 · 未调用模型';
  return analysis.usage.model?.startsWith('MOCK_')?'模拟测试分析（Mock，非真实 AI）':analysis.mode==='LIVE_AI'?aiText.live:aiText.local;
}
