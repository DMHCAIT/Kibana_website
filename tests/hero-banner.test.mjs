import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("hero displays only the first banner's desktop and mobile images without slideshow controls", () => {
  const jsx = (type, props) => ({ type, props });
  const imports = {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/components/ui/image": {
      getImageProps: ({ quality, ...props }) => ({
        props: {
          ...props,
          src: `${props.src}?q=${quality}`,
          srcSet: `${props.src}?q=${quality} 3840w`,
        },
      }),
    },
  };
  const { outputText } = ts.transpileModule(
    readFileSync(new URL("../src/components/home/hero-banner.tsx", import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  );
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
  });
  const nodes = [];
  function visit(node) {
    if (!node || typeof node !== "object") return;
    nodes.push(node);
    for (const child of [node.props?.children].flat(Infinity)) visit(child);
  }
  visit(exports.HeroBanner());
  const banner = nodes.find((node) => node.type === "div" && /aspect-\[4\/5\]/.test(node.props.className));
  assert.ok(banner);
  assert.match(banner.props.className, /sm:aspect-\[3\/1\]/);
  const picture = nodes.find((node) => node.type === "picture");
  assert.ok(picture);
  const [desktop, mobile] = picture.props.children;
  assert.equal(desktop.type, "source");
  assert.equal(desktop.props.media, "(min-width: 640px)");
  assert.match(decodeURIComponent(desktop.props.srcSet), /\/mv\/women-hero-desktop.webp/);
  assert.equal(desktop.props.sizes, "100vw");
  const images = nodes.filter((node) => node.type === "img");
  assert.equal(images.length, 1, "Only one hero image should load and be measured");
  assert.equal(mobile, images[0]);
  assert.match(decodeURIComponent(mobile.props.srcSet), /\/mv\/hero1.webp/);
  assert.match(mobile.props.src, /[?&]q=100/);
  assert.equal(mobile.props.sizes, "100vw");
  assert.equal(mobile.props.loading, "eager");
  assert.equal(mobile.props.fetchPriority, "high");
  assert.doesNotMatch(mobile.props.className, /hidden/);
  assert.equal(nodes.filter((node) => node.type === "button").length, 0);
  assert.ok(!nodes.some((node) => node.props?.["aria-roledescription"] === "carousel"));
  assert.equal(nodes.filter((node) => node.type === "link").length, 0);
});
