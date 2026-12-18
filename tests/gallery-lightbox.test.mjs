import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const page = await readFile(
  new URL("../pages/newsom-gallery.html", import.meta.url),
  "utf8"
);
const start = page.indexOf("          async function updateImageInfo()");
const end = page.indexOf("          function rotateImage()", start);
assert.ok(
  start !== -1 && end !== -1,
  "Lightbox image information functions not found"
);
const script = page.slice(start, end);

function lightbox(fetch) {
  const size = { textContent: "" };
  const resolution = { textContent: "" };
  const context = {
    fetch,
    Image: class {},
    console: { warn() {} },
    lightboxImg: { src: "/first.webp" },
    lightboxInfo: {
      querySelector: selector =>
        selector === ".image-size" ? size : resolution
    },
    imageInfoRequest: 0
  };
  runInNewContext(script, context);
  return { context, size };
}

test("shows image byte size when the response has no Content-Length", async () => {
  const { context, size } = lightbox(async (src, options) => {
    assert.equal(src, "/first.webp");
    assert.equal(options?.method ?? "GET", "GET");
    return new Response(new Uint8Array(2048));
  });
  await context.updateImageInfo();
  assert.equal(size.textContent, "Size: 2 KB");
});

test("shows unavailable when the image request fails", async () => {
  const { context, size } = lightbox(
    async () => new Response(null, { status: 404 })
  );
  await context.updateImageInfo();
  assert.equal(size.textContent, "Size: unavailable");
});

test("an older image request cannot overwrite the current image size", async () => {
  let finishFirst;
  const { context, size } = lightbox(src => {
    if (src === "/first.webp") {
      return new Promise(resolve => {
        finishFirst = resolve;
      });
    }
    return Promise.resolve(new Response(new Uint8Array(4096)));
  });
  const first = context.updateImageInfo();
  context.lightboxImg.src = "/second.webp";
  await context.updateImageInfo();
  finishFirst(new Response(new Uint8Array(1024)));
  await first;
  assert.equal(size.textContent, "Size: 4 KB");
});
