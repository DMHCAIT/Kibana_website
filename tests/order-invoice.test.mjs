import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import fontkit from "@pdf-lib/fontkit";
import bwipjs from "bwip-js/node";
import {
  BinaryBitmap,
  DataMatrixReader,
  HybridBinarizer,
  RGBLuminanceSource,
} from "@zxing/library";
import sharp from "sharp";
import { PDFDocument, rgb } from "pdf-lib";

function load(file, imports, globals = {}) {
  const exports = {};
  const { outputText } = ts.transpileModule(
    readFileSync(new URL(`../${file}`, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  );
  vm.runInNewContext(outputText, {
    exports,
    console,
    process,
    Uint8Array,
    Date,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), name);
      return imports[name];
    },
    ...globals,
  });
  return exports;
}

const order = {
  id: "ORD-TEST",
  user: { name: "Customer", email: "customer@example.test", phone: "9876543210" },
  items: [{ productId: "bag", name: "Bag", price: 2500, quantity: 2, color: "Forest Green" }],
  total: 4600,
  couponCode: "WELCOME10",
  couponDiscount: 500,
  placedAt: "2026-11-04T05:30:00.000Z",
  status: "pending",
  shippingAddress: "Customer, 12 Test Street, Hyderabad - 500038",
  paymentMethod: "Cash on Delivery",
  paymentStatus: "pending",
};

function invoiceRenderer() {
  const lines = [];
  const positions = [];
  const codes = [];
  const images = [];
  const invoice = load("src/lib/order-invoice.ts", {
    "node:fs/promises": fs,
    "node:path": { default: path },
    "@pdf-lib/fontkit": { default: fontkit },
    "bwip-js/node": {
      default: {
        async toBuffer(options) {
          const bytes = await bwipjs.toBuffer(options);
          codes.push({ options, bytes });
          return bytes;
        },
      },
    },
    "pdf-lib": {
      rgb,
      PDFDocument: {
        async create() {
          const pdf = await PDFDocument.create();
          const addPage = pdf.addPage.bind(pdf);
          pdf.addPage = (...args) => {
            const page = addPage(
              ...args.map((arg) => (Array.isArray(arg) ? Array.from(arg) : arg)),
            );
            const drawText = page.drawText.bind(page);
            const pageNumber = pdf.getPageCount();
            const drawImage = page.drawImage.bind(page);
            page.drawImage = (image, options) => {
              images.push({ pageNumber, ...options });
              assert.ok(options.x >= 36 && options.x + options.width <= 559.29);
              assert.ok(options.y >= 22 && options.y + options.height <= 805.89);
              drawImage(image, options);
            };
            const drawLine = page.drawLine.bind(page);
            page.drawLine = (options) =>
              drawLine({
                ...options,
                start: { ...options.start },
                end: { ...options.end },
              });
            page.drawText = (text, options) => {
              assert.ok(options.y >= 22 && options.y + options.size <= 805.89);
              assert.ok(options.x >= 36);
              assert.ok(options.x + options.font.widthOfTextAtSize(text, options.size) <= 559.29);
              lines.push(text);
              positions.push({
                text,
                pageNumber,
                x: options.x,
                y: options.y,
                width: options.font.widthOfTextAtSize(text, options.size),
              });
              drawText(text, options);
            };
            return page;
          };
          return pdf;
        },
      },
    },
  });
  return { ...invoice, lines, positions, codes, images };
}

test("invoice shows both stacked coupon codes and their combined discount", async () => {
  const invoice = invoiceRenderer();
  await invoice.generateOrderInvoice({
    ...order,
    couponCode: "WELCOME10,TARA10",
    couponDiscount: 1000,
    total: 4100,
  });
  assert.ok(invoice.lines.includes("Coupon (WELCOME10, TARA10)"));
  assert.ok(invoice.lines.includes("-₹1,000.00"));
});

test("generates a real PDF with customer, item, discount and saved COD total", async () => {
  const invoice = invoiceRenderer();
  const bytes = await invoice.generateOrderInvoice(order);
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 2);
  assert.equal(pdf.getTitle(), "Kibana Invoice - ORD-TEST");
  const text = invoice.lines.join("\n");
  for (const expected of [
    "Invoice no: INV-ORD-TEST",
    "Order ID: ORD-TEST",
    "(IST)",
    "Customer",
    "customer@example.test",
    "9876543210",
    "Hyderabad - 500038",
    "PRODUCT DESCRIPTION",
    "QTY",
    "UNIT PRICE",
    "AMOUNT",
    "₹2,500.00",
    "₹5,000.00",
    "Subtotal",
    "Coupon (WELCOME10)",
    "-₹500.00",
    "Additional charges",
    "₹100.00",
    "TOTAL",
    "₹4,600.00",
    "Payment method: Cash on Delivery",
    "Total quantity: 2 item(s)",
    "Thank you for choosing Kibana.",
    "support@kibanalife.com",
  ])
    assert.ok(text.includes(expected), expected);
  assert.doesNotMatch(
    text,
    /Color:|Product ID:|Products:|Currency:|CUSTOMER COPY|GST|Tax amount|Order status|Payment status|Amounts are based|No separate tax|not proof of payment/,
  );
  for (const label of [
    "PACKING / SHIPPING SLIP",
    "PACKING LIST",
    "SHIP FROM / RETURN ADDRESS",
    "SOLD BY",
    "AMOUNT IN WORDS",
    "KIBANA LIFESTYLE PRIVATE LIMITED",
  ]) {
    assert.ok(text.includes(label), label);
  }
});

test("quantity is centered directly beneath its heading and prices align with their headings", async () => {
  for (const quantity of [1, 12]) {
    const invoice = invoiceRenderer();
    await invoice.generateOrderInvoice({
      ...order,
      items: [{ ...order.items[0], quantity }],
      total: 2500 * quantity,
      couponCode: undefined,
      couponDiscount: 0,
    });
    for (const pageNumber of [1, 2]) {
      const heading = invoice.positions.find(
        (entry) => entry.text === "QTY" && entry.pageNumber === pageNumber,
      );
      const value = invoice.positions.find(
        (entry) =>
          entry.pageNumber === pageNumber &&
          entry.text === String(quantity) &&
          Math.abs(entry.x + entry.width / 2 - (heading.x + heading.width / 2)) < 0.01,
      );
      assert.ok(value);
      assert.ok(value.y < heading.y, "Quantity must appear beneath the QTY heading");
      assert.ok(Math.abs(value.x + value.width / 2 - (heading.x + heading.width / 2)) < 0.01);
    }
    for (const label of ["UNIT PRICE", "AMOUNT"]) {
      const priceHeading = invoice.positions.find((entry) => entry.text === label);
      const price = invoice.positions.find(
        (entry) =>
          entry.text.startsWith("₹") &&
          Math.abs(entry.x + entry.width - priceHeading.x - priceHeading.width) < 0.01,
      );
      assert.ok(price, `${label} value must align with its heading`);
    }
  }
});

test("page one is a packing slip and page two is an invoice with confirmed seller details", async () => {
  const invoice = invoiceRenderer();
  await invoice.generateOrderInvoice({ ...order, trackingId: "TRACK-123" });
  const packing = invoice.positions
    .filter((entry) => entry.pageNumber === 1)
    .map((entry) => entry.text)
    .join("\n");
  const billing = invoice.positions
    .filter((entry) => entry.pageNumber === 2)
    .map((entry) => entry.text)
    .join("\n");
  for (const value of [
    "PACKING / SHIPPING SLIP",
    "PACKING LIST",
    "SHIP TO",
    "SHIP FROM / RETURN ADDRESS",
    "Tracking reference: TRACK-123",
    "KIBANA LIFESTYLE PRIVATE LIMITED",
    "Mandi Road, Sultanpur",
    "110030",
    "Page 1 of 2",
  ]) {
    assert.ok(packing.includes(value), value);
  }
  assert.doesNotMatch(packing, /UNIT PRICE|₹|AWB|PREPAID|DELIVERY STATION|GSTIN/);
  for (const value of [
    "ORDER INVOICE",
    "SOLD BY",
    "AMOUNT IN WORDS",
    "Four Thousand Six Hundred Rupees Only",
    "₹4,600.00",
    "Page 2 of 2",
  ]) {
    assert.ok(billing.includes(value), value);
  }
  assert.doesNotMatch(
    billing,
    /GST|PAN No|Tax Rate|Authorized Signatory|amazon|CUSTOMER COPY|Order status|Payment status/,
  );
});

test("amount in words uses Indian numbering and rounds paise correctly", () => {
  const { invoiceAmountInWords } = invoiceRenderer();
  for (const [amount, expected] of [
    [0, "Zero Rupees Only"],
    [3249, "Three Thousand Two Hundred Forty Nine Rupees Only"],
    [1499.5, "One Thousand Four Hundred Ninety Nine Rupees and Fifty Paise Only"],
    [100000, "One Lakh Rupees Only"],
    [10000000, "One Crore Rupees Only"],
    [19.999, "Twenty Rupees Only"],
  ])
    assert.equal(invoiceAmountInWords(amount), expected);
  for (const amount of [-1, NaN, Infinity])
    assert.throws(() => invoiceAmountInWords(amount), /invalid invoice amounts/);
});

test("four identical Data Matrix codes decode to the unique order ID without captions", async () => {
  for (const trackingId of [undefined, "TRACK-123"]) {
    const invoice = invoiceRenderer();
    await invoice.generateOrderInvoice({ ...order, trackingId });
    const matrixCodes = invoice.codes.filter((code) => code.options.bcid === "datamatrix");
    assert.equal(matrixCodes.length, 1, "Render one symbol and reuse it four times");
    for (const code of matrixCodes) {
      const { data, info } = await sharp(code.bytes)
        .resize(420, 420, { kernel: "nearest" })
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const source = new RGBLuminanceSource(new Uint8ClampedArray(data), info.width, info.height);
      const decoded = new DataMatrixReader().decode(new BinaryBitmap(new HybridBinarizer(source)));
      assert.equal(decoded.getText(), order.id);
    }
    const barcode = invoice.codes.find((code) => code.options.bcid === "code128");
    assert.equal(barcode.options.text, trackingId || order.id);
    assert.equal(invoice.images.filter((image) => image.pageNumber === 1).length, 5);
    assert.equal(invoice.images.filter((image) => image.pageNumber === 2).length, 0);
    const matrices = invoice.images.filter((image) => image.width === 105 && image.height === 105);
    assert.equal(matrices.length, 4);
    assert.doesNotMatch(
      invoice.lines.join("\n"),
      /ORDER REFERENCE|INVOICE REFERENCE|PACKING REFERENCE|KIBANA SUPPORT|TRACKING REFERENCE/,
    );
  }
  const first = invoiceRenderer();
  const second = invoiceRenderer();
  await first.generateOrderInvoice(order);
  await second.generateOrderInvoice({ ...order, id: "ORD-OTHER" });
  assert.notDeepEqual(
    first.codes.find((code) => code.options.bcid === "datamatrix").bytes,
    second.codes.find((code) => code.options.bcid === "datamatrix").bytes,
    "Different orders must produce different matrix codes",
  );
});

test("prepaid invoice retains savings without printing payment or order statuses", async () => {
  const invoice = invoiceRenderer();
  await invoice.generateOrderInvoice({
    ...order,
    total: 4400,
    paymentMethod: "UPI",
    paymentStatus: "paid",
  });
  assert.ok(invoice.lines.includes("Additional discount"));
  assert.ok(invoice.lines.includes("-₹100.00"));
  assert.ok(invoice.lines.includes("₹4,400.00"));
  assert.ok(invoice.lines.includes("Payment method: UPI"));
  assert.doesNotMatch(invoice.lines.join("\n"), /Payment status|Order status/);
});

test("guest and legacy orders omit unused discounts and do not invent payment details", async () => {
  const invoice = invoiceRenderer();
  await invoice.generateOrderInvoice({
    ...order,
    user: undefined,
    shippingAddress: undefined,
    paymentMethod: undefined,
    paymentStatus: undefined,
    couponDiscount: undefined,
    couponCode: undefined,
    total: 5000,
  });
  assert.ok(invoice.lines.includes("Guest"));
  assert.ok(invoice.lines.includes("Address not provided"));
  assert.ok(invoice.lines.includes("Payment method: Not provided"));
  assert.ok(
    !invoice.lines.some((line) => line.startsWith("Coupon") || line.startsWith("Additional")),
  );
});

test("long orders stay exactly two pages with every product retained on both pages", async () => {
  const invoice = invoiceRenderer();
  const bytes = await invoice.generateOrderInvoice({
    ...order,
    id: "ORDER".repeat(40),
    shippingAddress: "Address".repeat(100),
    items: Array.from({ length: 60 }, (_, index) => ({
      ...order.items[0],
      name: `[ITEM-${index}] ${"Long product name ".repeat(10)}`,
    })),
    total: 300000,
    couponDiscount: 0,
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 2);
  assert.ok(invoice.lines.includes("Page 2 of 2"));
  for (const pageNumber of [1, 2]) {
    const text = invoice.positions
      .filter((entry) => entry.pageNumber === pageNumber)
      .map((entry) => entry.text)
      .join("\n");
    for (let index = 0; index < 60; index++) {
      assert.ok(text.includes(`[ITEM-${index}]`), `Missing item ${index} on page ${pageNumber}`);
    }
  }
  assert.equal(invoice.lines.filter((line) => line === "PRODUCT DESCRIPTION").length, 2);
  assert.ok(!invoice.lines.includes("CUSTOMER COPY"));
  const matrixImages = invoice.images.filter(
    (image) => image.width === 105 && image.height === 105,
  );
  assert.equal(
    matrixImages.length,
    4,
    "Matrix codes must keep their printable dimensions on long orders",
  );
});

test("invalid saved order amounts fail explicitly rather than generating an invoice", async () => {
  const invoice = invoiceRenderer();
  for (const override of [
    { total: NaN },
    { total: -1 },
    { placedAt: "invalid" },
    { items: [] },
    { couponDiscount: -10 },
    { couponDiscount: 6000 },
    { items: [{ ...order.items[0], quantity: 0 }] },
    { items: [{ ...order.items[0], quantity: 1.5 }] },
    { items: [{ ...order.items[0], price: Infinity }] },
  ]) {
    await assert.rejects(
      invoice.generateOrderInvoice({ ...order, ...override }),
      /invalid invoice/,
    );
  }
});

test("download filenames cannot inject headers or paths and are bounded", () => {
  const { invoiceFilename } = invoiceRenderer();
  assert.equal(invoiceFilename('A/..\\B"\r\n'), "invoice-A____B___.pdf");
  assert.equal(invoiceFilename("X".repeat(200)).length, 112);
});

function routeHarness({ token = "authenticated", savedOrder = order, failure } = {}) {
  const calls = [];
  const errors = [];
  class NextResponse extends Response {
    static json(body, options) {
      return new NextResponse(JSON.stringify(body), {
        ...options,
        headers: { "Content-Type": "application/json" },
      });
    }
  }
  const invoice = invoiceRenderer();
  const route = load(
    "src/app/api/admin/orders/[id]/invoice/route.ts",
    {
      "next/server": { NextResponse },
      "next/headers": {
        cookies: async () => ({ get: () => (token ? { value: token } : undefined) }),
      },
      "@/lib/server-data": {
        async getOrderById(id) {
          calls.push(id);
          if (failure) throw failure;
          return savedOrder;
        },
      },
      "@/lib/order-invoice": invoice,
    },
    { console: { error: (...args) => errors.push(args) } },
  );
  return {
    request: () =>
      route.GET(new Request("https://example.test"), {
        params: Promise.resolve({ id: order.id }),
      }),
    calls,
    errors,
  };
}

test("invoice endpoint requires the existing admin session before reading an order", async () => {
  for (const token of [null, "", "invalid"]) {
    const harness = routeHarness({ token });
    assert.equal((await harness.request()).status, 401);
    assert.equal(harness.calls.length, 0);
  }
});

test("invoice endpoint returns an uncached PDF attachment and reads the order on each request", async () => {
  const harness = routeHarness();
  for (let index = 0; index < 2; index++) {
    const response = await harness.request();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "application/pdf");
    assert.equal(
      response.headers.get("Content-Disposition"),
      'attachment; filename="invoice-ORD-TEST.pdf"',
    );
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    const pdf = await PDFDocument.load(await response.arrayBuffer());
    assert.equal(pdf.getPageCount(), 2);
  }
  assert.equal(harness.calls.length, 2);
});

test("missing orders return 404 and database or rendering failures return logged 500 errors", async () => {
  assert.equal((await routeHarness({ savedOrder: null }).request()).status, 404);
  for (const options of [
    { failure: new Error("Database unavailable") },
    { savedOrder: { ...order, total: NaN } },
  ]) {
    const harness = routeHarness(options);
    const response = await harness.request();
    assert.equal(response.status, 500);
    assert.equal(harness.errors.length, 1);
    assert.ok((await response.json()).error.includes("Could not download"));
  }
});

test("admin order button downloads the attachment, cleans up and displays failures", async () => {
  const states = [];
  let cursor = 0;
  let response = new Response(new Uint8Array([1, 2]), {
    headers: {
      "Content-Disposition": 'attachment; filename="invoice-ORD-TEST.pdf"',
      "Content-Type": "application/pdf",
    },
  });
  const calls = [];
  const links = [];
  const revoked = [];
  const jsx = (type, props) => ({ type, props });
  const client = load(
    "src/components/admin/orders-client.tsx",
    {
      react: {
        useState(initial) {
          const index = cursor++;
          if (!(index in states)) states[index] = initial;
          return [
            states[index],
            (next) => {
              states[index] = typeof next === "function" ? next(states[index]) : next;
            },
          ];
        },
      },
      "react/jsx-runtime": { jsx, jsxs: jsx },
      "lucide-react": Object.fromEntries(
        [
          "Clock",
          "AlertCircle",
          "Truck",
          "CheckCircle",
          "XCircle",
          "ChevronDown",
          "ChevronUp",
          "Search",
          "X",
          "Package",
          "Download",
          "FileText",
          "Loader2",
        ].map((name) => [name, name]),
      ),
      "@/components/ui/responsive-image": { ResponsiveImage: "img" },
    },
    {
      async fetch(url) {
        calls.push(url);
        return response;
      },
      URL: { createObjectURL: () => "blob:invoice", revokeObjectURL: (url) => revoked.push(url) },
      document: {
        createElement() {
          const link = {
            click() {
              this.clicked = true;
            },
            remove() {
              this.removed = true;
            },
          };
          links.push(link);
          return link;
        },
        body: { appendChild() {} },
      },
      setTimeout(callback) {
        callback();
      },
      console: { error() {} },
    },
  );
  function nodes(tree) {
    if (!tree || typeof tree !== "object") return [];
    return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
  }
  function render() {
    cursor = 0;
    return nodes(client.OrdersClient({ orders: [order] }));
  }
  const button = render().find((node) =>
    node.props?.["aria-label"]?.startsWith("Download invoice"),
  );
  const pending = button.props.onClick();
  assert.equal(
    render().find((node) => node.props?.["aria-label"]?.startsWith("Download invoice")).props
      .disabled,
    true,
  );
  await pending;
  assert.equal(calls[0], "/api/admin/orders/ORD-TEST/invoice");
  assert.equal(links[0].download, "invoice-ORD-TEST.pdf");
  assert.equal(links[0].clicked, true);
  assert.equal(links[0].removed, true);
  assert.deepEqual(revoked, ["blob:invoice"]);
  response = new Response(null, { status: 401 });
  await button.props.onClick();
  const alert = render().find((node) => node.props?.role === "alert");
  assert.ok(alert.props.children.includes("session has expired"));
  response = new Response("<html>Sign in</html>", { headers: { "Content-Type": "text/html" } });
  await button.props.onClick();
  assert.ok(
    render()
      .find((node) => node.props?.role === "alert")
      .props.children.includes("did not return an invoice PDF"),
  );
  assert.equal(links.length, 1);
});

test("admin order breakdown explains saved totals without inventing coupon or adjustment details", () => {
  const states = [];
  let cursor = 0;
  const jsx = (type, props) => ({ type, props });
  const { OrdersClient } = load("src/components/admin/orders-client.tsx", {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], () => {}];
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "lucide-react": Object.fromEntries(
      [
        "Clock", "AlertCircle", "Truck", "CheckCircle", "XCircle", "ChevronDown",
        "ChevronUp", "Search", "X", "Package", "Download", "FileText", "Loader2",
      ].map((name) => [name, name]),
    ),
    "@/components/ui/responsive-image": { ResponsiveImage: "img" },
  });
  function nodes(tree) {
    if (!tree || typeof tree !== "object") return [];
    return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
  }
  function text(tree) {
    if (typeof tree === "string" || typeof tree === "number") return String(tree);
    if (Array.isArray(tree)) return tree.map(text).join("");
    return tree && typeof tree === "object" ? text(tree.props?.children) : "";
  }
  function breakdown(value) {
    states[0] = [value];
    states[3] = value.id;
    cursor = 0;
    const tree = OrdersClient({ orders: [value] });
    const details = nodes(tree).find((node) => node.props?.["aria-label"] === "Price breakdown");
    return text(details);
  }
  const stacked = {
    ...order,
    items: [{ ...order.items[0], price: 3999, quantity: 1 }],
    couponCode: "WELCOME10,TARA10",
    couponDiscount: 800,
    total: 3299,
  };
  const result = breakdown(stacked);
  for (const expected of [
    "Subtotal₹3,999",
    "Coupon (WELCOME10, TARA10)-₹800",
    "Other adjustment+₹100",
    "Order Total₹3,299",
  ]) assert.ok(result.includes(expected), expected);

  const legacy = breakdown({ ...stacked, couponCode: undefined, couponDiscount: 0 });
  assert.ok(legacy.includes("Coupon (none recorded)"));
  assert.ok(legacy.includes("Other adjustment-₹700"));
  assert.ok(!legacy.includes("WELCOME10"));

  const missingCode = breakdown({ ...stacked, couponCode: undefined });
  assert.ok(missingCode.includes("Coupon (none recorded)-₹800"));

  const noAdjustment = breakdown({
    ...stacked,
    couponCode: "TARA10",
    couponDiscount: 400,
    total: 3599,
  });
  assert.ok(noAdjustment.includes("Coupon (TARA10)-₹400"));
  assert.ok(!noAdjustment.includes("Other adjustment"));

  const noItems = breakdown({ ...stacked, items: [] });
  assert.ok(noItems.includes("SubtotalUnavailable"));
  assert.ok(!noItems.includes("Other adjustment"));
});
