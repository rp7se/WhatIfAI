# WhatIf AI asset integration

## Imported packages and actual locations

The requested short folder names were not present. The existing unpacked source folders are retained, without renaming or moving files:

- Characters: `public/assets/characters/ModernTownCharactersVol2_FreeSample_v1.0/ModernTownCharactersVol2_FreeSample_v1.0/`
- Environment: `public/assets/environment/modern-office-tileset-16x16-free-sample/`

All 77 PNGs were decoded with pngjs. [ASSET_AUDIT.json](ASSET_AUDIT.json) records dimensions, pixel format, alpha counts, bounds and original SHA-256 hashes. `npm run assets:audit` regenerates the full per-frame report and contact sheets in ignored `artifacts/`; original PNGs are read only. The supplied assets are 8-bit RGBA. Shadow variants contain partial-alpha pixels; floors/wall tiles can be fully opaque by design. Object PNGs and character sheets have transparent backgrounds.

Inventory:

| Files                       | Original sheet size            | Frame size                           | Grid                          |
| --------------------------- | ------------------------------ | ------------------------------------ | ----------------------------- |
| 8 complete character sheets | 112×128                        | 16×32                                | 7×4                           |
| 8 complete character sheets | 224×256                        | 32×64                                | 7×4                           |
| 8 complete character sheets | 336×384                        | 48×96                                | 7×4                           |
| 8 RPG Maker sheets          | 48×128                         | 16×32                                | 3×4                           |
| 8 RPG Maker sheets          | 96×256                         | 32×64                                | 3×4                           |
| 8 RPG Maker sheets          | 144×384                        | 48×96                                | 3×4                           |
| 29 environment PNGs         | Individual dimensions in audit | 8 tiles, 20 objects, 1 preview sheet | Not a uniform animation atlas |

Each character family includes barista, firefighter, teen and dog, in shadow/noshadow variants. RPG Maker exports have different layouts and are deliberately not used by this integration. Do not infer their frame maps from the complete 7×4 sheets.

## Character Sprite Manifest

`public/assets/characters/manifest.json` is the version-2 manifest. The selected files are the original `characters/noshadow/48px/*.png`: 48×96 frames, 336×384 images. The preferred 48×96 version exists, so no lower-resolution substitution or image resizing is necessary.

Actual visual inspection, pixel decoding and the package's Godot SpriteFrames agree on this zero-based frame map:

| Direction | Original idle (2 FPS) | Original walk (8 FPS) | Original sit (1 frame) |
| --------- | --------------------- | --------------------- | ---------------------- |
| down      | 0, 1                  | 2, 3, 4, 5            | 6                      |
| left      | 7, 8                  | 9, 10, 11, 12         | 13                     |
| right     | 14, 15                | 16, 17, 18, 19        | 20                     |
| up        | 21, 22                | 23, 24, 25, 26        | 27                     |

Waiting, queue, desk service and stationary staff use idle. Moving attendees, rerouting attendees and travelling staff use walk with their current engine direction. Checked-in attendees at their final hall destination use the original sit frame. Pause freezes playback. Rerouting does not invent a separate original character action; it uses original walk/idle plus a clearly program-generated route marker.

The schema in `src/game/sprites/CharacterManifest.ts` validates exact grid dimensions, positive uniform scaling and frame indices. The adapter loads each unique source texture once, even when staff and lead reuse the same PNG. It registers 48 role/direction/pose animations. No PNG is cropped, recolored, flattened or re-encoded.

Uniform scale is `5/12`, so a 48×96 frame becomes 20×40 world pixels, maintaining the original 1:2 ratio. The foot anchor is `(0.5, 1)` because inspection found opaque pixels through source row 95. Pixel filtering and round-pixel rendering are enabled. No independent X/Y scaling is used.

### Four simulated roles, three human source characters

| Simulation role | Original source art | App-generated differentiation       |
| --------------- | ------------------- | ----------------------------------- |
| Attendee        | Teen in hoodie      | None                                |
| Staff           | Barista             | Green S badge and ground outline    |
| Event lead      | Same barista        | Amber LEAD badge and ground outline |
| Security        | Firefighter         | Blue SEC badge and ground outline   |

The sample contains only three human designs. Lead is not claimed to be a fourth original character. The firefighter is explicitly a safety-role stand-in, not original police/security uniform artwork. The dog is not used as a human agent. Badges are program-generated UI overlays; they do not alter source pixels or alpha. The UI's expandable artwork details state these limitations.

All requested idle, walk and sit poses exist in the original sheets, so no generated transition animation is needed. On missing/corrupt character textures the entire character set falls back to the original program-generated figures, with an error message, to avoid silently mixing an incomplete imported character pack with fallback art. Legacy `framesPerDirection` manifests remain supported; their frame-zero idle convention must be verified by the author.

## Environment integration

`public/assets/environment/manifest.json` lists all 28 individual original pieces with their measured dimensions. `sample_sheet.png` is a nonuniform package preview and is not sliced as a regular tileset.

The scene uses original floor tiles, wall tiles, desks, monitor desks, office chairs, coffee tables, plants and boxes. It applies one uniform scale of `20/16 = 1.25` to environment objects, preserving each original aspect ratio and transparency. Relative character pixel density matches the 16×16 environment grid because the chosen character PNGs are exactly the 3× version of the pack's base 16×32 frames.

The original simulation collision map remains authoritative. Furniture is positioned at existing obstacle footprints, and 3/4-view objects extend visually above their footprint. The engine's walls, entrance width, queue targets and independently reserved emergency corridor are unchanged. Rain, congestion highlights, routes, labels, selection boxes and emergency-access stripes are operational overlays generated by the app, not part of the original art.

## Inspection and reproducible checks

```powershell
npm run assets:audit
npm run typecheck
npm test
npm run build
npm run dev
```

- Dashboard: http://127.0.0.1:5173/
- Animation and performance inspection: http://127.0.0.1:5173/settings/assets

The inspection page displays every role × direction × idle/walk/sit combination, the unchanged source PNGs, and a real 200-attendee plus 10-staff engine scene. Start the benchmark, pause the separate animation gallery to isolate scene load, expand renderer details and wait for at least 20 seconds with 210 agents shown. The scene records FPS, p95 frame interval, p95 scene-update CPU time, sample duration and visible count. It does not claim measured performance before these values are observed.

本段早期浏览器验证限制已由 2026-11-26 的界面验收补充：实际浏览器已检查原始人物画廊、动态场景与 210 人可见性，未收到素材加载错误。持续性能采样存在明显帧率波动，尚不能给出稳定帧率通过结论；详见 [UI_ACCEPTANCE.md](UI_ACCEPTANCE.md)。自动化检查覆盖全部 77 张原始 PNG 的字节、尺寸、透明背景、动画帧和完整模拟。

For another pack, inspect its real images and animation metadata first, then enter explicit pose arrays, source dimensions, scale and foot anchor. Do not force arbitrary sheets into the old four-frame-row layout. Keep the new pack internally consistent and retain its license beside the original files. See [ASSET_CREDITS.md](ASSET_CREDITS.md).


## 2026-11-26 中文导航接入

素材检查整合至“系统设置 → 人物动画与素材检查”，旧的 `?view=assets` 自动跳转。人物四方向待机/行走/坐姿和岗位标识在画廊中实际显示，模拟中观察到排队、改道和工作人员赴新岗位。新增中文标签仅属于程序界面覆盖层，原 PNG、比例、透明背景与许可文件保持不变。

## Simulation Intelligence 2.0 复核

本阶段保留全部原始素材、清单和许可，增加区域人数、真实事件标记与相机定位覆盖层。82 项回归包含全 PNG 解码/哈希与48项人物动画注册；浏览器实际显示210人且未收到素材加载错误。持续帧率没有通过流畅验收，详见 [本阶段演示与验收](SIMULATION_INTELLIGENCE_DEMO.md)，不沿用瞬时高帧率作为结论。
