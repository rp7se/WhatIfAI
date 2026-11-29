export const legalDocumentTypes:Record<string,string>={
 'cn-meteorological-disaster-regulations':'行政法规','cn-university-fire-rule':'部门规章','cn-emergency-law-2024':'国家法律（历史修订文本）','cn-emergency-law-amendment-2026':'法律修改决定','cn-national-emergency-plan-2025':'国家总体应急预案',
 'cn-weather-warning-rule':'部门规章','cn-rain-warning-guide':'部门规章附件（防御指南）','cn-large-event-regulation':'行政法规','cn-public-gathering-notice':'部门政策发布说明（非通知原文）','cn-sports-safety-standard':'推荐性国家标准',
 'sh-public-gathering-rule':'地方政府规章','sh-emergency-plan-management':'行政规范性文件（预案管理办法）','sh-relocation-plan':'市级专项应急预案','gd-weather-defense-rule':'地方性法规','jiangmen-weather-defense-rule':'地方性法规',
 'hd-weather-defense-2026':'地方性法规','hd-warning-dissemination-2026':'行政规范性文件','hd-weather-defense-notice-2026':'行政规范性文件','hb-rainstorm-defense-current':'省政府规章','hb-meteorological-information-2024':'省政府规章','hd-school-safety-existing':'地方性法规（效力待核实）','hd-school-safety-draft-2026':'草案审议动态','school-emergency-plan':'学校内部应急预案（尚未提供）',
};

/** Known document classification takes precedence over broad legacy categories. */
export function legalDocumentType(item:{sourceId?:string;evidenceId?:string;id?:string},fallback:string):string{
 const ids=[item.sourceId,item.evidenceId,item.id].filter((id):id is string=>!!id);
 for(const id of ids){
  if(legalDocumentTypes[id])return legalDocumentTypes[id];
  const matched=Object.keys(legalDocumentTypes).find(sourceId=>id.endsWith(`:${sourceId}`));
  if(matched)return legalDocumentTypes[matched];
 }
 return fallback;
}
