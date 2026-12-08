import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import postcss from "postcss";

function load(file, imports = {}) {
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
  );
  vm.runInNewContext(outputText, {
    exports,
    require(name) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      assert.ok(Object.hasOwn(imports, name), name);
      return imports[name];
    },
  });
  return exports;
}

function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}

test("checkout scrolls to the page start after each step change without smooth-scroll delay", () => {
  const source = ts.createSourceFile(
    "checkout-view.tsx",
    readFileSync(new URL("../src/app/checkout/checkout-view.tsx", import.meta.url), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const effects = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(source) === "useEffect" &&
      node.arguments[1]?.getText(source) === "[step]"
    )
      effects.push(node.arguments[0]);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.equal(
    effects.length,
    1,
    "Scroll reset must depend on the step, not payment or coupon selection",
  );
  const calls = [];
  const effect = vm.runInNewContext(`(${effects[0].getText(source)})`, {
    window: { scrollTo: (options) => calls.push(JSON.parse(JSON.stringify(options))) },
  });
  effect();
  assert.deepEqual(calls, [{ top: 0, left: 0, behavior: "instant" }]);
});

test("journey exposes the current step and only allows revisiting completed steps", () => {
  const { CheckoutJourney } = load("src/components/checkout/checkout-journey.tsx", {
    "next/link": { default: "link" },
    "lucide-react": Object.fromEntries(
      ["Check", "LockKeyhole", "ShoppingBag", "MapPin", "CreditCard"].map((name) => [name, name]),
    ),
    "./commerce.module.css": { default: {} },
  });
  for (const step of [0, 1, 2]) {
    const visited = [];
    const elements = nodes(CheckoutJourney({ step, onBack: (value) => visited.push(value) }));
    const items = elements.filter((node) => node.type === "li");
    assert.equal(items.length, 3);
    assert.equal(items[step].props["aria-current"], "step");
    assert.equal(items.filter((item) => item.props["aria-current"] === "step").length, 1);
    const buttons = elements.filter((node) => node.type === "button");
    assert.equal(buttons.length, step);
    buttons.forEach((button) => button.props.onClick());
    assert.deepEqual(
      visited,
      Array.from({ length: step }, (_, i) => i),
    );
  }
  assert.equal(
    nodes(CheckoutJourney({ step: 2 })).filter((node) => node.type === "button").length,
    0,
  );
});

test("coupon discounts preserve first-order eligibility and apply TARA10 to repeat orders", () => {
  const { getCouponDiscount } = load("src/lib/coupons.ts");
  const items = [
    { price: 2399, quantity: 1 },
    { price: 4499, quantity: 1 },
    { price: 2999, quantity: 1 },
  ];
  assert.equal(getCouponDiscount(["B2G1"], items, true), 0);
  assert.equal(getCouponDiscount(["WELCOME10"], items, true), 990);
  assert.equal(getCouponDiscount(["WELCOME10"], items, false), 0);
  assert.equal(getCouponDiscount(["TARA10"], items, true), 990);
  assert.equal(getCouponDiscount(["TARA10"], items, false), 990);
  assert.equal(getCouponDiscount(["TARA10", "WELCOME10"], items, true), 1979);
  assert.equal(getCouponDiscount(["TARA10", "WELCOME10"], items, false), 990);
  assert.equal(getCouponDiscount(["TARA10", "TARA10"], items, true), 990);
  assert.equal(getCouponDiscount([], items, true), 0);
});

test("the hidden coupon is revealed only by its complete code, ignoring case and whitespace", () => {
  const { findSearchedCoupon } = load("src/lib/coupons.ts");
  assert.equal(findSearchedCoupon(""), null);
  assert.equal(findSearchedCoupon("TARA"), null);
  assert.equal(findSearchedCoupon("TARA100"), null);
  assert.equal(findSearchedCoupon("WELCOME10"), "WELCOME10");
  assert.equal(findSearchedCoupon("  tara10  "), "TARA10");
});

test("checkout offers the welcome coupon without the retired offer", () => {
  const source = readFileSync(new URL("../src/app/checkout/checkout-view.tsx", import.meta.url), "utf8");
  assert.match(source, /A welcome gift: 10% off/);
  assert.match(source, /WELCOME10/);
  assert.match(source, /findSearchedCoupon\(couponSearch\) === "TARA10"/);
  assert.doesNotMatch(source, /B2G1|Buy 2,\s*Get 1/i);
});

test("commerce presentation isolates styles and moves primary actions to the mobile safe area", () => {
  const css = postcss.parse(
    readFileSync(
      new URL("../src/components/checkout/commerce.module.css", import.meta.url),
      "utf8",
    ),
  );
  const declarations = (selector, media) => {
    const result = {};
    css.walkRules(selector, (rule) => {
      if ((rule.parent.type === "atrule" ? rule.parent.params : undefined) !== media) return;
      rule.walkDecls((declaration) => {
        result[declaration.prop] = declaration.value;
      });
    });
    return result;
  };
  assert.equal(declarations(".grid")["grid-template-columns"], "minmax(0, 1fr) 350px");
  assert.equal(declarations(".summary").position, "sticky");
  assert.equal(declarations(".grid", "(max-width: 767px)").display, "flex");
  assert.equal(declarations(".journey > nav", "(max-width: 767px)")["min-width"], "0");
  const steps = declarations(".steps", "(max-width: 767px)");
  assert.equal(steps.display, "grid");
  assert.equal(steps["grid-template-columns"], "repeat(3, minmax(0, 1fr))");
  assert.equal(steps.gap, "0");
  assert.equal(
    declarations(".steps button,\n  .stepLabel", "(max-width: 767px)")["flex-direction"],
    "column",
  );
  const mobile = declarations(".page .actionArea", "(max-width: 767px)");
  assert.equal(mobile.position, "fixed");
  assert.equal(mobile.bottom, "0");
  assert.match(mobile.padding, /safe-area-inset-bottom/);
  const online = declarations(".page .onlinePayment button", "(max-width: 767px)");
  assert.equal(online.position, "fixed");
  assert.match(online.bottom, /safe-area-inset-bottom/);
  assert.equal(declarations(".couponAccordion").overflow, "hidden");
  assert.equal(declarations(".couponOptions")["min-width"], "0");
  assert.equal(declarations(".couponOptions").position, undefined);
  assert.equal(declarations(".couponAccordion .couponTrigger")["list-style"], "none");
  assert.equal(declarations('.paymentOption[aria-pressed="true"]').background, "#fcfaf6");
  assert.equal(declarations(".paymentContent")["min-width"], "0");
  assert.equal(declarations(".paymentOption", "(max-width: 767px)").padding, "12px");
  assert.equal(declarations(".paymentIcon", "(max-width: 767px)").position, "absolute");
  assert.equal(declarations(".paymentRadio", "(max-width: 767px)").width, "18px");
  assert.equal(declarations(".paymentBadge", "(max-width: 767px)")["white-space"], "nowrap");
  assert.equal(declarations(".confirmationActions")["grid-template-columns"], "minmax(0, 1fr)");
  assert.equal(declarations(".page .confirmationActions a")["min-width"], "0");
  assert.equal(declarations(".page .confirmationActions a")["white-space"], "normal");
  assert.equal(declarations(".confirmation").width, "100%");
  assert.equal(
    declarations(".confirmationActions", "(min-width: 480px)")["grid-template-columns"],
    "repeat(2, minmax(0, 1fr))",
  );
});
