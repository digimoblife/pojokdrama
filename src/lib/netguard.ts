import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/* Alamat jaringan internal tidak boleh diambil (mencegah SSRF ke layanan lain di VPS). */
const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(net, bits, "ipv4");
// Catatan: jangan menambah ::ffff:0:0/96 di sini. BlockList Node mencocokkannya dengan SEMUA alamat IPv4.
// Alamat IPv4-mapped diperiksa sebagai IPv4 di isBlocked().
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) blocked.addSubnet(net, bits, "ipv6");

export function isBlocked(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return blocked.check(mapped[1], "ipv4");
  return isIP(address) === 6 ? blocked.check(address, "ipv6") : blocked.check(address, "ipv4");
}

export async function assertPublic(u: URL) {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("URL harus http atau https");
  if (u.username || u.password) throw new Error("URL tidak boleh berisi kredensial");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  if (!addrs.length) throw new Error("Nama host tidak ditemukan");
  for (const a of addrs) if (isBlocked(a.address)) throw new Error("Alamat jaringan internal ditolak");
}

