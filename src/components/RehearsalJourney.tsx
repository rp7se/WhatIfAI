import {Link} from 'react-router-dom';
import {useWorkspace} from '../state/WorkspaceProvider';
import {journeyStage} from '../services/presentation/simulationView';
import {experienceText as t} from '../i18n/experience';

export function RehearsalJourney({compact=false}:{compact?:boolean}){
 const w=useWorkspace(),a=w.intelligence,executed=!!a.receipt||w.sim.snapshot.decisions.some(d=>d.approval==='human'),failed=!!a.error||!!a.executionFailure;
 const stage=journeyStage({started:w.sim.started,rain:w.sim.snapshot.rain,analysis:!!a.analysis&&['ready','human_review_required'].includes(a.analysis.status),compared:!!w.pairs.length,approved:!!a.approval||!!w.approval,executed,failed});
 const links=['/simulation','/simulation','/decisions','/comparison','/decisions','/reports'];
 const next=stage===0?'点击“开始应急演练”，固定脚本才会启动。':stage===1?'观察天气、区域与人员路线的实际变化。':stage===2?'暂停并分析现场；演示可使用本地规则，无需模型密钥。':stage===3?'比较方案代价；分支推演不会自动应用到当前演练。':stage===4?'核对前提与风险，只有明确人工确认才会执行。':'查看即时回执，再继续观察与导出演练摘要。';
 return <section className={`rehearsal-journey ${compact?'compact':''}`} aria-label="演练流程引导">
  <ol>{t.steps.map((label,i)=><li key={label} className={i===stage?'current':''}><Link to={links[i]} aria-current={i===stage?'step':undefined} onClick={()=>w.sim.setPlaying(false)}><span>{String(i+1).padStart(2,'0')}</span>{label}</Link></li>)}</ol>
  <details className="demo-guide"><summary>演示导览 · 第{stage+1}步</summary><p>{failed?'当前请求未成功；请先查看实际错误，不能据此进入执行。':next}</p><small>建议3—5分钟。无自动AI、无自动批准。步骤位置是流程提示，不表示之前所有环节都已通过验证。</small><Link to={links[stage]} onClick={()=>w.sim.setPlaying(false)}>前往当前步骤</Link></details>
 </section>;
}
