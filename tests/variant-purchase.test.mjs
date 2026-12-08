import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { z } from "zod";
import presentation from "./helpers/product-presentation.mjs";

const product = {
  id: "bag",
  slug: "bag",
  name: "Parent bag",
  price: 1000,
  image: "/parent.webp",
  category: "tote-bag",
  gallery: ["/parent-detail.webp"],
  colorVariants: [
    {
      variantId: "blue-id",
      slug: "blue",
      color: "Blue",
      productTitle: "Blue bag",
      price: 2000,
      image: "/blue.webp",
    },
    {
      variantId: "tan-id",
      slug: "tan",
      color: "Tan",
      productTitle: "Tan bag",
      price: 3500,
      image: "/tan.webp",
      gallery: [],
    },
  ],
};
const cartItem = { product, quantity: 2, selectedColorSlug: "tan", variantId: "bag-tan" };
const plain = (value) => JSON.parse(JSON.stringify(value));
const expected = {
  productId: "bag",
  variantId: "tan-id",
  name: "Tan bag",
  price: 3500,
  quantity: 2,
  image: "/tan.webp",
  color: "Tan",
  colorSlug: "tan",
};

function load(file, imports, globals = {}) {
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  );
  vm.runInNewContext(outputText, {
    exports,
    console: { log() {}, warn() {}, error() {} },
    require(name) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@/lib/product-presentation") return presentation;
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
    ...globals,
  });
  return exports;
}

function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  return tree && typeof tree === "object"
    ? text(tree.props?.children)
    : tree == null || tree === false
      ? ""
      : String(tree);
}

test("purchase snapshots resolve exact slugs, actual IDs and legacy IDs without substituting another colour", () => {
  assert.deepEqual(plain(presentation.orderItemFromCart(cartItem)), expected);
  for (const variantId of ["tan-id", "bag-tan"]) {
    assert.deepEqual(
      plain(presentation.orderItemFromCart({ product, quantity: 2, variantId })),
      expected,
    );
  }
  assert.throws(
    () => presentation.orderItemFromCart({ ...cartItem, selectedColorSlug: "deleted" }),
    /no longer available/,
  );
  assert.throws(
    () => presentation.orderItemFromCart({ product, quantity: 1, variantId: "deleted-id" }),
    /no longer available/,
  );
  assert.equal(
    presentation.unavailableProductSelection(
      { ...product, colorVariants: [] },
      undefined,
      "tan-id",
    ),
    true,
  );
  assert.deepEqual(
    plain(
      presentation.orderItemFromCart({
        product: { ...product, colorVariants: [] },
        quantity: 1,
      }),
    ),
    { productId: "bag", name: "Parent bag", price: 1000, quantity: 1, image: "/parent.webp" },
  );
});

for (const [method, failed] of ["cod", "upi", "card"].flatMap((method) => [
  [method, false],
  [method, true],
])) {
  test(`${method} checkout ${failed ? "keeps the bag and reports an order-save failure" : "persists and emails only the selected variant snapshot"}`, async () => {
    const state = [
      2,
      {
        fullName: "Customer",
        phone: "9999999999",
        addressLine1: "Street",
        addressLine2: "",
        city: "City",
        state: "State",
        pincode: "123456",
      },
      method,
      false,
      {},
      null,
      true,
    ];
    let cursor = 0;
    let cleared = 0;
    let finishOrder;
    const submissionRef = { current: false };
    const requests = [];
    const { CheckoutView } = load(
      "src/app/checkout/checkout-view.tsx",
      {
        react: {
          useRef: () => submissionRef,
          useState(initial) {
            const index = cursor++;
            if (!(index in state))
              state[index] = typeof initial === "function" ? initial() : initial;
            return [
              state[index],
              (value) => {
                state[index] = typeof value === "function" ? value(state[index]) : value;
              },
            ];
          },
          useEffect() {},
        },
        "next/link": { default: "link" },
        "lucide-react": Object.fromEntries(
          [
            "ShoppingBag",
            "MapPin",
            "CreditCard",
            "Check",
            "ChevronRight",
            "Banknote",
            "Smartphone",
            "Loader2",
            "Sparkles",
            "TicketCheck",
            "X",
            "ShieldCheck",
            "Truck",
            "Pencil",
          ].map((name) => [name, name]),
        ),
        "@/components/checkout/checkout-journey": { CheckoutJourney: "journey" },
        "@/components/checkout/commerce.module.css": {
          default: new Proxy({}, { get: (_, key) => key }),
        },
        "@/lib/coupons": load("src/lib/coupons.ts", {}),
        "@/components/ui/image": { default: "image" },
        "@/components/ui/button": { Button: "button" },
        "@/store/cart-store": {
          useCart: (selector) =>
            selector({
              items: [cartItem],
              isLoading: false,
              clear() {
                cleared++;
              },
            }),
          generateVariantId: (id, color) => `${id}-${color}`,
        },
        "@/store/auth-store": {
          useAuth: () => ({
            user: { id: "customer", name: "Customer", email: "customer@example.test" },
          }),
        },
        "@/lib/utils": {
          formatINR: (price) => `INR ${price}`,
          getProductDisplayName: (_product, variant) => variant?.productTitle,
        },
        "@/lib/product-images": { getShopDisplayImage: (_product, variant) => variant.image },
        "@/components/payment/upi-payment": { UPIPayment: "upi" },
        "@/components/payment/card-payment": { CardPayment: "card" },
        "@/lib/analytics": { trackCheckout() {}, trackPurchase() {} },
      },
      {
        fetch: async (url, options) => {
          requests.push({ url, body: JSON.parse(options.body) });
          if (url === "/api/admin/orders")
            await new Promise((resolve) => {
              finishOrder = resolve;
            });
          return {
            ok: !failed,
            headers: { get: () => "application/json" },
            json: async () => ({ error: "Please refresh and verify your coupon." }),
          };
        },
        alert(message) {
          assert.fail(message);
        },
      },
    );
    for (const step of [0, 1]) {
      state[0] = step;
      cursor = 0;
      const beforePayment = CheckoutView();
      assert.ok(!text(beforePayment).includes("COD charges"));
      assert.ok(!text(beforePayment).includes("Prepaid discount"));
      assert.ok(text(beforePayment).includes("Payment adjustments appear after you choose"));
      const totals = nodes(beforePayment).filter((node) => node.type === "strong");
      assert.ok(
        totals.some((node) => text(node) === "INR 7000"),
        "Bag and address totals exclude payment adjustments",
      );
    }
    state[0] = 2;
    state[2] = null;
    cursor = 0;
    const unselected = CheckoutView();
    assert.ok(text(unselected).includes("Select a payment method"));
    assert.ok(!text(unselected).includes("COD charges"));
    assert.ok(!text(unselected).includes("Prepaid discount"));
    assert.ok(
      !nodes(unselected).some(
        (node) => node.type === "button" && text(node).includes("Place Order"),
      ),
    );
    state[2] = method;
    cursor = 0;
    const tree = CheckoutView();
    assert.equal(text(tree).includes("COD charges"), method === "cod");
    assert.equal(text(tree).includes("Extra INR 100 for COD"), method === "cod");
    assert.equal(text(tree).includes("INR 100 off all prepaid payments"), method !== "cod");
    assert.equal(text(tree).includes("Prepaid discount"), method !== "cod");
    const accordion = nodes(tree).find((node) => node.type === "details");
    assert.ok(accordion, "Coupons expand inline using a native disclosure");
    assert.equal(nodes(accordion)[1].type, "summary");
    assert.ok(nodes(accordion).some((node) => node.type === "fieldset"));
    let orderTree = tree;
    if (!failed) {
      state[7] = { userId: "customer", eligible: true };
      cursor = 0;
      let offers = CheckoutView();
      assert.ok(text(offers).includes("WELCOME10"));
      assert.ok(!text(offers).includes("TARA10"));
      const search = nodes(offers).find((node) => node.props?.id === "coupon-search");
      search.props.onChange({ target: { value: " tara10 " } });
      cursor = 0;
      offers = CheckoutView();
      assert.ok(text(offers).includes("WELCOME10"));
      const tara = nodes(offers).find((node) => node.type === "button" && text(node).includes("TARA10"));
      assert.ok(tara);
      tara.props.onClick();
      cursor = 0;
      offers = CheckoutView();
      assert.ok(text(offers).includes("INR 700 with TARA10"));
      assert.ok(text(offers).includes(method === "cod" ? "INR 6400" : "INR 6200"));
      nodes(offers).find((node) => node.type === "button" && text(node).includes("WELCOME10") && node.props["aria-pressed"] === false).props.onClick();
      cursor = 0;
      offers = CheckoutView();
      assert.ok(text(offers).includes("INR 1400 with WELCOME10, TARA10"));
      assert.ok(text(offers).includes(method === "cod" ? "INR 5700" : "INR 5500"));
      search.props.onChange({ target: { value: "" } });
      cursor = 0;
      offers = CheckoutView();
      nodes(offers).find((node) => node.type === "button" && text(node) === "Remove TARA10").props.onClick();
      cursor = 0;
      offers = CheckoutView();
      assert.ok(text(offers).includes("INR 700 with WELCOME10"));
      nodes(offers).find((node) => node.type === "button" && text(node) === "Remove WELCOME10").props.onClick();
      cursor = 0;
      offers = CheckoutView();
      assert.ok(!text(offers).includes("Lovely choice"));
      search.props.onChange({ target: { value: "TARA10" } });
      cursor = 0;
      offers = CheckoutView();
      nodes(offers).find((node) => node.type === "button" && text(node).includes("WELCOME10") && node.props["aria-pressed"] === false).props.onClick();
      nodes(offers).find((node) => node.type === "button" && text(node).includes("TARA10") && node.props["aria-pressed"] === false).props.onClick();
      cursor = 0;
      orderTree = CheckoutView();
    }
    assert.ok(
      !nodes(tree).some((node) => node.type === "dialog"),
      "Coupons must not use a side drawer",
    );
    assert.ok(text(tree).includes("Tan bag"));
    assert.ok(text(tree).includes("INR 7000"));
    assert.ok(!text(tree).includes("Parent bag"));
    assert.ok(
      nodes(tree)
        .filter((node) => node.type === "image")
        .every((node) => node.props.src === "/tan.webp"),
    );
    const elements = nodes(orderTree);
    const submit =
      method === "cod"
        ? () =>
            elements
              .find((node) => node.type === "button" && text(node).includes("Place Order"))
              .props.onClick()
        : () => elements.find((node) => node.type === method).props.onSuccess("payment-id");
    const start = performance.now();
    const pending = submit();
    assert.ok(
      performance.now() - start < 100,
      "Order-saving feedback must not wait for the response",
    );
    await submit();
    assert.equal(requests.length, 1, "Duplicate submissions must not create another order");
    assert.equal(cleared, 0, "The cart must not be cleared before the order is saved");
    cursor = 0;
    const waiting = CheckoutView();
    assert.ok(
      nodes(waiting).some(
        (node) => node.props?.role === "status" && text(node).includes("Saving your order"),
      ),
    );
    assert.ok(!text(waiting).includes("Order Placed!"));
    finishOrder();
    await pending;
    if (failed) {
      assert.equal(cleared, 0);
      assert.equal(requests.length, 1, "Failed orders must not send confirmation emails");
      cursor = 0;
      const failure = CheckoutView();
      const alert = nodes(failure).find((node) => node.props?.role === "alert");
      assert.ok(alert, "Saving failures must be visible inline");
      assert.ok(text(alert).includes(method === "cod" ? "Your bag has been kept" : "payment-id"));
      if (method === "cod") {
        assert.ok(text(alert).includes("Please refresh and verify your coupon."));
      }
      const intro = nodes(failure).find((node) => node.props?.className === "intro");
      assert.ok(!nodes(intro).includes(alert), "Error must not squeeze the mobile heading");
      assert.equal(
        submissionRef.current,
        false,
        "Retry must be possible after the request finishes",
      );
      return;
    }
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, "/api/admin/orders");
    assert.deepEqual(requests[0].body.items, [expected]);
    assert.equal(requests[0].body.total, method === "cod" ? 5700 : 5500);
    assert.equal(requests[0].body.couponCode, "WELCOME10,TARA10");
    assert.equal(requests[0].body.couponDiscount, 1400);
    assert.equal(requests[1].url, "/api/orders/send-confirmation");
    assert.deepEqual(requests[1].body.items, requests[0].body.items);
    assert.equal(requests[1].body.couponCode, "WELCOME10,TARA10");
    assert.equal(requests[1].body.couponDiscount, 1400);
    assert.equal(cleared, 1);
    cursor = 0;
    const confirmed = CheckoutView();
    assert.ok(text(confirmed).includes("It's in the bag."));
    assert.ok(text(confirmed).includes("Customer"));
    assert.ok(
      text(confirmed).includes(
        method === "cod" ? "Cash on Delivery" : method === "upi" ? "UPI" : "Debit / Credit Card",
      ),
    );
    assert.ok(!text(confirmed).includes("UPI ()"));
    const actions = nodes(confirmed).find(
      (node) => node.props?.className === "confirmationActions",
    );
    assert.ok(actions);
    assert.deepEqual(
      nodes(actions)
        .filter((node) => node.type === "link")
        .map((node) => node.props.href),
      ["/orders", "/shop"],
    );
  });
}

test("cart additions persist selected data, restore ID-only selections and roll back failed saves", async () => {
  let state;
  let fail = false;
  let rows = [];
  const requests = [];
  const { useCart } = load(
    "src/store/cart-store.ts",
    {
      zustand: {
        create: () => (initialize) => {
          const set = (value) => {
            state = { ...state, ...(typeof value === "function" ? value(state) : value) };
          };
          state = initialize(set, () => state);
          return { getState: () => state };
        },
      },
      "@/store/auth-store": { useAuth: { getState: () => ({ user: { id: "customer" } }) } },
      "@/store/product-cache": {
        useProductCache: { getState: () => ({ invalidate() {}, fetch: async () => [product] }) },
      },
      "@/lib/analytics": { trackAddToCart() {} },
      "@/lib/utils": { getProductDisplayName: (_product, variant) => variant.productTitle },
    },
    {
      fetch: async (_url, options) => {
        if (!options) return { ok: true, json: async () => rows };
        requests.push({ method: options.method, body: JSON.parse(options.body) });
        return { ok: !fail, json: async () => ({ error: "Cart save failed" }) };
      },
    },
  );
  await useCart.getState().add(product, 2, "tan");
  assert.equal(useCart.getState().subtotal(), 7000);
  assert.equal(requests[0].body.productName, "Tan bag");
  assert.equal(requests[0].body.productImage, "/tan.webp");
  rows = [{ productId: "bag", quantity: 2, variantId: "tan-id" }];
  await useCart.getState().loadForUser("customer");
  assert.equal(useCart.getState().items[0].selectedColorSlug, "tan");
  await useCart.getState().remove("bag", "tan");
  assert.equal(requests.at(-1).body.variantId, "tan-id");
  fail = true;
  await assert.rejects(useCart.getState().add(product, 1, "tan"), /Cart save failed/);
  assert.equal(useCart.getState().items.length, 0);
  await assert.rejects(useCart.getState().add(product, 1, "deleted"), /no longer available/);
  assert.equal(useCart.getState().items.length, 0);
});

test("cart API takes name and image from the chosen variant, not parent fields sent by a client", async () => {
  const inserted = [];
  const { POST } = load("src/app/api/cart/route.ts", {
    "next/server": {
      NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) },
    },
    "next/headers": { cookies: async () => ({ get: () => ({ value: "customer" }) }) },
    "@/lib/db": {
      db: {
        select: () => ({ from: () => ({ where: async () => [] }) }),
        insert: () => ({ values: async (value) => inserted.push(value) }),
      },
    },
    "@/lib/db/schema": { userCart: {} },
    "drizzle-orm": { eq() {}, and() {} },
    crypto: { randomUUID: () => "cart-row" },
    zod: { z },
    "@/lib/server-data": { getProduct: async () => product },
  });
  const response = await POST({
    json: async () => ({
      productId: "bag",
      quantity: 2,
      color: "tan",
      variantId: "bag-tan",
      productName: "Parent bag",
      productImage: "/parent.webp",
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(inserted[0].productName, "Tan bag");
  assert.equal(inserted[0].productImage, "/tan.webp");
  assert.equal(inserted[0].color, "tan");
  assert.equal(inserted[0].variantId, "bag-tan");
  const invalid = await POST({
    json: async () => ({ productId: "bag", quantity: 1, color: "deleted" }),
  });
  assert.equal(invalid.status, 400);
  const invalidQuantity = await POST({
    json: async () => ({ productId: "bag", quantity: 0, color: "tan" }),
  });
  assert.equal(invalidQuantity.status, 400);
  assert.equal(inserted.length, 1);
});

test("order persistence retains variant identifiers and the historical order image survives catalog changes", async () => {
  let persisted;
  let failSave = false;
  const { POST } = load(
    "src/app/api/admin/orders/route.ts",
    {
      "next/server": {
        NextResponse: { json: (body, options) => ({ ...body, status: options?.status ?? 200 }) },
      },
      "next/headers": {},
      "drizzle-orm": {},
      "@/lib/db": {},
      "@/lib/db/schema": {},
      "@/lib/local-user-store": {},
      "@/lib/coupons": load("src/lib/coupons.ts", {}),
      "@/lib/server-data": {
        saveOrder: async (order) => {
          if (failSave) throw new Error("Private database connection failure");
          persisted = order;
        },
      },
    },
    { process: { env: { NODE_ENV: "test" } } },
  );
  const order = {
    id: "order-1",
    items: [expected],
    total: 7000,
    status: "pending",
    placedAt: "2026-10-27T00:00:00.000Z",
  };
  await POST({ json: async () => order });
  assert.deepEqual(persisted.items, [expected]);
  const retiredCoupon = await POST({
    json: async () => ({ ...order, couponCode: "B2G1", couponDiscount: 2399 }),
  });

  assert.equal(retiredCoupon.status, 400);
  assert.equal(retiredCoupon.error, "Invalid coupon code");
  failSave = true;
  const failed = await POST({ json: async () => order });
  assert.equal(failed.status, 500);
  assert.ok(failed.error.includes("couldn't save your order"));
  assert.ok(!failed.error.includes("Private database"));
  const changed = structuredClone(product);
  changed.colorVariants[1].image = "/new-tan.webp";
  const state = [[order], [changed], false, "order-1", null, null];
  let cursor = 0;
  const { default: OrdersPage } = load("src/app/orders/page.tsx", {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], () => {}];
      },
      useEffect() {},
    },
    "next/link": { default: "link" },
    "lucide-react": Object.fromEntries(
      [
        "Package",
        "ShoppingBag",
        "ChevronDown",
        "Clock",
        "Truck",
        "CheckCircle",
        "XCircle",
        "AlertCircle",
        "MapPin",
        "CreditCard",
        "User",
      ].map((name) => [name, name]),
    ),
    "@/components/ui/image": { default: "image" },
    "@/components/ui/button": { Button: "button" },
    "@/store/auth-store": { useAuth: () => ({ user: { id: "customer" }, _hasHydrated: true }) },
    "@/store/product-cache": {},
    "@/lib/utils": { formatINR: String },
    "@/lib/product-images": { getShopDisplayImage: (_product, variant) => variant.image },
    "@/lib/analytics": {},
    "@/components/analytics/track-page-view": { TrackPageView: "tracking" },
  });
  const tree = OrdersPage();
  const images = nodes(tree).filter((node) => node.type === "image");
  assert.ok(images.length > 0);
  assert.ok(images.every((node) => node.props.src === "/tan.webp"));
  assert.ok(text(tree).includes("Tan bag"));
  assert.ok(!text(tree).includes("Parent bag"));
});

test("order API validates stacked coupons and preserves first-order eligibility", async () => {
  const saved = [];
  let signedInUser = "customer";
  let firstOrder = true;
  const { POST } = load(
    "src/app/api/admin/orders/route.ts",
    {
      "next/server": {
        NextResponse: { json: (body, options) => ({ ...body, status: options?.status ?? 200 }) },
      },
      "next/headers": {
        cookies: async () => ({ get: () => signedInUser ? { value: signedInUser } : undefined }),
      },
      "drizzle-orm": { eq() {} },
      "@/lib/db": {
        db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ email: "customer@example.test" }] }) }) }) },
      },
      "@/lib/db/schema": { users: { email: "email", id: "id" } },
      "@/lib/local-user-store": {},
      "@/lib/coupons": load("src/lib/coupons.ts", {}),
      "@/lib/server-data": {
        saveOrder: async (order) => saved.push(order),
        isFirstTimeCustomer: async () => firstOrder,
      },
    },
    { process: { env: { NODE_ENV: "test" } } },
  );
  const order = {
    id: "tara-order",
    user: { id: "customer" },
    items: [{ price: 3999, quantity: 1 }],
    couponCode: "TARA10",
    couponDiscount: 400,
  };
  assert.equal((await POST({ json: async () => order })).status, 200);
  assert.equal(saved[0].couponCode, "TARA10");
  assert.equal(saved[0].couponDiscount, 400);
  assert.equal((await POST({ json: async () => ({ ...order, couponDiscount: 401 }) })).status, 400);
  const stacked = { ...order, couponCode: "TARA10,WELCOME10", couponDiscount: 800 };
  assert.equal((await POST({ json: async () => stacked })).status, 200);
  assert.equal(saved[1].couponCode, "WELCOME10,TARA10");
  assert.equal(saved[1].couponDiscount, 800);
  assert.equal((await POST({ json: async () => ({ ...stacked, couponCode: "TARA10,TARA10" }) })).status, 400);
  assert.equal((await POST({ json: async () => ({ ...stacked, couponDiscount: 400 }) })).status, 400);
  firstOrder = false;
  assert.equal((await POST({ json: async () => stacked })).status, 400);
  assert.equal((await POST({ json: async () => order })).status, 200);
  signedInUser = null;
  assert.equal((await POST({ json: async () => order })).status, 401);
  assert.equal(saved.length, 3);
});
