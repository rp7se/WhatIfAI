import type {EvidenceItem} from '../../types/intelligence';
// Historical catalog entries stay immutable for audit reproduction. Current
// screens apply the dated official review without changing stored quotations.
export function currentEvidenceReview(item:EvidenceItem):EvidenceItem{
  if(item.evidenceId==='cn-university-fire-rule'||item.documentNumber==='教育部、公安部令第28号')return {...item,legalStatus:'in_force',lastVerifiedAt:'2026-11-29',scopeNote:'教育部现行有效规章目录及官方PDF已经核对；仅适用高等学校消防管理，不替代暴雨应急预案。'};
  if(item.evidenceId==='cn-emergency-law-2024'||item.documentNumber==='中华人民共和国主席令第二十五号')return {...item,legalStatus:'expired',expiresAt:'2026-11-06',applicability:'not_applicable',lastVerifiedAt:'2026-11-29',scopeNote:'此条为2024版历史全文；2026年11月6日公布的修正决定已修改第二十九条。未取得对应现行整编原件，不作当前完整法律依据。',limitations:[...item.limitations,'2026年修正决定：https://legalinfo.moj.gov.cn/zhfxfzzx/fzzxyw/202611/t20261108_541570.html；本地PDF官方下载出处仍待核实。']};
  return item;
}
