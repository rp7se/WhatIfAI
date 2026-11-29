import { parseCharacterManifest, type SpriteManifest } from '../sprites/CharacterManifest';
import { EnvironmentManifestSchema, type EnvironmentManifest } from '../maps/EnvironmentAdapter';
export type AssetCheck = {
  url: string;
  kind: '人物' | '环境';
  state: '成功' | '失败';
  status: number | null;
  width?: number;
  height?: number;
  detail: string;
};
export type SceneAssets = {
  characters: SpriteManifest;
  environment: EnvironmentManifest;
  checks: AssetCheck[];
};
export class AssetLoadError extends Error {
  constructor(public checks: AssetCheck[]) {
    super(checks.filter(c => c.state === '失败').map(c => `${c.url}：${c.detail}`).join('\n'));
  }
}
let cached: Promise<SceneAssets> | undefined;
export function loadSceneAssets(retry = false): Promise<SceneAssets> {
  if (retry) cached = undefined;
  if (!cached) cached = load().catch(error => {
    cached = undefined;
    throw error;
  });
  return cached.then(value => structuredClone(value));
}
async function load(): Promise<SceneAssets> {
  const checks: AssetCheck[] = [];
  async function json(url: string, kind: AssetCheck['kind']) {
    let status: number | null = null;
    try {
      const response = await fetch(url, {
        cache: 'no-cache'
      });
      status = response.status;
      if (!response.ok) throw new Error(`HTTP ${status}`);
      if (!response.headers.get('content-type')?.includes('json')) throw new Error('响应不是 JSON，可能命中了页面回退路由');
      const raw = await response.json();
      checks.push({
        url,
        kind,
        status,
        state: '成功',
        detail: '清单响应正常'
      });
      return raw;
    } catch (error) {
      checks.push({
        url,
        kind,
        status,
        state: '失败',
        detail: error instanceof Error ? error.message : '请求失败'
      });
      throw new AssetLoadError(checks);
    }
  }
  const manifests = await Promise.allSettled([json('/assets/characters/manifest.json', '人物'), json('/assets/environment/manifest.json', '环境')]);
  if (manifests.some(m => m.status === 'rejected')) throw new AssetLoadError(checks);
  let characters: SpriteManifest, environment: EnvironmentManifest;
  try {
    characters = parseCharacterManifest((manifests[0] as PromiseFulfilledResult<unknown>).value);
  } catch (error) {
    checks.push({
      url: '/assets/characters/manifest.json',
      kind: '人物',
      status: 200,
      state: '失败',
      detail: `清单结构不匹配：${String(error)}`
    });
    throw new AssetLoadError(checks);
  }
  try {
    environment = EnvironmentManifestSchema.parse((manifests[1] as PromiseFulfilledResult<unknown>).value);
  } catch (error) {
    checks.push({
      url: '/assets/environment/manifest.json',
      kind: '环境',
      status: 200,
      state: '失败',
      detail: `清单结构不匹配：${String(error)}`
    });
    throw new AssetLoadError(checks);
  }
  const files = new Map<string, {
    kind: AssetCheck['kind'];
    width: number;
    height: number;
  }>();
  for (const sheet of Object.values(characters)) files.set(sheet.url, {
    kind: '人物',
    width: sheet.sheetWidth,
    height: sheet.sheetHeight
  });
  if (Object.keys(characters).length !== 4) throw new AssetLoadError([{
    url: '/assets/characters/manifest.json',
    kind: '人物',
    status: 200,
    state: '失败',
    detail: '需要四类角色的完整原始人物配置'
  }]);
  for (const asset of environment.assets) files.set(asset.url, {
    kind: '环境',
    width: asset.width,
    height: asset.height
  });
  await Promise.all([...files].map(async ([url, expected]) => {
    let status: number | null = null;
    try {
      const response = await fetch(url);
      status = response.status;
      if (!response.ok) throw new Error(`HTTP ${status}`);
      const blob = await response.blob();
      if (!blob.type.includes('image/png')) throw new Error(`响应类型 ${blob.type || '未知'}，需要 PNG`);
      const bitmap = await createImageBitmap(blob);
      const width = bitmap.width,
        height = bitmap.height;
      bitmap.close();
      if (width !== expected.width || height !== expected.height) throw new Error(`实际 ${width}×${height}，清单要求 ${expected.width}×${expected.height}`);
      checks.push({
        url,
        kind: expected.kind,
        status,
        state: '成功',
        width,
        height,
        detail: '原始 PNG 已解码，尺寸一致'
      });
    } catch (error) {
      checks.push({
        url,
        kind: expected.kind,
        status,
        state: '失败',
        detail: error instanceof Error ? error.message : '图片解码失败'
      });
    }
  }));
  if (checks.some(c => c.state === '失败')) throw new AssetLoadError(checks);
  return {
    characters,
    environment,
    checks
  };
}
