import { z } from "zod";
export const ROLES = ["attendee", "staff", "security", "manager"] as const;
export type Role = (typeof ROLES)[number];
export const DIRECTIONS = ["down", "left", "right", "up"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export type Pose = "idle" | "walk" | "sit";
const frames = z.array(z.number().int().min(0)).min(1);
const directions = z.object({
  down: frames,
  left: frames,
  right: frames,
  up: frames,
});
const sheetSchema = z
  .object({
    key: z.string().min(1),
    url: z
      .string()
      .startsWith("/assets/")
      .refine((u) => !u.includes("..")),
    frameWidth: z.number().int().positive(),
    frameHeight: z.number().int().positive(),
    sheetWidth: z.number().int().positive(),
    sheetHeight: z.number().int().positive(),
    columns: z.number().int().positive(),
    rows: z.number().int().positive(),
    scale: z.number().positive(),
    origin: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
    animations: z.object({
      idle: directions,
      walk: directions,
      sit: directions.optional(),
    }),
    frameRates: z.object({
      idle: z.number().positive(),
      walk: z.number().positive(),
      sit: z.number().positive(),
    }),
    badge: z
      .object({
        label: z.string().max(5),
        color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
      })
      .optional(),
    source: z.string(),
    notes: z.string().optional(),
  })
  .superRefine((s, ctx) => {
    if (
      s.sheetWidth !== s.columns * s.frameWidth ||
      s.sheetHeight !== s.rows * s.frameHeight
    )
      ctx.addIssue({
        code: "custom",
        message: "Frame grid must exactly match the original PNG dimensions",
      });
    for (const pose of Object.values(s.animations))
      if (pose)
        for (const sequence of Object.values(pose))
          if (sequence.some((f) => f >= s.columns * s.rows))
            ctx.addIssue({
              code: "custom",
              message: "Animation references an out-of-range frame",
            });
  });
export type CharacterSheet = z.infer<typeof sheetSchema>;
export type SpriteManifest = Partial<Record<Role, CharacterSheet>>;
const rolesSchema = z.object({
  attendee: sheetSchema,
  staff: sheetSchema,
  security: sheetSchema,
  manager: sheetSchema,
});
export const CharacterManifestSchema = z.object({
  version: z.literal(2),
  pack: z.string(),
  style: z.string(),
  license: z.string(),
  credits: z.string(),
  characters: rolesSchema,
});
const legacySheet = z.object({
  key: z.string(),
  url: z.string().startsWith("/assets/"),
  frameWidth: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  framesPerDirection: z.number().int().positive(),
});
const legacySchema = z
  .object({
    attendee: legacySheet.optional(),
    staff: legacySheet.optional(),
    security: legacySheet.optional(),
    manager: legacySheet.optional(),
  })
  .strict();
export function parseCharacterManifest(value: unknown): SpriteManifest {
  if (typeof value === "object" && value !== null && "version" in value)
    return CharacterManifestSchema.parse(value).characters;
  const legacy = legacySchema.parse(value);
  const result: SpriteManifest = {};
  for (const role of ROLES) {
    const s = legacy[role];
    if (!s) continue;
    const idle = {} as Record<Direction, number[]>,
      walk = {} as Record<Direction, number[]>;
    DIRECTIONS.forEach((d, row) => {
      idle[d] = [row * s.framesPerDirection];
      walk[d] = Array.from(
        { length: s.framesPerDirection },
        (_, i) => row * s.framesPerDirection + i,
      );
    });
    result[role] = {
      ...s,
      sheetWidth: s.frameWidth * s.framesPerDirection,
      sheetHeight: s.frameHeight * 4,
      columns: s.framesPerDirection,
      rows: 4,
      scale: 0.85,
      origin: [0.5, 0.8],
      animations: { idle, walk },
      frameRates: { idle: 2, walk: 7, sit: 1 },
      source:
        "Legacy manifest · first-frame idle; author must verify the original layout",
    };
  }
  return result;
}
export const animationKey = (role: Role, pose: Pose, direction: Direction) =>
  `${role}-${pose}-${direction}`;
export function sequenceFor(
  sheet: CharacterSheet,
  pose: Pose,
  direction: Direction,
) {
  return (sheet.animations[pose] ?? sheet.animations.idle)[direction];
}
