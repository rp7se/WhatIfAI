import {AIServiceError} from './AIProvider';
/** Only an entire single fenced document is normalized; never extract JSON from prose. */
export function parseDecisionJSON(text:string):unknown{
 const trimmed=text.trim();
 const fence=/^```(?:json)?\r?\n([\s\S]*?)\r?\n```$/.exec(trimmed);
 const normalized=fence?fence[1]:trimmed;
 try{return JSON.parse(normalized);}catch{throw new AIServiceError('invalid_output','模型返回的内容不是有效决策 JSON，未应用任何操作。');}
}
export function outputContract(schema:unknown){
 return '\n输出契约（由当前业务 Zod Schema 自动生成；required、enum、nullable 与嵌套结构均以此为准）：'+JSON.stringify(schema)+'\n只输出完整 JSON 对象，不使用 Markdown、代码围栏或解释文字。不得省略必填字段、生成未知字段或更改枚举。sourceId/evidenceIds只能选用输入证据，引用逐字复制；事实只来自context，推理必须明确为推理，未知信息不得补造。没有信息时仅使用Schema允许的空数组或null，不得自行创建unknown枚举。';
}
