import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PNG } from "pngjs";
const root = process.cwd(),
  assetRoot = path.join(root, "public/assets");
function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? files(path.join(dir, e.name))
        : [path.join(dir, e.name)],
    );
}
export function alphaInfo(
  image,
  x = 0,
  y = 0,
  width = image.width,
  height = image.height,
) {
  let transparent = 0,
    partial = 0,
    opaque = 0,
    minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const a = image.data[((y + j) * image.width + x + i) * 4 + 3];
      if (a === 0) transparent++;
      else {
        if (a === 255) opaque++;
        else partial++;
        minX = Math.min(minX, i);
        minY = Math.min(minY, j);
        maxX = Math.max(maxX, i);
        maxY = Math.max(maxY, j);
      }
    }
  return {
    transparent,
    partial,
    opaque,
    bounds:
      maxX < 0
        ? null
        : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
    maxOpaqueY: maxY,
  };
}
export function auditAssets() {
  return files(assetRoot)
    .filter((f) => f.toLowerCase().endsWith(".png"))
    .sort()
    .map((file) => {
      const bytes = fs.readFileSync(file),
        image = PNG.sync.read(bytes),
        relative = path.relative(root, file).replaceAll("\\", "/"),
        match = relative.match(/\/(16|32|48)px\//),
        frameWidth = match ? Number(match[1]) : null;
      const info = {
        file: relative,
        width: image.width,
        height: image.height,
        bitDepth: bytes[24],
        colorType: bytes[25],
        sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
        ...alphaInfo(image),
      };
      if (frameWidth) {
        info.frameWidth = frameWidth;
        info.frameHeight = frameWidth * 2;
        info.columns = image.width / frameWidth;
        info.rows = image.height / (frameWidth * 2);
        info.frames = [];
        for (let row = 0; row < info.rows; row++)
          for (let col = 0; col < info.columns; col++) {
            const data = Buffer.alloc(frameWidth * frameWidth * 2 * 4);
            for (let y = 0; y < frameWidth * 2; y++)
              image.data.copy(
                data,
                y * frameWidth * 4,
                ((row * frameWidth * 2 + y) * image.width + col * frameWidth) *
                  4,
                ((row * frameWidth * 2 + y) * image.width +
                  (col + 1) * frameWidth) *
                  4,
              );
            info.frames.push({
              index: row * info.columns + col,
              sha256: crypto.createHash("sha256").update(data).digest("hex"),
              ...alphaInfo(
                image,
                col * frameWidth,
                row * frameWidth * 2,
                frameWidth,
                frameWidth * 2,
              ),
            });
          }
      }
      return info;
    });
}
function contactSheet(records, name, columns) {
  const cellW = 240,
    cellH = 270,
    out = new PNG({
      width: columns * cellW,
      height: Math.ceil(records.length / columns) * cellH,
    });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const i = (y * out.width + x) * 4,
        c = (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? 53 : 43;
      out.data.set([c, c + 3, c + 5, 255], i);
    }
  records.forEach((r, index) => {
    const src = PNG.sync.read(fs.readFileSync(path.join(root, r.file))),
      scale = Math.min(4, (cellW - 16) / src.width, (cellH - 16) / src.height),
      w = Math.floor(src.width * scale),
      h = Math.floor(src.height * scale),
      ox = (index % columns) * cellW + 8,
      oy = Math.floor(index / columns) * cellH + 8;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const si =
            (Math.floor(y / scale) * src.width + Math.floor(x / scale)) * 4,
          di = ((oy + y) * out.width + ox + x) * 4,
          a = src.data[si + 3] / 255;
        for (let k = 0; k < 3; k++)
          out.data[di + k] = Math.round(
            src.data[si + k] * a + out.data[di + k] * (1 - a),
          );
      }
  });
  fs.writeFileSync(path.join(root, "artifacts", name), PNG.sync.write(out));
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename)
) {
  const records = auditAssets();
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/asset-audit.json",
    JSON.stringify({ generatedAt: new Date().toISOString(), records }, null, 2),
  );
  const characters = records.filter((r) => r.file.includes("/characters/")),
    environment = records.filter((r) => r.file.includes("/environment/"));
  contactSheet(characters, "characters-contact.png", 6);
  contactSheet(environment, "environment-contact.png", 5);
  for (const r of environment)
    console.log(
      JSON.stringify({
        file: r.file,
        width: r.width,
        height: r.height,
        transparent: r.transparent,
        partial: r.partial,
        bounds: r.bounds,
      }),
    );
  const groups = new Map();
  for (const r of characters) {
    const k = `${r.width}x${r.height} / ${r.frameWidth}x${r.frameHeight} / ${r.columns}x${r.rows}`;
    groups.set(k, (groups.get(k) || 0) + 1);
  }
  console.log(
    JSON.stringify({
      pngs: records.length,
      characterPngs: characters.length,
      environmentPngs: environment.length,
      groups: Object.fromEntries(groups),
      human48: characters
        .filter(
          (r) =>
            r.file.includes("/characters/noshadow/48px/") &&
            !r.file.includes("pet_"),
        )
        .map((r) => ({
          file: r.file,
          bounds: r.bounds,
          frames: r.frames.map((f) => ({
            index: f.index,
            bounds: f.bounds,
            maxY: f.maxOpaqueY,
          })),
        })),
    }),
  );
}
