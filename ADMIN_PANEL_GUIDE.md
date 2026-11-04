# Admin Panel - Product Management Guide

## Order invoice downloads

Open **Admin > Orders** and click **Download Invoice** on an order to save its PDF.
Invoices are available as soon as an order is saved, including pending and COD orders.
Every download contains **exactly two A4 pages** in a print-friendly black-and-white layout:

1. **Packing / shipping slip:** recipient and shipping address, order date and ID,
   payment method, saved tracking reference (when available), confirmed ship-from /
   return address, and a complete packing list with quantities.
2. **Order invoice:** seller and recipient details, invoice number and date (IST),
   order ID, payment method, products, quantities, unit prices, coupon discounts,
   additional charges or discounts, final total in INR, and amount in words.

The confirmed seller is **KIBANA LIFESTYLE PRIVATE LIMITED**, 2nd Floor,
Khatana Farm Building, 581/2, Mandi Road, Sultanpur, New Delhi, Delhi - 110030, India.
Each page is measured and scaled to fit when necessary, retaining every product.
Very large orders use smaller text to satisfy the exact two-page requirement.
The shipping slip includes a real Code 128 barcode (saved tracking reference or order
ID) and four identical, scannable **Data Matrix** codes matching the supplied
reference style. All four encode the same unique saved order ID and have no
captions underneath. Different orders generate different symbols. Codes are
generated locally and do not send customer data to an external service. Matrix
codes retain a fixed printable size even for long orders.
The shipping slip is a packing document, not an integrated courier label: it does
not invent AWB numbers, package weight, delivery dates, or courier routing codes.
Product descriptions show only the product name, without separate color or product
ID lines. Product-count and currency labels are omitted. Quantities are centered
under QTY, and prices are right-aligned with their column headings.
The "CUSTOMER COPY" label is not printed.
Order and payment statuses are not printed. The invoice is only downloaded from
the admin panel; it is not attached to customer emails.

Downloads require an active admin session and read the saved order directly from the
database. Failed downloads display an error on the orders page.

The current order schema does not store a separate shipping, COD charge, or prepaid
discount breakdown. Differences between the subtotal after coupons and the saved
total are labelled **Additional charges** or **Additional discount**. As requested,
no GST amounts, tax-invoice claims, PAN/GSTIN, or fabricated signatures appear.
If a statutory tax invoice is needed later, verified seller and tax details must
be supplied and stored.

## ✅ What I've Added

I've enhanced your admin panel with the following improvements:

### 1. **Product Title Field for Each Variant** ✨ NEW

- Added a "Product Title (Display Name)" field for each color variant
- This allows you to set custom display names for each variant (e.g., "Lekha Envelope Vegan Leather Zip Around Women's Wallet - [Wine]")
- The title will appear on the website instead of the generic product name

### 2. **Stock Management** (Already Existed - Now Confirmed)

- Toggle button to mark variants as "In Stock" or "Out of Stock"
- Stock Quantity field to specify how many items are available
- When a variant is marked "Out of Stock", it will display correctly on the website

### 3. **Automatic Display Updates**

- All changes made in the admin panel are automatically saved to the database
- Website updates reflect these changes immediately (no manual sync needed)
- Out of stock products show an overlay on product images with "OUT OF STOCK" text

---

## 📋 How to Use

### **Step 1: Log in to Admin Panel**

- Go to: `http://localhost:3001/admin/products`
- Login with your admin credentials (password: `Kibana@2026`)

### **Step 2: Edit Product Titles**

**For the main product name:**

1. Click on the product you want to edit
2. In the "Basic Information" section, update the "Product Name" field
3. Click "Save Product"

**For variant-specific titles:**

1. Click on a product to edit
2. Scroll down to the "Color Variants" section
3. Click on the color variant you want to edit (e.g., "wine", "milky blue")
4. The variant details panel will expand showing:
   - **Product Title (Display Name)** - NEW FIELD! Enter the custom title here
   - **Variant Image** - Change the image for this color
   - **Stock Quantity** - Set how many are available
   - **Stock Status** - Toggle between "In Stock" / "Out of Stock"
5. Make your changes
6. Scroll back to the top and click "Save Product"

### **Step 3: Manage Stock Status**

For each color variant:

1. Click on the variant to expand its details
2. Look for the stock toggle button showing either:
   - 🟢 **In Stock** (green) - Product is available
   - 🔴 **Out of Stock** (red) - Product is not available
3. Click the toggle to change the status
4. Set the "Stock Quantity" number
5. Save the product

### **Step 4: Verify Changes on Website**

After saving in the admin panel:

1. **Check product title:**
   - Go to `http://localhost:3001/shop/product-slug?color=wine`
   - The custom title should appear at the top of the product page
   - It also appears in the "You may also like" section

2. **Check out of stock display:**
   - If you marked a variant as out of stock
   - You'll see: ❌ "OUT OF STOCK" overlay on product image
   - The "Add to Cart" button will be disabled and show "Out of Stock"
   - The quantity selector will be hidden

3. **Check related products:**
   - Scroll to "You may also like" section
   - All variant names should show the custom titles you set

---

## 🔄 Current Status

**All 14 products have been synced to the Supabase database with:**

- ✅ Updated product names for wine variant and others
- ✅ Color variant metadata
- ✅ Stock quantity and status
- ✅ Product images and gallery

**Website is reading from:** 🗄️ Supabase PostgreSQL Database
**Not from:** 📄 JSON files (these are fallback only)

---

## ⚙️ Technical Details

### Fields Now Editable in Admin:

```
Product Level:
- Product Name
- Description
- Price & Compare At Price
- Category, Gender, Tags
- Features & Specifications

Variant Level (Per Color):
- Color/Variant Name
- Product Title (Display Name) ← NEW!
- Variant Image
- Gallery Images
- Stock Quantity
- In Stock Status (Toggle)
```

### How Changes Are Saved:

1. Admin makes change → Form validates → Auto-saves to database
2. Database updates → Website reads latest data
3. Website displays updated info immediately

### Database Table:

- Table: `products`
- Column: `color_variants` (JSON array)
- Each variant in the array includes:
  - `color` - Color name
  - `slug` - Color slug
  - `productTitle` - Display name (NEW!)
  - `stockQty` - Number in stock
  - `inStock` - Boolean (true/false)
  - `image` - Variant main image
  - `gallery` - Array of gallery images

---

## 🐛 Troubleshooting

### "Changes not showing on website?"

1. Check if you clicked "Save Product" (button at top right)
2. Wait 2-3 seconds for database to process
3. Refresh website page (Ctrl+Shift+R for hard refresh)
4. Check browser console for errors (F12)

### "Stock status toggle not working?"

1. Make sure you're clicking the toggle button (green/red)
2. Verify the product saved successfully (look for green checkmark)
3. Check the stock quantity field is set to a number > 0

### "Custom titles not appearing in related products?"

1. Verify you saved the product
2. Check that the variant's color slug matches the URL parameter
3. Clear browser cache and refresh (Ctrl+Shift+R)

---

## 📝 Example: Update Wine Variant

**Task:** Change Lekha Wallet wine variant to show as "Sold Out"

**Steps:**

1. Go to Admin → Products
2. Click on "Lekha Wallet" product
3. Scroll to "Color Variants" section
4. Click on "wine" variant
5. In expanded panel:
   - See the red toggle showing "Out of Stock"
   - Click it to toggle (if it says "In Stock", click to change to "Out of Stock")
   - Verify Stock Quantity is set
6. Scroll to top → Click "Save Product"
7. Go to website `localhost:3001/shop/lekha-wallet?color=wine`
8. You should see "OUT OF STOCK" overlay on the product image

---

## ✨ Best Practices

1. **Always fill in Product Titles** for each variant so customers see meaningful names
2. **Keep Stock Quantities Updated** - Update regularly as inventory changes
3. **Use meaningful color names** - "Wine", "Milky Blue" instead of "color-1", "color-2"
4. **Test on website** - After changes, check the website to confirm they appear
5. **Monitor "Out of Stock"** - Review regularly and update when items are back in stock

---

## 📞 Need Help?

If something isn't working:

1. Check the browser console (F12 → Console tab) for error messages
2. Check that database connection is working (should see products list)
3. Ensure you're logged in (admin_token cookie is set)
4. Try refreshing the admin page and making changes again
