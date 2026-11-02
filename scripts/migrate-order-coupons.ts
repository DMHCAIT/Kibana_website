import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local" });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required to add order coupon columns.");

const sql = postgres(databaseUrl, { ssl: "require", prepare: false, max: 1 });

async function main() {
  try {
    await sql.begin(async (transaction) => {
      await transaction`SET LOCAL lock_timeout = '5s'`;
      await transaction`
        ALTER TABLE "orders"
          ADD COLUMN IF NOT EXISTS "coupon_code" text,
          ADD COLUMN IF NOT EXISTS "coupon_discount" integer NOT NULL DEFAULT 0
      `;
    });
    console.log("Order coupon columns are ready. Existing orders are preserved.");
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error("Failed to add order coupon columns:", error);
  process.exitCode = 1;
});
