export const KINDS = {
  playback: "Video tidak bisa diputar",
  buffering: "Video macet atau buffering",
  audio_sub: "Suara atau subtitle bermasalah",
  wrong_episode: "Episode salah atau kosong",
  other: "Lainnya",
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (v: string): v is Kind => v in KINDS;

export const STATUS = {
  new: "Baru", in_progress: "Diproses", waiting_user: "Menunggu balasan", resolved: "Selesai", closed: "Ditutup",
} as const;
export type Status = keyof typeof STATUS;
export const isStatus = (v: string): v is Status => v in STATUS;

export const MAX_BODY = 1000;
export const ticketNo = (id: number) => `T-${id}`;

/** Ringkasan perangkat dari User-Agent (tanpa menyimpan UA lengkap). */
export function deviceOf(ua: string): string {
  const mobile = /android|iphone|ipad|mobile/i.test(ua);
  const br = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Browser lain";
  const os = /android/i.test(ua) ? "Android" : /iphone|ipad|ios/i.test(ua) ? "iOS" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "";
  return `${mobile ? "HP" : "Desktop"} · ${os ? os + " · " : ""}${br}`;
}

