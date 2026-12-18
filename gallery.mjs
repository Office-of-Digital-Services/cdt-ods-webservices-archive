import { readdir, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const imagesDir = join(root, "src/images/web-ready");
const dataFile = join(root, "pages/_data/galleryPhotos.json");
const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);

async function main() {
  const original = await readFile(dataFile, "utf8");
  const photos = JSON.parse(original);
  if (!Array.isArray(photos) || photos.some(photo =>
    !photo || typeof photo.name !== "string" || typeof photo.alt !== "string"
  )) {
    throw new Error("Gallery data must be an array of objects with name and alt strings.");
  }

  const names = new Set(photos.map(photo => photo.name));
  if (names.size !== photos.length) {
    throw new Error("Gallery data contains duplicate photo names.");
  }

  const entries = await readdir(imagesDir, { withFileTypes: true });
  const newNames = entries
    .filter(entry => entry.isFile() && !entry.name.startsWith(".") &&
      imageExtensions.has(extname(entry.name).toLowerCase()) && !names.has(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  if (newNames.length === 0) {
    console.log("No new gallery photos found.");
    return;
  }

  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const lines = input[Symbol.asyncIterator]();
  try {
    for (const name of newNames) {
      let alt = "";
      while (!alt) {
        process.stdout.write(`Alt description for ${name}: `);
        const line = await lines.next();
        if (line.done) {
          throw new Error("Input ended before all descriptions were provided; gallery data was not changed.");
        }
        alt = line.value.trim();
        if (!alt) console.log("A description is required.");
      }
      photos.push({ name, alt });
    }
  } finally {
    input.close();
  }

  if (await readFile(dataFile, "utf8") !== original) {
    throw new Error("Gallery data changed while descriptions were entered; no changes were written.");
  }
  await writeFile(dataFile, JSON.stringify(photos, null, 2) + "\n");
  console.log(`Added ${newNames.length} photo${newNames.length === 1 ? "" : "s"} to the gallery data.`);
}

main().catch(error => {
  console.error("Gallery update failed:", error.message);
  process.exitCode = 1;
});
