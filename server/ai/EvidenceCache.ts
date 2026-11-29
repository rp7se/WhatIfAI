export class EvidenceCache<T>{
  private values=new Map<string,{expires:number;value:T}>();
  constructor(private ttl=600000,private limit=100){}
  get(key:string){const entry=this.values.get(key);if(!entry)return; if(entry.expires<=Date.now()){this.values.delete(key);return;}return structuredClone(entry.value);}
  set(key:string,value:T){if(this.values.size>=this.limit)this.values.delete(this.values.keys().next().value!);this.values.set(key,{expires:Date.now()+this.ttl,value:structuredClone(value)});}
  clear(){this.values.clear();}
  delete(key:string){this.values.delete(key);}
}
