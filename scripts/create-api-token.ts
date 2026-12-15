/* Fallback pemulihan: membuat token integrasi dari server bila dashboard admin tidak bisa dibuka.
   Pemakaian: npm run api:token -- "Muse produksi" catalog:read,catalog:preview [hari-berlaku]
   Token dicetak sekali; simpan di secret manager. */
import "dotenv/config";
import { createToken, SCOPES, type Scope } from "../src/lib/catalog-api/tokens";

async function main() {
  const [name, scopeArg, daysArg] = process.argv.slice(2);
  const scopes = (scopeArg ?? "").split(",").map((s) => s.trim()).filter(Boolean) as Scope[];
  if (!name || !scopes.length || scopes.some((s) => !SCOPES.includes(s))) {
    console.error(`Pemakaian: npm run api:token -- "nama" ${SCOPES.join(",")} [hari]`);
    process.exit(1);
  }
  const days = daysArg ? parseInt(daysArg, 10) : 90;
  const { token } = await createToken({ name, scopes, expiresAt: days ? new Date(Date.now() + days * 864e5) : null, adminId: null });
  console.log(token);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
