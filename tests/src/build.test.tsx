import { describe, test, expect, spyOn, afterEach } from "bun:test";
import fs from "fs";
import path from "path";
import { routeToFile, minifyHtml, modifierHtml, build } from "@build";
import { buildPath } from "@constants/values";
import { Home } from "../../app-src/pages/Home";
import { About } from "../../app-src/pages/About";
import { Product } from "../../app-src/pages/Product";

describe("routeToFile", () => {
  test("root path maps to index.html", () => {
    expect(routeToFile("/")).toBe("index.html");
  });

  test("a single-segment path maps to <segment>.html", () => {
    expect(routeToFile("/about")).toBe("about.html");
  });

  test("strips only the leading slash, not internal ones", () => {
    expect(routeToFile("/blog/post")).toBe("blog/post.html");
  });
});

describe("minifyHtml", () => {
  test("strips HTML comments", () => {
    expect(minifyHtml("<div><!-- a comment --></div>")).toBe("<div></div>");
  });

  test("collapses whitespace between tags", () => {
    expect(minifyHtml("<div>\n  <span>x</span>\n</div>")).toBe("<div><span>x</span></div>");
  });

  test("trims leading/trailing whitespace", () => {
    expect(minifyHtml("  <div>x</div>  \n")).toBe("<div>x</div>");
  });

  test("does not collapse whitespace inside text content between words", () => {
    expect(minifyHtml("<p>hello world</p>")).toBe("<p>hello world</p>");
  });

  test("multi-line comments are fully removed", () => {
    expect(minifyHtml("<div><!--\n  multi\n  line\n--></div>")).toBe("<div></div>");
  });
});

describe("modifierHtml", () => {
  const html = '<html><head><link href="/static/styles.css"/></head><body><img src="/image.png"/></body></html>';

  test("staticFiles mode strips leading slashes from src/href attributes", () => {
    // config comes from this repo's real app.config.ts, which doesn't set
    // staticFiles explicitly — defaultConfig has it as true.
    const result = modifierHtml(html);
    expect(result).toContain('href="static/styles.css"');
    expect(result).toContain('src="image.png"');
  });

  test("does not touch a protocol-relative URL (//...)", () => {
    const withProtocolRelative = '<script src="//cdn.example.com/x.js"></script>';
    expect(modifierHtml(withProtocolRelative)).toContain('src="//cdn.example.com/x.js"');
  });

  test("also minifies when config.build.minify is true (real config default)", () => {
    const spaced = '<html>\n  <body>\n    <img src="/image.png"/>\n  </body>\n</html>';
    const result = modifierHtml(spaced);
    expect(result).not.toContain("\n");
  });
});

describe("build (integration)", () => {
  afterEach(() => {
    fs.rmSync(buildPath, { recursive: true, force: true });
  });

  test("writes one HTML file per route plus static CSS/JS, then exits", async () => {
    const exitSpy = spyOn(process, "exit").mockImplementation(((() => undefined) as unknown) as typeof process.exit);

    // resolveEntryPaths derives each route's JS entry from app-src/pages/ by
    // matching component.name against that file's exports — Home/About are
    // the real, on-disk pages, not test-local stand-ins, since that lookup
    // needs a real backing file.
    await build({ "/": Home, "/about": About });

    expect(fs.existsSync(path.join(buildPath, "index.html"))).toBe(true);
    expect(fs.existsSync(path.join(buildPath, "about.html"))).toBe(true);
    expect(fs.existsSync(path.join(buildPath, "static", "styles.css"))).toBe(true);

    const indexHtml = fs.readFileSync(path.join(buildPath, "index.html"), "utf-8");
    const aboutHtml = fs.readFileSync(path.join(buildPath, "about.html"), "utf-8");
    expect(indexHtml).toContain("Hi from SSR!");
    expect(aboutHtml).toContain("This is the about page.");

    // Each route's own hashed, split entry script — not a single shared
    // static/script.js — plus disjoint filenames between the two routes.
    // staticFiles: true (real project default) means modifierHtml strips
    // the leading slash, so the src may or may not have one.
    const indexScript = /<script[^>]*src="\/?(static\/index\.[^"]+\.js)"/.exec(indexHtml)?.[1];
    const aboutScript = /<script[^>]*src="\/?(static\/about\.[^"]+\.js)"/.exec(aboutHtml)?.[1];
    expect(indexScript).toBeTruthy();
    expect(aboutScript).toBeTruthy();
    expect(indexScript).not.toBe(aboutScript);
    expect(fs.existsSync(path.join(buildPath, indexScript!))).toBe(true);
    expect(fs.existsSync(path.join(buildPath, aboutScript!))).toBe(true);

    expect(exitSpy).toHaveBeenCalledWith(0);
    exitSpy.mockRestore();
  }, 15000);

  test("copies assetsDir contents into outDir", async () => {
    const exitSpy = spyOn(process, "exit").mockImplementation(((() => undefined) as unknown) as typeof process.exit);

    await build({ "/": Home });

    // app-src/assets/image.png is the real project's only asset today.
    expect(fs.existsSync(path.join(buildPath, "image.png"))).toBe(true);

    exitSpy.mockRestore();
  }, 15000);

  test("skips dynamic routes (no single param value to prerender), still builds static ones", async () => {
    const exitSpy = spyOn(process, "exit").mockImplementation(((() => undefined) as unknown) as typeof process.exit);
    const logSpy = spyOn(console, "log").mockImplementation(() => undefined);

    await build({ "/": Home, "/product/:id": Product });

    expect(fs.existsSync(path.join(buildPath, "index.html"))).toBe(true);
    // ":" can't survive into a filename, and this route was never meant to
    // reach fs.writeFileSync at all — it's skipped before build gets there.
    expect(fs.existsSync(path.join(buildPath, "product"))).toBe(false);
    expect(logSpy.mock.calls.flat().join(" ")).toContain("/product/:id");

    exitSpy.mockRestore();
    logSpy.mockRestore();
  }, 15000);
});
