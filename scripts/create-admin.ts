/* Membuat atau memperbarui akun admin.
   Pemakaian: npm run admin:create -- email@contoh.com "Nama" "kata-sandi-panjang"
   Kata sandi minimal 12 karakter. */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, schema } from "../src/db";
import { hashPassword } from "../src/lib/password";

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) { console.error('Pemakaian: npm run admin:create -- email "Nama" "kata sandi"'); process.exit(1); }
  if (password.length < 12) { console.error("Kata sandi minimal 12 karakter."); process.exit(1); }
  const passwordHash = await hashPassword(password);
  const e = email.trim().toLowerCase();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, e)).limit(1);
  if (u) await db.update(schema.users).set({ name, passwordHash, role: "admin", isBanned: false }).where(eq(schema.users.id, u.id));
  else await db.insert(schema.users).values({ email: e, name, passwordHash, role: "admin" });
  console.log(`Admin ${e} ${u ? "diperbarui" : "dibuat"}.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
