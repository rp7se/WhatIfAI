import { zh } from "../../i18n/zh";
import Phaser from "phaser";
import { SpriteAdapter } from "../sprites/SpriteAdapter";
import {
  ROLES,
  DIRECTIONS,
  animationKey,
  type SpriteManifest,
} from "../sprites/CharacterManifest";
export class AnimationReviewScene extends Phaser.Scene {
  private manifest: SpriteManifest;
  private paused: () => boolean;
  private onError: (message: string) => void;
  constructor(
    manifest: SpriteManifest,
    paused: () => boolean,
    onError: (message: string) => void,
  ) {
    super("animation-review");
    this.manifest = manifest;
    this.paused = paused;
    this.onError = onError;
  }
  preload() {
    this.load.on("loaderror", (file: Phaser.Loader.File) =>
      this.onError(`Gallery asset failed: ${file.key}`),
    );
    SpriteAdapter.preload(this, this.manifest);
  }
  create() {
    SpriteAdapter.create(this, this.manifest, this.onError);
    const g = this.add.graphics();
    for (let row = 0; row < 4; row++) {
      g.fillStyle(row % 2 ? 0x22332e : 0x1c2a29);
      g.fillRect(0, row * 148, 1000, 148);
      this.add.text(12, row * 148 + 13, zh.canvas.roles[ROLES[row]], {
        fontSize: 14,
        color: "#c8e5b1",
      });
      for (let column = 0; column < 4; column++) {
        const role = ROLES[row],
          direction = DIRECTIONS[column],
          x = 130 + column * 220;
        this.add.text(x, row * 148 + 10, zh.canvas.directions[direction], {
          fontSize: 12,
          color: "#a5bfaf",
        });
        (["idle", "walk", "sit"] as const).forEach((pose, index) => {
          const px = x + index * 65,
            sprite = this.add.sprite(
              px + 15,
              row * 148 + 115,
              SpriteAdapter.texture(role, this.manifest),
            );
          SpriteAdapter.configure(sprite, role, this.manifest);
          sprite.setScale(0.7);
          sprite.play(animationKey(role, pose, direction));
          this.add.text(px, row * 148 + 126, zh.canvas.poses[pose], {
            fontSize: 11,
            color: "#9bb3a6",
          });
          const badge = this.manifest[role]?.badge;
          if (badge)
            this.add
              .text(px + 15, row * 148 + 50, zh.canvas.badges[role], {
                fontSize: 8,
                color: badge.color,
              })
              .setOrigin(0.5, 1);
        });
      }
    }
  }
  update() {
    for (const child of this.children.list) {
      if (child instanceof Phaser.GameObjects.Sprite) {
        if (this.paused()) child.anims.pause();
        else if (child.anims.isPaused) child.anims.resume();
      }
    }
  }
}
