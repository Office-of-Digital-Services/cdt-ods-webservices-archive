import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import nunjucks from "nunjucks";

const page = await readFile(new URL("../pages/newsom-gallery.html", import.meta.url), "utf8");
const start = page.indexOf("          function initGalleryFilters(");
const end = page.indexOf("          // Enhanced lightbox functions", start);
assert.ok(start !== -1 && end !== -1, "Gallery filtering function not found");
const script = page.slice(start, end);

function control(category) {
  const attributes = {};
  const classes = new Set();
  return {
    dataset: { category },
    attributes,
    classes,
    classList: {
      toggle(name, active) {
        if (active) classes.add(name);
        else classes.delete(name);
      }
    },
    setAttribute(name, value) { attributes[name] = value; },
    addEventListener(name, callback) { this[name] = callback; }
  };
}

test("gallery template renders escaped categories and descriptions", () => {
  const start = page.indexOf("          {% set photos = galleryPhotos %}");
  const end = page.indexOf("        <!-- Lightbox -->", start);
  assert.ok(start !== -1 && end !== -1);
  const html = nunjucks.renderString(page.slice(start, end), {
    galleryPhotos: [{ name: "photo.jpg", alt: 'A "quoted" description', category: "First Partner" }]
  });
  assert.match(html, /data-category="First Partner"/);
  assert.match(html, /alt="A &quot;quoted&quot; description"/);
});

test("category and case-insensitive description search work together", () => {
  const search = {
    value: "",
    addEventListener(name, callback) { this[name] = callback; }
  };
  const buttons = ["all", "Governor", "First Partner", "Misc"].map(control);
  const items = [
    { category: "Governor", alt: "Governor Newsom speaks at a school" },
    { category: "First Partner", alt: "First Partner visits a school" },
    { category: "Misc", alt: "A landscape" }
  ].map(({ category, alt }) => ({
    dataset: { category },
    hidden: false,
    querySelector: () => ({ alt })
  }));
  const document = {
    querySelector: () => search,
    querySelectorAll: () => buttons
  };
  const context = { document };
  runInNewContext(script, context);
  context.initGalleryFilters(items);
  const visible = () => items.map(item => !item.hidden);

  buttons[1].click();
  assert.deepEqual(visible(), [true, false, false]);
  assert.equal(buttons[1].attributes["aria-pressed"], "true");
  assert.equal(buttons[0].attributes["aria-pressed"], "false");
  assert.ok(buttons[1].classes.has("active"));
  search.value = "  SCHOOL  ";
  search.input();
  assert.deepEqual(visible(), [true, false, false]);
  buttons[2].click();
  assert.deepEqual(visible(), [false, true, false]);
  buttons[3].click();
  assert.deepEqual(visible(), [false, false, false]);
  search.value = "";
  search.input();
  assert.deepEqual(visible(), [false, false, true]);
  buttons[0].click();
  assert.deepEqual(visible(), [true, true, true]);
  search.value = "newsom";
  search.input();
  assert.deepEqual(visible(), [true, false, false]);
});
