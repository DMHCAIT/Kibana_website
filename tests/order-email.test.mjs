import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/email.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});

async function render(overrides = {}) {
  let mail;
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require(name) {
      assert.equal(name, "nodemailer");
      return {
        default: {
          createTransport: () => ({
            sendMail: async (options) => {
              mail = options;
            },
          }),
        },
      };
    },
    process: { env: { SMTP_EMAIL: "sender@example.test", SMTP_PASSWORD: "test-password" } },
    console: { log() {}, error() {} },
    setTimeout() {},
  });
  const sent = await exports.sendOrderConfirmationEmail({
    email: "customer@example.test",
    name: "Customer",
    orderId: "ORD-TEST",
    items: [{ name: "Halo Mini - Forest Green", price: 2399, quantity: 1 }],
    subtotal: 9897,
    shipping: 0,
    codCharges: 100,
    couponCode: "B2G1",
    couponDiscount: 2399,
    onlinePaymentDiscount: 0,
    total: 7598,
    paymentMethod: "Cash on Delivery",
    shippingAddress: "Customer, 12 Test Street, Hyderabad - 500038, Phone: 9876543210",
    placedAt: "2026-11-02T13:00:00.000Z",
    ...overrides,
  });
  assert.equal(sent, true);
  return mail.html;
}

test("COD email matches checkout price labels and explains the amount due on delivery", async () => {
  const html = await render();
  for (const value of [
    "Price details",
    "Subtotal",
    "₹9,897",
    "Shipping",
    "FREE",
    "COD charges",
    "₹100",
    "Coupon (B2G1)",
    "-₹2,399",
    "Total payable",
    "₹7,598",
    "Including all applicable charges",
    "Delivering to",
    "Hyderabad - 500038",
    "9876543210",
  ]) {
    assert.ok(html.includes(value), value);
  }
  assert.ok(html.includes("Includes ₹100 extra for COD. Pay ₹7,598 when your order arrives."));
  assert.ok(!html.includes("Prepaid discount"));
  assert.ok(!html.includes("Cash on delivery fee"));
});

for (const paymentMethod of ["UPI", "Debit / Credit Card"]) {
  test(`${paymentMethod} email shows prepaid savings without COD charges`, async () => {
    const html = await render({
      paymentMethod,
      codCharges: 0,
      onlinePaymentDiscount: 100,
      total: 7398,
    });
    assert.ok(html.includes("Prepaid discount"));
    assert.ok(html.includes("-₹100"));
    assert.ok(html.includes("₹7,398"));
    assert.ok(html.includes("Your ₹100 prepaid discount is included in the total above."));
    assert.ok(!html.includes("COD charges"));
    assert.ok(!html.includes("extra for COD"));
  });
}

test("email omits unused coupon rows and safely renders customer and product details", async () => {
  const html = await render({
    name: "<Customer>",
    items: [{ name: "Bag & <Colour>", price: 500, quantity: 2 }],
    shippingAddress: "<Address>\nCity & State",
    couponCode: null,
    couponDiscount: 0,
  });

  assert.ok(!html.includes(">Coupon"));
  assert.ok(html.includes("&lt;Customer&gt;"));
  assert.ok(html.includes("Bag &amp; &lt;Colour&gt;"));
  assert.ok(html.includes("&lt;Address&gt;\nCity &amp; State"));
  assert.ok(html.includes("₹1,000"));
  assert.ok(html.includes("max-width: 480px"));
});

test("email shows both stacked coupon codes and their combined discount", async () => {
  const html = await render({
    couponCode: "WELCOME10,TARA10",
    couponDiscount: 1980,
  });
  assert.ok(html.includes("Coupon (WELCOME10, TARA10)"));
  assert.ok(html.includes("-₹1,980"));
});
