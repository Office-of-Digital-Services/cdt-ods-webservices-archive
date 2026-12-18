import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { convertGallery } from "../gallery-webp.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "gallery-webp-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const images = join(root, "src/images/web-ready");
  const data = join(root, "pages/_data/galleryPhotos.json");
  await mkdir(images, { recursive: true });
  await mkdir(join(root, "pages/_data"), { recursive: true });
  const jpeg = await sharp({
    create: { width: 320, height: 180, channels: 3, background: "#345678" }
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  await writeFile(join(images, "photo.jpg"), jpeg);
  return { root, images, data, jpeg };
}

test("converts with orientation, preserves descriptions and existing WebPs, and repeats safely", async t => {
  const { root, images, data, jpeg } = await fixture(t);
  const existing = await sharp(jpeg).webp().toBuffer();
  await writeFile(join(images, "photo.webp"), existing);
  const photos = [
    { name: "photo.jpg", alt: "Portrait", extra: "preserved" },
    { name: "photo.webp", alt: "Existing WebP" }
  ];
  await writeFile(data, JSON.stringify(photos));
  await convertGallery(root);
  const updated = await readFile(data, "utf8");
  assert.deepEqual(JSON.parse(updated), [
    { ...photos[0], name: "photo.jpg.webp" },
    photos[1]
  ]);
  const output = await readFile(join(images, "photo.jpg.webp"));
  assert.ok(output.length < jpeg.length);
  const decoded = await sharp(output)
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(decoded.info.width, 180);
  assert.equal(decoded.info.height, 320);
  assert.deepEqual(await readFile(join(images, "photo.webp")), existing);
  assert.deepEqual(await readFile(join(images, "photo.jpg")), jpeg);
  await convertGallery(root);
  assert.equal(await readFile(data, "utf8"), updated);
});

test("refuses conflicting output without changing gallery data or originals", async t => {
  const { root, images, data, jpeg } = await fixture(t);
  const original = '[{"name":"photo.jpg","alt":"Portrait"}]';
  await writeFile(data, original);
  await writeFile(join(images, "photo.jpg.webp"), "existing content");
  await assert.rejects(convertGallery(root), /Refusing to overwrite/);
  assert.equal(await readFile(data, "utf8"), original);
  assert.equal(
    await readFile(join(images, "photo.jpg.webp"), "utf8"),
    "existing content"
  );
  assert.deepEqual(await readFile(join(images, "photo.jpg")), jpeg);
});

test("reports missing originals without changing references", async t => {
  const { root, data } = await fixture(t);
  const original = '[{"name":"missing.jpg","alt":"Missing"}]';
  await writeFile(data, original);
  await assert.rejects(convertGallery(root), /ENOENT/);
  assert.equal(await readFile(data, "utf8"), original);
});
