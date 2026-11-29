import { AIServiceError } from './AIProvider';
// Request-only conversion. Original Zod schemas remain the authoritative validators.
const unsupported=new Set(['minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','minLength','maxLength','pattern','maxItems','uniqueItems','contains','minContains','maxContains','propertyNames','minProperties','maxProperties','default','$schema']);
export function providerSchema(input:Record<string,unknown>):Record<string,unknown>{
  const visit=(value:unknown):unknown=>{
    if(Array.isArray(value))return value.map(visit);
    if(!value||typeof value!=='object')return value;
    const node=value as Record<string,unknown>,out:Record<string,unknown>={},constraints:string[]=[];
    for(const [key,v] of Object.entries(node)){
      if(unsupported.has(key)||(key==='minItems'&&typeof v==='number'&&v>1)){
        if(key!=='$schema'&&key!=='default')constraints.push(`${key}: ${JSON.stringify(v)}`);
      }else if(key==='properties'||key==='$defs'||key==='definitions'){
        out[key]=Object.fromEntries(Object.entries(v as Record<string,unknown>).map(([name,schema])=>[name,visit(schema)]));
      }else if(['items','additionalProperties','anyOf','oneOf','allOf','not'].includes(key))out[key]=visit(v);
      else out[key]=structuredClone(v);
    }
    if(node.type==='object'&&node.additionalProperties!==false)throw new AIServiceError('invalid_output','结构化请求必须禁止未声明的对象字段。');
    if(constraints.length)out.description=[node.description,`返回后仍须满足业务约束：${constraints.join('; ')}`].filter(Boolean).join('\n');
    return out;
  };
  return visit(input) as Record<string,unknown>;
}
