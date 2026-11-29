import 'dotenv/config';
import { mkdir,writeFile } from 'node:fs/promises';
import { runProviderSmoke } from '../server/ai/providerSmoke';
import { withoutSmokeQueryText } from '../server/ai/SearchToolDiagnostics';

const kind=process.argv[2];
if(kind!=='basic'&&kind!=='search')throw new Error('请指定 basic 或 search；两项测试必须分别主动运行。');
const report=await runProviderSmoke(kind);
const directory='artifacts/phase2-3-6';
await mkdir(directory,{recursive:true});
const timestamp=new Date().toISOString().replace(/[:.]/g,'-');
// Preserve the previous real PARTIAL report; future authorized runs get unique files.
await writeFile(`${directory}/real-${kind}-smoke-${timestamp}.json`,JSON.stringify(report,null,2));
// Sanitized query text belongs only in the local artifact, never console logs.
console.log(JSON.stringify(withoutSmokeQueryText(report),null,2));
if(report.status!=='PASS')process.exitCode=report.status==='BLOCKED'?2:1;
