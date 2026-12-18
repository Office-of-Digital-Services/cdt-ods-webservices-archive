import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export async function convertGallery(
  root = dirname(fileURLToPath(import.meta.url))
) {
  const dataFile = join(root, "pages/_data/galleryPhotos.json");
  const imagesDir = join(root, "src/images/web-ready");
  const original = await readFile(dataFile, "utf8");
  const photos = JSON.parse(original);
  if (
    !Array.isArray(photos) ||
    photos.some(
      photo =>
        !photo ||
        typeof photo.name !== "string" ||
        !photo.name ||
        basename(photo.name) !== photo.name ||
        typeof photo.alt !== "string"
    )
  ) {
    throw new Error(
      "Gallery data must contain image filenames and alt strings."
    );
  }
  const names = new Set(photos.map(photo => photo.name));
  if (names.size !== photos.length) {
    throw new Error("Gallery data contains duplicate photo names.");
  }

  let converted = 0;
  for (const photo of photos) {
    const source = await readFile(join(imagesDir, photo.name));
    if (
      ![".jpg", ".jpeg", ".png"].includes(extname(photo.name).toLowerCase())
    ) {
      continue;
    }
    const name = `${photo.name}.webp`;
    if (names.has(name)) {
      throw new Error(`Gallery already contains the target filename: ${name}`);
    }
    const metadata = await sharp(source).metadata();
    if ((metadata.pages ?? 1) !== 1) {
      throw new Error(`Animated images are not supported: ${photo.name}`);
    }
    const { data, info } = await sharp(source)
      .rotate()
      .webp({
        quality: 50,
        effort: 6,
        alphaQuality: 50,
        lossless: false,
        nearLossless: false,
        smartSubsample: false,
        force: true
      })
      .toBuffer({ resolveWithObject: true });
    const swapped = [5, 6, 7, 8].includes(metadata.orientation);
    const width = swapped ? metadata.height : metadata.width;
    const height = swapped ? metadata.width : metadata.height;
    const decoded = await sharp(data)
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (
      info.width !== width ||
      info.height !== height ||
      decoded.info.width !== width ||
      decoded.info.height !== height
    ) {
      throw new Error(`WebP dimensions changed unexpectedly: ${photo.name}`);
    }
    if (data.length >= source.length) {
      console.log(`Keeping ${photo.name}: WebP is not smaller.`);
      continue;
    }
    const target = join(imagesDir, name);
    try {
      await writeFile(target, data, { flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (!(await readFile(target)).equals(data)) {
        throw new Error(
          `Refusing to overwrite a different existing WebP: ${name}`
        );
      }
    }
    photo.name = name;
    names.add(name);
    converted++;
  }

  if ((await readFile(dataFile, "utf8")) !== original) {
    throw new Error(
      "Gallery data changed during conversion; references were not written."
    );
  }
  if (converted) {
    await writeFile(dataFile, JSON.stringify(photos, null, 2) + "\n");
  }
  console.log(
    `Converted ${converted} gallery photos. Originals retained for review.`
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  convertGallery().catch(error => {
    console.error("Gallery WebP conversion failed:", error.message);
    process.exitCode = 1;
  });
}
