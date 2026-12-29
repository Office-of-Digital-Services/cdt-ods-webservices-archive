import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import nunjucks from "nunjucks";

test("builds the news page with shared navigation and preserves its HTML and CSS", async t => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const output = await mkdtemp(join(tmpdir(), "newsom-news-test-"));
  t.after(() => rm(output, { recursive: true, force: true }));

  execFileSync(process.execPath, [
    join(root, "node_modules/@11ty/eleventy/cmd.cjs"),
    "--input=pages/newsom-news.html",
    `--output=${output}`
  ], { cwd: root });

  const source = await readFile(join(root, "pages/newsom-news.html"), "utf8");
  const rendered = await readFile(join(output, "newsom-news.html"), "utf8");
  let expected = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  expected = expected.replace(/{% (?:endraw|raw) %}/g, "");
  for (const name of ["note-header", "header", "news-gallery", "footer"]) {
    const directive = `{% include "newsom/${name}.html" %}`;
    assert.ok(expected.includes(directive));
    const include = await readFile(join(root, `pages/_includes/newsom/${name}.html`), "utf8");
    expected = expected.replace(directive, include);
  }
  assert.equal(rendered.trim(), expected.trim());
  assert.match(rendered, /<main class="main-primary">/);
  assert.match(rendered, /<header class="gov-header">/);
  assert.match(rendered, /<footer class="gov-footer">/);
  assert.match(rendered, /<section class="news-gallery"/);
  assert.ok(rendered.indexOf('<section class="news-gallery"') < rendered.indexOf('<footer class="gov-footer">'));
});

test("the banner still renders the shared gallery", () => {
  const includes = fileURLToPath(new URL("../pages/_includes", import.meta.url));
  const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(includes));
  const rendered = env.render("newsom/news-banner.html");
  assert.equal((rendered.match(/class="news-gallery__slide"/g) || []).length, 5);
  assert.match(rendered, /href="\/newsom-gallery\.html"/);
});

test("carousel controls select photos and update the current indicator", async () => {
  const include = await readFile(new URL("../pages/_includes/newsom/news-gallery.html", import.meta.url), "utf8");
  const script = include.match(/<script>([\s\S]*?)<\/script>/)[1];
  const controls = { hidden: true, buttons: [], appendChild(button) { this.buttons.push(button); } };
  const track = {
    clientWidth: 1000,
    offsetLeft: 0,
    scrollLeft: 0,
    addEventListener(name, callback) { this[name] = callback; },
    getBoundingClientRect() { return { left: 0 }; },
    scrollTo({ left }) { this.scrollLeft = left; this.scroll?.(); },
    querySelectorAll() { return slides; }
  };
  const slides = Array.from({ length: 5 }, (_, i) => {
    const classes = new Set();
    return {
      clientWidth: 710,
      offsetLeft: 145 + i * 750,
      classList: {
        toggle(name, active) { active ? classes.add(name) : classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      getBoundingClientRect() { return { left: this.offsetLeft - track.scrollLeft }; },
      addEventListener(name, callback) { this[name] = callback; }
    };
  });
  const gallery = { querySelector: selector => selector === ".news-gallery__track" ? track : controls };
  const document = {
    currentScript: { previousElementSibling: gallery },
    createElement() {
      return {
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        addEventListener(name, callback) { this[name] = callback; }
      };
    }
  };
  runInNewContext(script, { document, window: { addEventListener() {} } });

  assert.equal(controls.hidden, false);
  assert.equal(controls.buttons.length, 5);
  assert.equal(controls.buttons[1].attributes["aria-current"], "true");
  controls.buttons[4].click();
  assert.equal(controls.buttons[4].attributes["aria-current"], "true");
  assert.equal(controls.buttons[1].attributes["aria-current"], undefined);
  slides[3].click();
  assert.equal(controls.buttons[3].attributes["aria-current"], "true");
});
