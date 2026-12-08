import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import bwipjs from "bwip-js/node";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type RGB } from "pdf-lib";
import type { AdminOrder } from "@/lib/server-data";

const SELLER_NAME = "KIBANA LIFESTYLE PRIVATE LIMITED";
const SELLER_ADDRESS =
  "2nd Floor, Khatana Farm Building, 581/2, Mandi Road, Sultanpur\nNew Delhi, Delhi - 110030\nIndia";

export function invoiceFilename(orderId: string): string {
  return `invoice-${orderId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100)}.pdf`;
}

export function invoiceAmountInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
    throw new Error("The saved order has invalid invoice amounts.");
  }
  const small = [
    "Zero",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];
  function words(value: number): string {
    if (value < 20) return small[value];
    if (value < 100) {
      return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${small[value % 10]}` : ""}`;
    }
    for (const [unit, label] of [
      [10000000, "Crore"],
      [100000, "Lakh"],
      [1000, "Thousand"],
      [100, "Hundred"],
    ] as const) {
      if (value >= unit) {
        return `${words(Math.floor(value / unit))} ${label}${value % unit ? ` ${words(value % unit)}` : ""}`;
      }
    }
    throw new Error("The saved order has invalid invoice amounts.");
  }
  const paise = Math.round(amount * 100);
  return `${words(Math.floor(paise / 100))} Rupees${paise % 100 ? ` and ${words(paise % 100)} Paise` : ""} Only`;
}

export async function generateOrderInvoice(order: AdminOrder): Promise<Uint8Array> {
  const discount = order.couponDiscount ?? 0;
  if (
    !order.id ||
    !Number.isFinite(new Date(order.placedAt).getTime()) ||
    !Number.isFinite(order.total) ||
    order.total < 0 ||
    !Number.isSafeInteger(Math.round(order.total * 100)) ||
    !Number.isFinite(discount) ||
    discount < 0 ||
    !Array.isArray(order.items) ||
    order.items.length === 0 ||
    order.items.some(
      (item) =>
        !item.name ||
        !Number.isFinite(item.price) ||
        item.price < 0 ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0 ||
        !Number.isSafeInteger(Math.round(item.price * item.quantity * 100)),
    )
  ) {
    throw new Error("The saved order has invalid invoice details.");
  }
  const subtotal = order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (!Number.isSafeInteger(Math.round(subtotal * 100)) || discount > subtotal) {
    throw new Error("The saved order has invalid invoice amounts.");
  }

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regularBytes, boldBytes] = await Promise.all(
    ["Poppins-Regular.ttf", "Poppins-SemiBold.ttf"].map((filename) =>
      readFile(path.join(process.cwd(), "public", "poppins", filename)),
    ),
  );
  const regular = await pdf.embedFont(regularBytes, { subset: true });
  const bold = await pdf.embedFont(boldBytes, { subset: true });
  pdf.setTitle(`Kibana Invoice - ${order.id}`);
  pdf.setAuthor(SELLER_NAME);
  pdf.setCreationDate(new Date(order.placedAt));

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 36;
  const width = pageWidth - margin * 2;
  const black = rgb(0.08, 0.08, 0.08);
  const gray = rgb(0.92, 0.92, 0.92);
  const money = (amount: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(amount);
  const date = new Date(order.placedAt).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const address = order.shippingAddress || "Address not provided";
  const customer = [
    order.user?.name || "Guest",
    ...(order.user?.email ? [order.user.email] : []),
    ...(order.user?.phone ? [`Phone: ${order.user.phone}`] : []),
  ];
  const payment = `Payment method: ${order.paymentMethod || "Not provided"}`;
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const matrixImage = await pdf.embedPng(
    await bwipjs.toBuffer({
      bcid: "datamatrix",
      text: order.id,
      scale: 4,
      paddingwidth: 4,
      paddingheight: 4,
      backgroundcolor: "FFFFFF",
    }),
  );
  const matrixCount = 4;
  const barcode = await pdf.embedPng(
    await bwipjs.toBuffer({
      bcid: "code128",
      text: order.trackingId || order.id,
      scale: 3,
      height: 18,
      paddingwidth: 12,
      paddingheight: 4,
      backgroundcolor: "FFFFFF",
    }),
  );

  type Drawing =
    | { kind: "text"; value: string; x: number; top: number; size: number; face: PDFFont }
    | { kind: "box"; x: number; top: number; width: number; height: number; fill?: RGB }
    | { kind: "image"; image: PDFImage; x: number; top: number; width: number; height: number };

  // Measure each complete document before drawing, so every order stays exactly two pages.
  function documentPage(title: string, pageNumber: number) {
    const drawings: Drawing[] = [];
    let top = 0;
    let matrixTop: number | null = null;

    function text(value: string, x: number, at: number, size = 9, face = regular) {
      drawings.push({ kind: "text", value, x, top: at, size, face });
    }
    function box(x: number, at: number, boxWidth: number, height: number, fill?: RGB) {
      drawings.push({ kind: "box", x, top: at, width: boxWidth, height, fill });
    }
    function wrap(value: string, availableWidth: number, size = 9, face = regular): string[] {
      const lines: string[] = [];
      for (const paragraph of value.replace(/\r\n?/g, "\n").split("\n")) {
        let line = "";
        for (const character of paragraph.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")) {
          if (face.widthOfTextAtSize(line + character, size) > availableWidth) {
            const space = line.lastIndexOf(" ");
            if (space > 0) {
              lines.push(line.slice(0, space));
              line = line.slice(space + 1);
            } else {
              lines.push(line);
              line = "";
            }
          }
          line += character;
        }
        lines.push(line);
      }
      return lines;
    }
    function paragraph(value: string, size = 9, face = regular) {
      for (const line of wrap(value, width, size, face)) {
        text(line, 0, top, size, face);
        top += size + 5;
      }
    }
    function columns(
      leftTitle: string,
      left: string[],
      rightTitle: string,
      right: string[],
      size = 9,
    ) {
      const gap = 20;
      const colWidth = (width - gap) / 2;
      const leftLines = left.flatMap((value) => wrap(value, colWidth - 20, size));
      const rightLines = right.flatMap((value) => wrap(value, colWidth - 20, size));
      const height = Math.max(leftLines.length, rightLines.length) * (size + 5) + 40;
      box(0, top, colWidth, height);
      box(colWidth + gap, top, colWidth, height);
      text(leftTitle, 10, top + 10, 10, bold);
      text(rightTitle, colWidth + gap + 10, top + 10, 10, bold);
      leftLines.forEach((line, index) => text(line, 10, top + 31 + index * (size + 5), size));
      rightLines.forEach((line, index) =>
        text(line, colWidth + gap + 10, top + 31 + index * (size + 5), size),
      );
      top += height + 16;
    }
    function table(withPrices: boolean) {
      const edges = withPrices ? [0, 26, 264, 307, 410, width] : [0, 26, width - 54, width];
      const labels = withPrices
        ? ["#", "PRODUCT DESCRIPTION", "QTY", "UNIT PRICE", "AMOUNT"]
        : ["#", "PRODUCT DESCRIPTION", "QTY"];
      const qtyIndex = 2;
      const rowStart = top;
      box(0, top, width, 27, gray);
      labels.forEach((label, index) => {
        const textWidth = bold.widthOfTextAtSize(label, 7);
        const x =
          index === qtyIndex
            ? (edges[index] + edges[index + 1] - textWidth) / 2
            : index > qtyIndex
              ? edges[index + 1] - 6 - textWidth
              : edges[index] + 6;
        text(label, x, top + 9, 7, bold);
      });
      top += 27;
      order.items.forEach((item, index) => {
        const lines = wrap(item.name, edges[2] - edges[1] - 12, 9);
        const height = lines.length * 14 + 16;
        box(0, top, width, height);
        text(String(index + 1), 6, top + 8, 8);
        lines.forEach((line, lineIndex) => text(line, edges[1] + 6, top + 8 + lineIndex * 14));
        const qty = String(item.quantity);
        const qtyWidth = regular.widthOfTextAtSize(qty, 9);
        if (qtyWidth > edges[3] - edges[2] - 12) {
          throw new Error("The saved order has invalid invoice quantities.");
        }
        text(qty, (edges[2] + edges[3] - qtyWidth) / 2, top + 8);
        if (withPrices) {
          [money(item.price), money(item.price * item.quantity)].forEach((value, col) => {
            const right = edges[col + 4];
            let size = 9;
            while (size > 5 && regular.widthOfTextAtSize(value, size) > right - edges[col + 3] - 12)
              size -= 0.5;
            if (regular.widthOfTextAtSize(value, size) > right - edges[col + 3] - 12) {
              throw new Error("The saved order has invalid invoice amounts.");
            }
            text(value, right - 6 - regular.widthOfTextAtSize(value, size), top + 8, size);
          });
        }
        top += height;
      });
      for (let index = 1; index < edges.length - 1; index++) {
        box(edges[index], rowStart, 0, top - rowStart);
      }
      top += 16;
    }
    function heading(value: string) {
      paragraph(value, 10, bold);
      top += 6;
    }
    function totals() {
      const adjustment = Math.round((order.total - subtotal + discount) * 100) / 100;
      const rows: [string, string][] = [["Subtotal", money(subtotal)]];
      if (discount > 0)
        rows.push([
          `Coupon${order.couponCode ? ` (${order.couponCode.replace(",", ", ")})` : ""}`,
          `-${money(discount)}`,
        ]);
      if (adjustment !== 0)
        rows.push([
          adjustment > 0 ? "Additional charges" : "Additional discount",
          money(adjustment),
        ]);
      rows.push(["TOTAL", money(order.total)]);
      rows.forEach(([label, value], index) => {
        const last = index === rows.length - 1;
        box(width / 2, top, width / 2, 26, last ? gray : undefined);
        text(label, width / 2 + 10, top + 8, 9, last ? bold : regular);
        const face = last ? bold : regular;
        text(value, width - 6 - face.widthOfTextAtSize(value, 9), top + 8, 9, face);
        top += 26;
      });
      top += 16;
    }

    text("KIBANA", 0, top, 26, bold);
    text("kibanalife.com", 0, 36, 8);
    text(title, width - bold.widthOfTextAtSize(title, 15), 7, 15, bold);
    box(0, 54, width, 0);
    top = 72;

    if (pageNumber === 1) {
      drawings.push({
        kind: "image",
        image: barcode,
        x: 0,
        top,
        width: 310,
        height: 65,
      });
      const barcodeLabel = order.trackingId ? "Tracking reference" : "Order reference";
      const barcodeText = `${barcodeLabel}: ${order.trackingId || order.id}`;
      wrap(barcodeText, 310, 9, bold).forEach((line, index) =>
        text(line, 0, top + 70 + index * 14, 9, bold),
      );
      const labelLines = wrap(barcodeText, 310, 9, bold).length;
      box(330, top, width - 330, 32);
      text("KIBANA DISPATCH", 342, top + 10, 11, bold);
      box(330, top + 40, width - 330, 32);
      text("PACKING SLIP", 342, top + 50, 11, bold);
      top += Math.max(82, 70 + labelLines * 14) + 16;
      columns(
        "SHIP TO",
        [...customer, address],
        "ORDER / PACKAGE DETAILS",
        [
          `Order ID: ${order.id}`,
          `Order date: ${date} (IST)`,
          payment,
          `Total quantity: ${quantity} item(s)`,
          ...(order.trackingId ? [`Tracking reference: ${order.trackingId}`] : []),
        ],
        10,
      );
      matrixTop = top;
      heading("SHIP FROM / RETURN ADDRESS");
      paragraph(SELLER_NAME, 10, bold);
      paragraph(SELLER_ADDRESS);
      top += 16;
      heading("PACKING LIST");
      table(false);
      paragraph(`Total quantity: ${quantity} item(s)`, 10, bold);
      top += 20;
      paragraph("For order assistance, contact support@kibanalife.com.", 9);
    } else {
      columns("SOLD BY", [SELLER_NAME, SELLER_ADDRESS], "SHIP TO", [...customer, address]);
      columns(
        "INVOICE DETAILS",
        [`Invoice no: INV-${order.id}`, `Invoice date: ${date} (IST)`],
        "ORDER DETAILS",
        [`Order ID: ${order.id}`, payment],
      );
      heading("PURCHASE DETAILS");
      table(true);
      totals();
      heading("AMOUNT IN WORDS");
      paragraph(invoiceAmountInWords(order.total), 10, bold);
      top += 14;
      paragraph(`Issued by ${SELLER_NAME}`, 9, bold);
      top += 14;
      paragraph("Thank you for choosing Kibana.", 10, bold);
      paragraph("For order assistance, contact support@kibanalife.com.", 8);
    }
    const page = pdf.addPage([pageWidth, pageHeight]);
    const matrixHeight = matrixTop === null ? 0 : 129;
    const scale = Math.min(1, (pageHeight - margin - 72 - matrixHeight) / top);
    const originX = margin + (width - width * scale) / 2;
    for (const drawing of drawings) {
      const at =
        drawing.top * scale + (matrixTop !== null && drawing.top >= matrixTop ? matrixHeight : 0);
      if (drawing.kind === "text") {
        page.drawText(drawing.value, {
          x: originX + drawing.x * scale,
          y: pageHeight - margin - at - drawing.size * scale,
          size: drawing.size * scale,
          font: drawing.face,
          color: black,
        });
      } else if (drawing.kind === "box") {
        page.drawRectangle({
          x: originX + drawing.x * scale,
          y: pageHeight - margin - at - drawing.height * scale,
          width: drawing.width * scale,
          height: drawing.height * scale,
          borderColor: black,
          borderWidth: 0.6 * scale,
          ...(drawing.fill ? { color: drawing.fill } : {}),
        });
      } else {
        page.drawImage(drawing.image, {
          x: originX + drawing.x * scale,
          y: pageHeight - margin - at - drawing.height * scale,
          width: drawing.width * scale,
          height: drawing.height * scale,
        });
      }
    }
    if (matrixTop !== null) {
      // Keep matrix codes at a fixed printable size when long packing lists are scaled.
      const at = matrixTop * scale;
      const size = 105;
      const gap = (width - matrixCount * size) / (matrixCount - 1);
      for (let index = 0; index < matrixCount; index++) {
        const x = margin + index * (size + gap);
        page.drawImage(matrixImage, {
          x,
          y: pageHeight - margin - at - size - 12,
          width: size,
          height: size,
        });
      }
    }
    page.drawText(`KIBANA | ${pageNumber === 1 ? "Packing / shipping slip" : "Order invoice"}`, {
      x: margin,
      y: 29,
      size: 8,
      font: regular,
      color: black,
    });
    const footer = `Page ${pageNumber} of 2`;
    page.drawText(footer, {
      x: pageWidth - margin - regular.widthOfTextAtSize(footer, 8),
      y: 29,
      size: 8,
      font: regular,
      color: black,
    });
  }
  documentPage("PACKING / SHIPPING SLIP", 1);
  documentPage("ORDER INVOICE", 2);
  return pdf.save();
}
