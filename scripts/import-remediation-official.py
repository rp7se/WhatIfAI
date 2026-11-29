"""Offline, deterministic extraction of the already downloaded official HTML.
No AI, network, secrets, PDF mutation or replacement of historical manifests.
"""
from pathlib import Path
from html.parser import HTMLParser
import hashlib, json, re, shutil, datetime

ROOT = Path(__file__).resolve().parents[1]
FETCH = ROOT / 'artifacts/phase2-4-remediation/official-fetch'
KNOW = ROOT / 'knowledge'
sha = lambda b: hashlib.sha256(b).hexdigest()
class Text(HTMLParser):
    def __init__(self): super().__init__(); self.out=[]; self.skip=0
    def handle_starttag(self, tag, attrs):
        if tag in ('script','style'): self.skip+=1
        if tag in ('p','div','br','tr','li'): self.out.append('\n')
    def handle_endtag(self, tag):
        if tag in ('script','style'): self.skip=max(0,self.skip-1)
        if tag=='p': self.out.append('\n')
    def handle_data(self, data):
        if not self.skip: self.out.append(data)
def text(raw):
    parser=Text(); parser.feed(raw.decode('utf-8'))
    return '\n'.join(line.strip() for line in ''.join(parser.out).splitlines() if line.strip())
def units(s): return len(s.encode('utf-16-le'))//2

urls={
 'hebei_info':'https://hebei.weather.com.cn/hbsy/tqyw/10/3930573.shtml',
 'law_amend':'https://legalinfo.moj.gov.cn/zhfxfzzx/fzzxyw/202611/t20261108_541570.html',
 'filing':'https://sft.hebei.gov.cn/system/2026/07/13/030389203.shtml',
 'hebei_amend':'https://sft.hebei.gov.cn/system/2023/01/30/030209938.shtml',
 'national_plan':'https://www.mem.gov.cn/fw/yjya/gjztyjya/202502/t20250226_531745.shtml',
 'national_plan_full':'https://www.gov.cn/zhengce/202502/content_7005635.htm',
 'national_plan_republication':'https://www.gjbmj.gov.cn/n1/2025/0226/c409080-40426173.html',
}
captures=[]
for name,url in urls.items():
    source=FETCH/(name+'.html')
    if not source.exists(): continue
    raw=source.read_bytes(); dest=KNOW/'originals'/('remediation-'+name+'.html')
    if dest.exists() and dest.read_bytes()!=raw: raise ValueError('Never overwrite a different original')
    if not dest.exists(): shutil.copyfile(source,dest)
    captures.append({'id':name,'url':url,'filePath':str(dest.relative_to(ROOT)).replace('\\','/'),'sha256':sha(raw),'bytes':len(raw),'fetchedAt':datetime.datetime.fromtimestamp(source.stat().st_mtime,datetime.timezone.utc).isoformat().replace('+00:00','Z')})

manifest=json.loads((KNOW/'manifest.phase2-4-final.json').read_text(encoding='utf-8'))
def add(name,source_id,title,issuer,kind,published,region,body,parts,number,effective,note):
    capture=next(c for c in captures if c['id']==name)
    filename='documents/'+source_id+'.md'; data=body.encode('utf-8'); (KNOW/filename).write_bytes(data)
    manifest['documents'].append({
      'sourceId':source_id,'title':title,'issuingOrganization':issuer,'sourceType':kind,'jurisdiction':'CN','publishedAt':published,'originalUrl':urls[name],
      'filePath':filename,'sha256':sha(data),'contentKind':'original_text','reviewStatus':'verified','reviewedBy':'确定性HTML正文提取与起止条款核对；非人工签名','reviewedAt':'2026-11-29',
      'metadata':{'country':'China','region':region,'issuingAuthority':issuer,'documentNumber':number,'legalStatus':'unknown','legalForce':'binding','effectiveAt':effective,'expiresAt':None,'lastVerifiedAt':'2026-11-29','applicability':'unknown','applicableEventTypes':['campus_welcome'],'scenarioTags':['暴雨','应急管理'],'sourceCategory':'local_reference' if region else 'china_primary','originalUrl':urls[name],'linkStatus':'verified','linkCheckedAt':'2026-11-29','scopeNote':note},
      'webProvenance':{'carrier':'official_html','originalFile':capture['filePath'].removeprefix('knowledge/'),'originalSha256':capture['sha256'],'originalSize':capture['bytes'],'fetchedAt':capture['fetchedAt'],'verificationStatus':'SOURCE_VERIFIED','versionStatus':'UNKNOWN','extractionStatus':'CONTENT_VERIFIED','articles':parts}})

s=text((FETCH/'hebei_info.html').read_bytes()); start=s.index('第一条'); end=s.index('（来源：',start) if '（来源：' in s[start:] else s.index('编辑',start)
s=s[start:end].strip(); matches=list(re.finditer(r'(?m)^第[一二三四五六七八九十百零]+条',s)); assert len(matches)==27
parts=[]; body=''
for i,m in enumerate(matches):
    label=m.group(); content=s[m.end():matches[i+1].start() if i+1<len(matches) else len(s)].strip()
    if i==26: assert '2024年11月1日起施行' in content
    segment='# '+label+'\n'+content+'\n'; parts.append({'label':label,'start':units(body),'end':units(body+segment)}); body+=segment
add('hebei_info','hb-meteorological-information-2024','河北省气象信息服务办法','河北省人民政府','local_regulation','2024-09-12',{'code':'CN-13','name':'河北省','level':'province'},body,parts,'河北省人民政府令〔2024〕第2号','2024-11-01','官方气象网站转载完整二十七条；属于省政府规章，非地方性法规。已核对公布版本，尚未完成现行规章效力登记及后续修改排查；仅供资料审查，不进入有效决策集合。')
s=text((FETCH/'law_amend.html').read_bytes()); start=s.index('（2026年11月6日'); phrase='本决定自公布之日起施行。'; end=s.index(phrase,start)+len(phrase)
body='# 修改决定全文\n'+s[start:end].strip()+'\n'
assert '将第二十九条中的“县级以上人民政府有关部门”修改为“省级以上人民政府有关部门”' in body
add('law_amend','cn-emergency-law-amendment-2026','全国人民代表大会常务委员会关于修改《中华人民共和国突发事件应对法》等十五部法律的决定','全国人民代表大会常务委员会','national_law','2026-11-06',None,body,[{'label':'修改决定全文','start':0,'end':units(body)}],None,'2026-11-06','官方公布的独立修改决定，第一项修改突发事件应对法第二十九条，其余为其他法律。关联旧2024正文但未将其自行整编为现行全文；不替代修正后完整法律，不进入有效决策集合。')
(KNOW/'manifest.handan-2026.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
(ROOT/'artifacts/phase2-4-remediation/official-captures.json').write_text(json.dumps(captures,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'officialHtmlCaptures':len(captures),'newFullTextRecords':2,'newAdmittedSources':0,'articles':27,'realAPICalls':0}))
