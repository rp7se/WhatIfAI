const forbidden=/^(?:authorization|api_?key|authToken|headers|thinking|signature|encrypted_content)$/i;
export function safeDecisionDiagnostic(input:unknown,sensitiveValues:string[]=[]):unknown{
  const visit=(value:unknown):unknown=>{
    if(typeof value==='string'){let text=value;for(const secret of sensitiveValues)if(secret)text=text.split(secret).join('[REDACTED]');return text.replace(/Bearer\s+\S+/gi,'[REDACTED_AUTH]').replace(/\bsk-[a-zA-Z0-9_-]{16,}\b/g,'[REDACTED_KEY]');}
    if(Array.isArray(value))return value.map(visit);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!forbidden.test(key)).map(([key,val])=>[key,visit(val)]));
    return value;
  };return visit(input);
}
