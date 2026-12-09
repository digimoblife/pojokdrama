/* Fungsi murni analitik (PRD 10.3): pengenalan bot, jenis perangkat, dan pengelompokan sumber kunjungan.
   Tanpa akses database agar mudah diuji. */

const NAMED_BOTS: [RegExp, string][] = [
  [/googlebot|google-inspectiontool|googleother|storebot-google|adsbot-google|mediapartners-google|apis-google|feedfetcher-google/i, "Googlebot"],
  [/bingbot|bingpreview|msnbot|adidxbot/i, "Bingbot"],
  [/yandex/i, "YandexBot"],
  [/baiduspider/i, "Baiduspider"],
  [/duckduckbot|duckassistbot/i, "DuckDuckBot"],
  [/applebot/i, "Applebot"],
  [/facebookexternalhit|facebookcatalog|meta-externalagent/i, "Facebook"],
  [/twitterbot/i, "Twitterbot"],
  [/gptbot|chatgpt-user|oai-searchbot/i, "OpenAI"],
  [/claudebot|claude-web|anthropic-ai/i, "Anthropic"],
  [/perplexitybot/i, "PerplexityBot"],
  [/ahrefsbot/i, "AhrefsBot"],
  [/semrushbot/i, "SemrushBot"],
  [/bytespider/i, "Bytespider"],
];
const GENERIC_BOT = /bot\b|bot\/|crawl|spider|slurp|scrapy|headless|lighthouse|pagespeed|python|curl\/|wget|httpclient|okhttp|go-http|java\/|node-fetch|axios|undici|preview|monitor|uptime|whatsapp|telegram|discord|skype|embedly|quora link/i;

/** Nama bot, atau null bila User-Agent tampak seperti browser manusia. */
export function botName(ua: string): string | null {
  if (!ua.trim()) return "Tanpa User-Agent";
  for (const [re, name] of NAMED_BOTS) if (re.test(ua)) return name;
  return GENERIC_BOT.test(ua) ? "Lainnya" : null;
}

export type Device = "mobile" | "tablet" | "desktop";
export function deviceOf(ua: string): Device {
  if (/ipad|tablet|kindle|silk|playbook|android(?!.*mobi)/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

export type RefGroup = "search" | "direct" | "social" | "other" | "internal";

const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|yahoo\.[a-z.]+|duckduckgo\.com|yandex\.[a-z.]+|baidu\.com|ecosia\.org|search\.brave\.com|startpage\.com|qwant\.com|naver\.com|seznam\.cz)$/i;
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|t\.co|twitter\.com|x\.com|tiktok\.com|youtube\.com|youtu\.be|reddit\.com|pinterest\.[a-z.]+|linkedin\.com|lnkd\.in|threads\.net|whatsapp\.com|wa\.me|t\.me|telegram\.org|line\.me|discord\.com|discord\.gg|kaskus\.co\.id)$/i;
const SEARCH_SRC = /^(google|bing|yahoo|duckduckgo|yandex|baidu|ecosia|brave)$/i;
const SOCIAL_SRC = /^(facebook|fb|instagram|ig|twitter|x|tiktok|youtube|reddit|pinterest|linkedin|threads|whatsapp|wa|telegram|tg|line|discord)$/i;
const KEYWORD_PARAMS = ["q", "p", "query", "text", "wd", "keyword"];

export type Source = { group: RefGroup; host: string | null; keyword: string | null; utm: Record<string, string> | null };

/** Kelompokkan asal kunjungan dari Referer dan parameter UTM. `siteHost` = host situs ini (kunjungan internal). */
export function classifySource(referrer: string, search: string, siteHost: string): Source {
  let host: string | null = null, keyword: string | null = null;
  try {
    if (referrer) {
      const u = new URL(referrer);
      host = u.hostname.replace(/^www\./, "").toLowerCase();
      for (const k of KEYWORD_PARAMS) {
        const v = u.searchParams.get(k)?.trim();
        if (v) { keyword = v.slice(0, 100).toLowerCase(); break; }
      }
    }
  } catch { host = null; }

  const utm: Record<string, string> = {};
  try {
    const sp = new URLSearchParams(search);
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) {
      const v = sp.get(k)?.trim();
      if (v) utm[k] = v.slice(0, 80).toLowerCase();
    }
  } catch { /* abaikan query rusak */ }
  const hasUtm = Object.keys(utm).length > 0;

  const site = siteHost.replace(/^www\./, "").toLowerCase();
  if (host && host === site && !hasUtm) return { group: "internal", host: null, keyword: null, utm: null };

  let group: RefGroup;
  if (hasUtm && utm.utm_source) group = SEARCH_SRC.test(utm.utm_source) ? "search" : SOCIAL_SRC.test(utm.utm_source) ? "social" : "other";
  else if (!host || host === site) group = "direct";
  else if (SEARCH.test(host)) group = "search";
  else if (SOCIAL.test(host)) group = "social";
  else group = "other";
  return { group, host: host === site ? null : host, keyword: group === "search" ? keyword : null, utm: hasUtm ? utm : null };
}

/** Jenis halaman dan slug judul dari path publik. */
export function pageOf(path: string): { kind: "series" | "film" | "other"; slug: string | null } {
  const m = /^\/(series|film)\/([a-z0-9-]+)\/?$/i.exec(path);
  return m ? { kind: m[1].toLowerCase() as "series" | "film", slug: m[2].toLowerCase() } : { kind: "other", slug: null };
}

/** Path yang disimpan: tanpa query, maksimal 200 karakter. */
export function cleanPath(p: unknown): string | null {
  if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("//")) return null;
  return p.split(/[?#]/)[0].slice(0, 200) || "/";
}
