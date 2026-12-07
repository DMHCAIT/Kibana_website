import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("first-order offer stays first and retired offers are filtered from configured messages", () => {
  let index = 0;
  let interval;
  const jsx = (type, props) => ({ type, props });
  const source = readFileSync(
    new URL("../src/components/layout/header-new.tsx", import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(`${source}\nexport { AnnouncementBar };`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    window: {
      setInterval: (callback) => {
        interval = callback;
        return 1;
      },
      clearInterval() {},
    },
    require(name) {
      if (name === "react")
        return {
          useState: () => [
            index,
            (value) => {
              index = typeof value === "function" ? value(index) : value;
            },
          ],
          useEffect: (effect) => effect(),
        };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@/lib/utils") return { cn: (...values) => values.filter(Boolean).join(" ") };
      return {};
    },
  });
  function nodes(tree) {
    if (!tree || typeof tree !== "object") return [];
    return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
  }
  const first = "Get 10% off on first order.";
  const retired = "Buy 2 Get 1 sale is live on all products";
  for (const text of [
    undefined,
    "",
    " · ",
    "Custom one · Custom two",
    `${first.toUpperCase()} · Custom one · ${retired} · Custom two · B2G1`,
  ]) {
    index = 0;
    const render = () => nodes(exports.AnnouncementBar({ text }));
    const paragraphs = render().filter((node) => node.type === "p");
    assert.deepEqual(
      paragraphs[0].props.children,
      first,
    );
    assert.equal(paragraphs.filter((node) => node.props.children === first).length, 1);
    assert.ok(paragraphs.every((node) => node.props.children !== retired && node.props.children !== "B2G1"));
    if (text?.includes("Custom")) {
      assert.deepEqual(
        Array.from(paragraphs.slice(1), (node) => node.props.children),
        ["Custom one", "Custom two"],
      );
    }
    const active = () =>
      render().find((node) => node.type === "p" && !node.props["aria-hidden"]).props.children;
    assert.equal(active(), first);
    interval();
    assert.notEqual(active(), first);
    const second = active();
    render()
      .find((node) => node.props?.["aria-label"] === "Next announcement")
      .props.onClick();
    assert.notEqual(active(), second);
    render()
      .find((node) => node.props?.["aria-label"] === "Previous announcement")
      .props.onClick();
    assert.equal(active(), second);
  }
});

test("desktop shop dropdown closes after selection even while focus and hover remain", () => {
  const state = [];
  const listeners = new Map();
  let cursor;
  let effects;
  let cleanups = [];
  const jsx = (type, props) => ({ type, props });
  const imports = {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [
          state[index],
          (value) => {
            state[index] = value;
          },
        ];
      },
      useEffect(effect) {
        effects.push(effect);
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "next/link": { default: "link" },
    "next/navigation": { usePathname: () => "/shop", useRouter: () => ({}) },
    "lucide-react": new Proxy({}, { get: (_target, name) => name }),
    "@/store/cart-store": { useCart: (selector) => selector({ items: [] }) },
    "@/store/auth-store": { useAuth: () => ({ user: null }) },
    "@/lib/shop-categories": { SHOP_CATEGORIES: [{ slug: "tote-bag", name: "Tote Bags" }] },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
  };
  const { outputText } = ts.transpileModule(
    readFileSync(new URL("../src/components/layout/header-new.tsx", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
  );
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    document: {
      body: { style: {} },
      addEventListener: (name, handler) => listeners.set(name, handler),
      removeEventListener: (name) => listeners.delete(name),
    },
    require: (name) => {
      assert.ok(Object.hasOwn(imports, name), name);
      return imports[name];
    },
  });
  function render() {
    cursor = 0;
    effects = [];
    const result = [];
    function visit(node) {
      if (!node || typeof node !== "object") return;
      result.push(node);
      for (const child of [node.props?.children].flat(Infinity)) visit(child);
    }
    visit(exports.Header({}));
    return {
      wrapper: result.find((node) => node.props?.onMouseEnter),
      link: result.find((node) => node.props?.["aria-controls"] === "desktop-shop-categories"),
      panel: result.find((node) => node.props?.id === "desktop-shop-categories"),
    };
  }
  function commitMenuEffect() {
    cleanups.forEach((cleanup) => cleanup?.());
    // The second effect owns document-level dropdown dismissal.
    cleanups = [effects[1]()];
  }
  assert.equal(render().link.props["aria-expanded"], false);
  render().wrapper.props.onMouseEnter();
  assert.equal(render().link.props["aria-expanded"], true);
  render().wrapper.props.onClickCapture();
  assert.equal(render().link.props["aria-expanded"], false);
  assert.match(render().panel.props.className, /invisible/);
  render().wrapper.props.onMouseLeave();
  render().wrapper.props.onMouseEnter();
  assert.equal(render().link.props["aria-expanded"], true);
  commitMenuEffect();
  listeners.get("click")();
  assert.equal(render().link.props["aria-expanded"], false);
  render().wrapper.props.onFocusCapture({
    currentTarget: { contains: () => false },
    relatedTarget: null,
  });
  assert.equal(render().link.props["aria-expanded"], true);
  commitMenuEffect();
  listeners.get("keydown")({ key: "Escape" });
  assert.equal(render().link.props["aria-expanded"], false);
  render().wrapper.props.onMouseEnter();
  render().wrapper.props.onBlurCapture({
    currentTarget: { contains: () => false },
    relatedTarget: null,
  });
  assert.equal(render().link.props["aria-expanded"], false);
});
