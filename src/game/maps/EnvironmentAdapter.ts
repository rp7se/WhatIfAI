import type Phaser from "phaser";
import { z } from "zod";
export const EnvironmentManifestSchema = z.object({
  version: z.literal(1),
  pack: z.string(),
  license: z.string(),
  credits: z.string(),
  baseTileSize: z.literal(16),
  assets: z
    .array(
      z.object({
        id: z.string(),
        url: z
          .string()
          .startsWith("/assets/")
          .refine((u) => !u.includes("..")),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        kind: z.enum(["tile", "object"]),
      }),
    )
    .min(1),
});
export type EnvironmentManifest = z.infer<typeof EnvironmentManifestSchema>;
export class EnvironmentAdapter {
  static preload(scene: Phaser.Scene, manifest?: EnvironmentManifest) {
    for (const asset of manifest?.assets ?? [])
      scene.load.image(`office-${asset.id}`, asset.url);
  }
  static valid(scene: Phaser.Scene, manifest?: EnvironmentManifest) {
    return Boolean(
      manifest &&
      manifest.assets.every((a) => {
        if (!scene.textures.exists(`office-${a.id}`)) return false;
        const image = scene.textures.get(`office-${a.id}`).getSourceImage();
        return image.width === a.width && image.height === a.height;
      }),
    );
  }
  static image(
    scene: Phaser.Scene,
    id: string,
    x: number,
    footY: number,
    scale = 1.25,
    depth = footY,
  ) {
    return scene.add
      .image(x, footY, `office-${id}`)
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setDepth(depth);
  }
}
