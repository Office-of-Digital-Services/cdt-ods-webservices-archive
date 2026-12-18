import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "gallery-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "pages/_data"), { recursive: true });
  await mkdir(join(root, "src/images/web-ready"), { recursive: true });
  await copyFile(fileURLToPath(new URL("../gallery.mjs", import.meta.url)), join(root, "gallery.mjs"));
  return {
    root,
    data: join(root, "pages/_data/galleryPhotos.json"),
    images: join(root, "src/images/web-ready")
  };
}

function run(root, input = "") {
  return spawnSync(process.execPath, [join(root, "gallery.mjs")], {
    cwd: tmpdir(),
    encoding: "utf8",
    input
  });
}

test("adds only new photos with supplied descriptions and is repeatable", async t => {
  const { root, data, images } = await fixture(t);
  const existing = [{ name: "existing.jpg", alt: "Existing description", extra: "kept" }];
  await writeFile(data, JSON.stringify(existing));
  for (const name of ["existing.jpg", "new2.jpg", "new10.WEBP", "notes.txt", ".hidden.jpg"]) {
    await writeFile(join(images, name), "");
  }
  await mkdir(join(images, "folder.png"));

  const result = run(root, "\nSecond photo\nTenth photo\n");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /A description is required/);
  assert.deepEqual(JSON.parse(await readFile(data, "utf8")), [
    ...existing,
    { name: "new2.jpg", alt: "Second photo" },
    { name: "new10.WEBP", alt: "Tenth photo" }
  ]);
  const before = await readFile(data, "utf8");
  assert.match(execFileSync(process.execPath, [join(root, "gallery.mjs")], { encoding: "utf8" }), /No new gallery photos/);
  assert.equal(await readFile(data, "utf8"), before);
});

test("does not write partial updates when input ends", async t => {
  const { root, data, images } = await fixture(t);
  const original = '[{"name":"existing.jpg","alt":"Existing"}]';
  await writeFile(data, original);
  await writeFile(join(images, "new1.jpg"), "");
  await writeFile(join(images, "new2.jpg"), "");
  const result = run(root, "One description\n");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Input ended/);
  assert.equal(await readFile(data, "utf8"), original);
});

test("rejects malformed or duplicate gallery data", async t => {
  const { root, data } = await fixture(t);
  for (const original of ["{", '[{"name":"same.jpg","alt":"One"},{"name":"same.jpg","alt":"Two"}]']) {
    await writeFile(data, original);
    const result = run(root);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Gallery update failed/);
    assert.equal(await readFile(data, "utf8"), original);
  }
});
