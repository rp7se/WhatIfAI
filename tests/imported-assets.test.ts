import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PNG } from "pngjs";
import {
  CharacterManifestSchema,
  parseCharacterManifest,
  ROLES,
  DIRECTIONS,
  sequenceFor,
} from "../src/game/sprites/CharacterManifest";
import { SpriteAdapter } from "../src/game/sprites/SpriteAdapter";
import { EnvironmentManifestSchema } from "../src/game/maps/EnvironmentAdapter";
import { RendererMeter } from "../src/game/scenes/RendererStats";
const raw = JSON.parse(
  fs.readFileSync("public/assets/characters/manifest.json", "utf8"),
);
const manifest = CharacterManifestSchema.parse(raw),
  roles = manifest.characters;
const sourcePath = (url: string) => path.join("public", url);
describe("imported source artwork", () => {
  it("decodes every original PNG and preserves the audited source hashes", () => {
    const audit = JSON.parse(
      fs.readFileSync("docs/ASSET_AUDIT.json", "utf8"),
    ) as {
      records: {
        file: string;
        width: number;
        height: number;
        sha256: string;
      }[];
    };
    expect(audit.records).toHaveLength(77);
    for (const r of audit.records) {
      const bytes = fs.readFileSync(r.file),
        png = PNG.sync.read(bytes);
      expect(png.width).toBe(r.width);
      expect(png.height).toBe(r.height);
      expect(crypto.createHash("sha256").update(bytes).digest("hex")).toBe(
        r.sha256,
      );
    }
  });
  it("uses real 48 by 96 transparent sheets without changing aspect ratio", () => {
    for (const role of ROLES) {
      const sheet = roles[role],
        image = PNG.sync.read(fs.readFileSync(sourcePath(sheet.url)));
      expect(image.width).toBe(336);
      expect(image.height).toBe(384);
      expect(sheet.frameWidth).toBe(48);
      expect(sheet.frameHeight).toBe(96);
      expect(sheet.frameWidth * sheet.scale).toBe(20);
      expect(sheet.frameHeight * sheet.scale).toBe(40);
      expect(
        image.data.some((_, i) => i % 4 === 3 && image.data[i] === 0),
      ).toBe(true);
      expect(
        image.data.some((_, i) => i % 4 === 3 && image.data[i] === 255),
      ).toBe(true);
    }
  });
  it("matches all original Godot animation frame sequences and playback rates", () => {
    for (const role of ROLES) {
      const sheet = roles[role],
        godot = sourcePath(
          sheet.url
            .replace("/characters/noshadow/", "/godot/noshadow/")
            .replace(".png", ".tres"),
        );
      const text = fs.readFileSync(godot, "utf8");
      const animations = [
        ...text.matchAll(
          /"frames": \[([\s\S]*?)\],\s*"loop": true,\s*"name": &"([^\"]+)",\s*"speed": ([0-9.]+)/g,
        ),
      ];
      expect(animations).toHaveLength(12);
      for (const [, frames, name, speed] of animations) {
        const [pose, direction] = name.split("_");
        const actual = [...frames.matchAll(/AtlasTexture_(\d+)/g)].map(
          (m) => Number(m[1]) - 1,
        );
        expect(
          sequenceFor(
            sheet,
            pose as "idle" | "walk" | "sit",
            direction as (typeof DIRECTIONS)[number],
          ),
        ).toEqual(actual);
        expect(sheet.frameRates[pose as "idle" | "walk" | "sit"]).toBe(
          Number(speed),
        );
      }
    }
  });
  it("separates idle and queue poses from walk frames and the final sit column", () => {
    for (const sheet of Object.values(roles))
      for (const d of DIRECTIONS) {
        expect(sheet.animations.idle[d]).toHaveLength(2);
        expect(sheet.animations.walk[d]).toHaveLength(4);
        expect(sheet.animations.sit![d]).toHaveLength(1);
        expect(
          sheet.animations.walk[d].every((f) => f % 7 >= 2 && f % 7 <= 5),
        ).toBe(true);
        expect(sheet.animations.idle[d].every((f) => f % 7 <= 1)).toBe(true);
      }
  });
  it("gives each simulated role a distinct visible appearance without inventing source characters", () => {
    expect(
      new Set(
        Object.values(roles).map((s) => s.url + ":" + (s.badge?.label ?? "")),
      ).size,
    ).toBe(4);
    expect(roles.manager.url).toBe(roles.staff.url);
    expect(roles.security.source).toContain("firefighter");
    expect(roles.manager.source).toContain("not a fourth");
    expect(fs.existsSync(sourcePath(manifest.license))).toBe(true);
  });
  it("verifies all 28 individual environment pieces against PNG dimensions", () => {
    const environment = EnvironmentManifestSchema.parse(
      JSON.parse(
        fs.readFileSync("public/assets/environment/manifest.json", "utf8"),
      ),
    );
    expect(environment.assets).toHaveLength(28);
    expect(fs.existsSync(sourcePath(environment.license))).toBe(true);
    for (const a of environment.assets) {
      const p = PNG.sync.read(fs.readFileSync(sourcePath(a.url)));
      expect([p.width, p.height]).toEqual([a.width, a.height]);
    }
  });
  it("rejects a guessed grid and animation indices outside the PNG", () => {
    const invalid = structuredClone(raw);
    invalid.characters.attendee.columns = 8;
    expect(CharacterManifestSchema.safeParse(invalid).success).toBe(false);
    invalid.characters.attendee.columns = 7;
    invalid.characters.attendee.animations.walk.up = [28];
    expect(CharacterManifestSchema.safeParse(invalid).success).toBe(false);
  });
  it("retains legacy manifest support and an explicit empty fallback", () => {
    expect(parseCharacterManifest({})).toEqual({});
    const m = parseCharacterManifest({
      attendee: {
        key: "legacy",
        url: "/assets/legacy.png",
        frameWidth: 20,
        frameHeight: 28,
        framesPerDirection: 4,
      },
    });
    expect(m.attendee?.animations.walk.up).toEqual([12, 13, 14, 15]);
    expect(m.attendee?.animations.idle.up).toEqual([12]);
  });
  it("registers all 48 role/direction/pose animations and uploads each source sheet only once", () => {
    const loader = vi.fn(),
      created: Record<string, unknown>[] = [];
    const mock = {
      load: { spritesheet: loader },
      textures: {
        exists: () => true,
        get: () => ({ getSourceImage: () => ({ width: 336, height: 384 }) }),
      },
      anims: {
        exists: () => false,
        create: (config: Record<string, unknown>) => created.push(config),
      },
    };
    SpriteAdapter.preload(mock as never, roles);
    SpriteAdapter.create(mock as never, roles);
    expect(loader).toHaveBeenCalledTimes(3);
    expect(created).toHaveLength(48);
    for (const role of ROLES)
      for (const direction of DIRECTIONS)
        for (const pose of ["idle", "walk", "sit"] as const) {
          const entry = created.find(
            (x) => x.key === `${role}-${pose}-${direction}`,
          );
          expect(entry?.frames).toEqual(
            sequenceFor(roles[role], pose, direction).map((frame) => ({
              key: roles[role].key,
              frame,
            })),
          );
        }
  });
  it("uses a single uniform scale and changes direction/state through the adapter", () => {
    const sprite = {
      setOrigin: vi.fn(),
      setScale: vi.fn(),
      play: vi.fn(),
      anims: { isPaused: false, pause: vi.fn(), resume: vi.fn() },
    };
    SpriteAdapter.configure(sprite as never, "staff", roles);
    expect(sprite.setScale).toHaveBeenCalledWith(5 / 12);
    expect(sprite.setOrigin).toHaveBeenCalledWith(0.5, 1);
    SpriteAdapter.pose(sprite as never, "staff", "walk", "left");
    SpriteAdapter.pose(sprite as never, "staff", "idle", "up", true);
    expect(sprite.play.mock.calls.map((c) => c[0])).toEqual([
      "staff-walk-left",
      "staff-idle-up",
    ]);
    expect(sprite.anims.pause).toHaveBeenCalledOnce();
  });
  it("measures actual frame intervals without discarding a slow interval when playback pauses", () => {
    const meter = new RendererMeter();
    let stats = null;
    for (let i = 1; i <= 1500; i++)
      stats = meter.sample(i * (1000 / 60), 2, 210, 30, "running") ?? stats;
    expect(stats?.fps).toBeCloseTo(60, 0);
    expect(stats?.minVisibleAgents).toBe(210);
    expect(stats?.sampleSeconds).toBeGreaterThan(20);
    const paused=meter.sample(26000, 2, 210, 0, "paused");
    expect(paused?.sampleSeconds).toBeGreaterThan(25);
    expect(paused?.fps).toBeLessThan(60);
    expect(meter.sample(27000,2,100,0,'paused')).toBeNull();
  });
  it('keeps an already paused offscreen animation paused until rendering resumes',()=>{
    const sprite={play:vi.fn(),anims:{currentAnim:{key:'attendee-idle-down'},isPaused:true,pause:vi.fn(),resume:vi.fn()}};
    SpriteAdapter.pose(sprite as never,'attendee','idle','down',true);
    expect(sprite.anims.resume).not.toHaveBeenCalled();
    SpriteAdapter.pose(sprite as never,'attendee','idle','down',false);
    expect(sprite.anims.resume).toHaveBeenCalledOnce();
  });
});
