export const knowledgeText={
  title:'中国应急管理知识库',description:'按中国大陆活动场景核查资料的来源、效力、行政区域与适用范围。',
  note:'本地资料索引，不代表本次实时检索。未指定省市时只将适用的全国性资料列为直接依据；国际经验、政策指导和推荐性标准须与法定义务区分。',
  region:'活动所在地',national:'中国大陆 · 未指定省市',category:'资料分类',scope:'来源范围',status:'现行状态',search:'搜索文件标题、机构、编号或适用范围',
  local:{sourcePending:'正文完整性已核对；原件下载来源待核实，不作为已核验官方决策依据',sourceChecked:'已按本轮记录核对原件来源',versionChecked:'本轮版本已核对',versionPending:'版本或现行时效待核实',originalFile:'PDF 原件',pdfPages:'PDF 页码',originalHash:'原件 SHA256',title:'本地原文检索',searchHint:'本地正文按上方关键词和活动所在地检索；分类、范围及效力筛选用于下方资料索引。',loaded:'已导入可检索正文',notImported:'知识库尚未完成原文导入',summaryOnly:'资料索引摘要不作为官方原文。',sourceId:'来源标识',file:'本地文件',score:'检索分数',noUrl:'未提供可核实的原始链接，不补造地址。',boundary:'本地已审核正文片段，非实时网页搜索；现行效力及现场适用性仍须审核。',loading:'正在读取本地资料…',error:'无法读取本地知识库，请检查本机服务。',noMatch:'没有匹配的正文片段，请输入相关关键词；不会用索引摘要代替。',counts:(usable:number,listed:number,index:number)=>`可用正文 ${usable} 份 · 已列入清单 ${listed} 份 · 仅有索引 ${index} 条。`},
  all:'全部保留资料',applicable:'全国及匹配地区',nationalOnly:'中国全国性资料',province:'省级资料（含直辖市）',city:'市级资料',international:'国际参考资料',
  categories:['法律法规','应急管理','人群聚集安全','气象灾害','校园安全','国家及行业标准','地方管理规定','研究论文','真实事件案例','国际参考资料'],
  sourceTypes:{national_law:'国家法律',administrative_regulation:'行政法规',departmental_policy:'部门文件或规章',national_standard:'国家标准',industry_standard:'行业标准',local_regulation:'地方规定',official_guidance:'官方指南',peer_reviewed_research:'研究论文',official_incident_report:'官方事件报告',international_research:'国际研究',other:'其他资料',preprint:'预印本'},
  legalStatuses:{in_force:'现行有效',expired:'已失效',repealed:'已废止',draft:'草案',unknown:'状态待核实'},
  forces:{binding:'约束性文件（须核实适用）',administrative_guidance:'行政指导或管理参考',recommended_standard:'推荐性标准',research_evidence:'研究证据',case_observation:'案例观察',unknown:'效力待核实'},
  applicability:{directly_applicable:'适用范围匹配',indirect_reference:'间接参考',not_applicable:'当前场景不适用',unknown:'适用性待核实'},
  authority:'发布机构',number:'文件编号',published:'发布日期',effective:'实施日期',expires:'失效日期',verified:'元数据核对日期',unknown:'未核实',sourceRegion:'来源地区',type:'资料类型',scopeNote:'适用范围',original:'查看原始文件',
  linkStatuses:{verified:'原始链接已核对',failed:'链接检查失败',not_checked:'链接尚未核对'},
} as const;
const auditStatuses:Record<string,string>={SOURCE_VERIFIED:'来源已核对',SOURCE_UNVERIFIED:'来源待核实',CONTENT_VERIFIED:'正文已核对',OCR_REQUIRED:'需要文字识别',EXTRACTED:'已提取正文',SUPERSEDED:'已被后续版本取代',DUPLICATE:'重复资料',CURRENT:'已核对版本',UNKNOWN:'状态待核实'};
export function knowledgeIssueText(reason:string){return reason.replace('原件审核尚未通过','资料未获准入').replace(/\b[A-Z][A-Z_]+\b/g,code=>auditStatuses[code]??code);}
