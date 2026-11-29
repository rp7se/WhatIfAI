import type Phaser from "phaser";
import {
  ROLES,
  DIRECTIONS,
  animationKey,
  sequenceFor,
  type CharacterSheet,
  type Direction,
  type Pose,
  type Role,
  type SpriteManifest,
} from "./CharacterManifest";
export { ROLES, DIRECTIONS } from "./CharacterManifest";
export type { Role, Direction, SpriteManifest } from "./CharacterManifest";
const palette: Record<Role, string> = {
  attendee: "#98bdb2",
  staff: "#bce790",
  security: "#81a9e3",
  manager: "#edb477",
};
/** Explicit per-pose frame lists; original PNGs and alpha are never rewritten. */
export class SpriteAdapter {
  static preload(scene: Phaser.Scene, manifest: SpriteManifest = {}) {
    const loaded = new Set<string>();
    for (const role of ROLES) {
      const s = manifest[role];
      if (s && !loaded.has(s.key)) {
        loaded.add(s.key);
        scene.load.spritesheet(s.key, s.url, {
          frameWidth: s.frameWidth,
          frameHeight: s.frameHeight,
        });
      }
    }
  }
  static create(
    scene: Phaser.Scene,
    manifest: SpriteManifest = {},
    report: (message: string) => void = () => {},
  ) {
    const imported = Object.values(manifest);
    const bad = imported.filter(
      (s) =>
        !scene.textures.exists(s.key) ||
        scene.textures.get(s.key).getSourceImage().width !== s.sheetWidth ||
        scene.textures.get(s.key).getSourceImage().height !== s.sheetHeight,
    );
    if (bad.length) {
      report(
        `Character pack failed validation (${[...new Set(bad.map((s) => s.key))].join(", ")}). All roles use clearly labeled program-generated fallback art.`,
      );
      for (const role of ROLES) delete manifest[role];
    }
    for (const role of ROLES) {
      const sheet = manifest[role] ?? this.createFallback(scene, role);
      for (const pose of ["idle", "walk", "sit"] as const)
        for (const direction of DIRECTIONS) {
          const key = animationKey(role, pose, direction);
          if (scene.anims.exists(key)) scene.anims.remove(key);
          scene.anims.create({
            key,
            frames: sequenceFor(sheet, pose, direction).map((frame) => ({
              key: sheet.key,
              frame,
            })),
            frameRate: sheet.frameRates[pose],
            repeat: -1,
          });
        }
    }
  }
  private static createFallback(
    scene: Phaser.Scene,
    role: Role,
  ): CharacterSheet {
    const key = `person-${role}`,
      frames = 4;
    if (!scene.textures.exists(key)) {
      const canvas = document.createElement("canvas");
      canvas.width = 80;
      canvas.height = 112;
      const c = canvas.getContext("2d")!;
      for (let row = 0; row < 4; row++)
        for (let f = 0; f < frames; f++) {
          const x = f * 20,
            y = row * 28,
            swing = f === 1 ? -2 : f === 3 ? 2 : 0;
          c.fillStyle = "rgba(0,0,0,0.24)";
          c.beginPath();
          c.ellipse(x + 10, y + 25, 7, 2, 0, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#27343d";
          c.fillRect(x + 5, y + 18 + swing, 4, 6);
          c.fillRect(x + 11, y + 18 - swing, 4, 6);
          c.fillStyle = palette[role];
          c.fillRect(x + 5, y + 10, 10, 10);
          c.fillStyle = "#dcb99b";
          c.fillRect(x + 2, y + 11 - swing, 3, 8);
          c.fillRect(x + 15, y + 11 + swing, 3, 8);
          c.fillRect(x + 6, y + 3, 8, 8);
          c.fillStyle = role === "security" ? "#244c78" : "#3b302c";
          c.fillRect(x + 5, y + 2, 10, 4);
          if (row !== 3) {
            c.fillStyle = "#26302e";
            c.fillRect(x + (row === 1 ? 6 : row === 2 ? 12 : 7), y + 7, 2, 1);
            if (row === 0) c.fillRect(x + 11, y + 7, 2, 1);
          }
          if (role !== "attendee") {
            c.fillStyle = "#f5f4da";
            c.fillRect(x + 8, y + 12, 4, 4);
          }
        }
      const texture = scene.textures.addCanvas(key, canvas)!;
      for (let row = 0; row < 4; row++)
        for (let f = 0; f < frames; f++)
          texture.add(row * frames + f, 0, f * 20, row * 28, 20, 28);
    }
    const idle = {} as Record<Direction, number[]>,
      walk = {} as Record<Direction, number[]>;
    DIRECTIONS.forEach((d, row) => {
      idle[d] = [row * frames];
      walk[d] = Array.from({ length: frames }, (_, i) => row * frames + i);
    });
    return {
      key,
      url: "/assets/program-generated",
      frameWidth: 20,
      frameHeight: 28,
      sheetWidth: 80,
      sheetHeight: 112,
      columns: 4,
      rows: 4,
      scale: 0.85,
      origin: [0.5, 0.8],
      animations: { idle, walk },
      frameRates: { idle: 2, walk: 7, sit: 1 },
      source: "Program-generated fallback; no imported animation is claimed",
    };
  }
  static texture(role: Role, manifest: SpriteManifest = {}) {
    return manifest[role]?.key ?? `person-${role}`;
  }
  static configure(
    sprite: Phaser.GameObjects.Sprite,
    role: Role,
    manifest: SpriteManifest = {},
  ) {
    const s = manifest[role];
    sprite.setOrigin(...(s?.origin ?? [0.5, 0.8]));
    sprite.setScale(s?.scale ?? 0.85);
  }
  static pose(
    sprite: Phaser.GameObjects.Sprite,
    role: Role,
    pose: Pose,
    direction: Direction,
    frozen = false,
  ) {
    const key = animationKey(role, pose, direction);
    if(sprite.anims.currentAnim?.key!==key) sprite.play(key, true);
    if (frozen && !sprite.anims.isPaused) sprite.anims.pause();
    else if (!frozen && sprite.anims.isPaused) sprite.anims.resume();
  }
}
