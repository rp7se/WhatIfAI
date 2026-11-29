import {build} from 'vite';
import {build as bundle} from 'esbuild';
import path from 'node:path';
import original from '../vite.config';
// Launched by local-demo.ts after DOTENV_CONFIG_PATH has been isolated.
await build({...original,configFile:false,envDir:path.resolve('artifacts/mvp/empty-env')});
await bundle({entryPoints:['server/index.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outfile:'dist-server/index.js'});
