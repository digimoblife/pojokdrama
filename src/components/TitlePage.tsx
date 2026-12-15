import Link from "next/link";
import { notFound } from "next/navigation";
import { Poster, Row } from "./Poster";
import { getTitle, posterSrc, relatedTitles, singleQuality, titleHref } from "@/lib/titles";
import { getSettings } from "@/lib/settings";
import { Player } from "./Player";
import { AgeGate } from "./AgeGate";
import { ADULT_CATEGORY, ageOk } from "@/lib/age";
import { EpisodeList } from "./EpisodeList";
import { FavButton } from "./FavButton";
import { JsonLd } from "./JsonLd";
import { SITE_NAME, SITE_URL } from "@/lib/config";
import { tidyOverview } from "@/lib/seo";
import { genresOfTags } from "@/lib/hubs";
import { scheduleText } from "@/lib/schedule";
import { aboutParagraphs, genreList, infoRows, personName, type AboutInput } from "@/lib/title-about";

export async function TitlePage({ type, slug, ep, play = false }: { type: "film" | "series"; slug: string; ep?: string; play?: boolean }) {
  const FREE_EPISODES = (await getSettings())["quota.free_episodes_per_series"];
  const data = await getTitle(type, slug);
  if (!data) notFound();
  const { title: t, episodes, labels } = data;
  if (t.category === ADULT_CATEGORY && !(await ageOk())) return <AgeGate next={`/${type}/${slug}${type === "series" && ep ? `?ep=${encodeURIComponent(ep)}` : ""}`} />;
  const released = episodes.length;
  const schedule = type === "series" ? scheduleText(t.schedule, t.seriesState === "ongoing") : null;
  // Nomor yang diminta dipakai bila tayang; bila tidak, episode tayang terdekat di bawahnya (atau yang pertama).
  const want = Math.max(1, parseInt(ep ?? "1") || 1);
  const cur = episodes.includes(want) ? want : [...episodes].reverse().find((n) => n < want) ?? episodes[0] ?? 1;
  const nextEp = episodes.find((n) => n > cur);
  const gridMax = Math.max(t.totalEpisodes ?? 0, episodes[episodes.length - 1] ?? 0);
  const [related, single] = await Promise.all([relatedTitles({ id: t.id, category: t.category }), singleQuality(t.id, type, cur)]);
  const hue = t.posterHue ?? (t.id * 47) % 360;
  const label = type === "film" ? t.title : `${t.title} · Eps ${labels[cur] ?? cur}`;
  const url = `${SITE_URL}/${type}/${t.slug}`;
  const poster = posterSrc(t.posterPath);
  const people = (names: string[]) => names.map(personName).filter(Boolean).map((name) => ({ "@type": "Person", name }));
  const directors = (t.director ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const overview = tidyOverview(t.overview);
  const about: AboutInput = { ...t, released, freeEpisodes: FREE_EPISODES, siteName: SITE_NAME };
  // Tanpa aggregateRating (PRD 7.3): situs belum punya rating pengguna sendiri.
  const work = {
    "@context": "https://schema.org",
    "@type": type === "film" ? "Movie" : "TVSeries",
    name: t.title, url,
    ...(poster ? { image: `${SITE_URL}${poster}` } : {}),
    ...(overview ? { description: overview } : {}),
    datePublished: t.releaseDate ?? String(t.year),
    ...(genreList(t.tags).length ? { genre: genreList(t.tags) } : {}),
    ...(t.country ? { countryOfOrigin: { "@type": "Country", name: t.country } } : {}),
    ...(directors.length ? { director: people(directors) } : {}),
    ...(t.cast.length ? { actor: people(t.cast.slice(0, 15)) } : {}),
    ...(type === "film" && t.runtimeMinutes ? { duration: `PT${t.runtimeMinutes}M` } : {}),
    ...(type === "series" ? { numberOfEpisodes: t.totalEpisodes ?? released } : {}),
    publisher: { "@type": "Organization", "@id": `${SITE_URL}/#org`, name: SITE_NAME, url: SITE_URL },
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Beranda", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: t.category, item: `${SITE_URL}/katalog?kategori=${encodeURIComponent(t.category)}` },
      { "@type": "ListItem", position: 3, name: t.title, item: url },
    ],
  };

  return (
    <div className="container">
      <JsonLd data={work} />
      <JsonLd data={crumbs} />
      <div className="crumbs">
        <Link href="/">Beranda</Link> / <Link href={`/katalog?kategori=${encodeURIComponent(t.category)}`}>{t.category}</Link> / {t.title}
      </div>
      <div className="dgrid">
        <div>
          <Player key={`${t.id}:${cur}`} titleId={t.id} slug={t.slug} name={t.title} type={type} episode={cur} hue={hue} label={label} letter={t.title.charAt(0)} poster={posterSrc(t.posterPath)}
            nextHref={type === "series" && nextEp ? titleHref(t, nextEp) : null} autoStart={play} single={single} />
          <div className="info">
            <h1>Nonton {t.title} ({t.year}) Sub Indo</h1>
            <div className="meta">
              <Link className="badge b-neu" href={`/katalog?kategori=${encodeURIComponent(t.category)}`}>{t.category}</Link>
              {type === "series" && t.seriesState && <Link className={`badge ${t.seriesState === "ongoing" ? "b-ok" : "b-neu"}`} href={t.seriesState === "ongoing" ? "/ongoing" : "/tamat"}>{t.seriesState === "ongoing" ? "Ongoing" : "Tamat"}</Link>}
              <Link className="badge b-neu" href={`/tahun/${t.year}`}>{t.year}</Link>
              {t.releaseDate && <span className="badge b-neu">Rilis {new Date(`${t.releaseDate}T00:00:00+07:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" })}</span>}
              {t.country && <span className="badge b-neu">{t.country}</span>}
              {t.tags.map((g) => {
                // Tag yang masuk genre hub ditautkan ke /genre/{slug}; tag lain tetap label biasa.
                const hub = genresOfTags([g])[0];
                return hub ? <Link key={g} className="badge b-pk" href={`/genre/${hub.slug}`}>{g}</Link> : <span key={g} className="badge b-pk">{g}</span>;
              })}
              {schedule && <span className="badge b-ok">{schedule}</span>}
              <span className="badge b-neu">{type === "film" ? (t.runtimeMinutes ? `${t.runtimeMinutes} menit` : "Film") : `${t.totalEpisodes ?? released} episode`}</span>
            </div>
            <div style={{ margin: "4px 0 12px" }}><FavButton titleId={t.id} /></div>
            {overview && <p className="syn">{overview}</p>}
            <section className="about" aria-labelledby="about-h">
              <h2 id="about-h">Tentang {t.title}</h2>
              {aboutParagraphs(about).map((p, i) => <p key={i}>{p}</p>)}
              <dl className="infol">
                {infoRows(about).map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
              </dl>
            </section>
          </div>
        </div>
        {type === "series" ? (
          <aside className="side">
            <h2>Daftar episode</h2>
            <p className="mu" style={{ fontSize: 13 }}>
              {t.seriesState === "ongoing" ? `${released} dari ${t.totalEpisodes} episode sudah tayang` : `${t.totalEpisodes ?? released} episode`}. Tamu dan akun gratis: episode 1 sampai {FREE_EPISODES}, selanjutnya khusus premium.
            </p>
            <EpisodeList titleId={t.id} cur={cur} items={Array.from({ length: gridMax || released }, (_, i) => i + 1).map((n) => ({
              n, label: labels[n], href: titleHref(t, n), state: !episodes.includes(n) ? "unreleased" as const : n > FREE_EPISODES ? "prem" as const : "free" as const,
            }))} />
          </aside>
        ) : (
          <aside className="side"><h2>Film ini</h2><p className="mu" style={{ fontSize: 13 }}>Satu film memakai satu kuota harian. Putar ulang di hari yang sama tidak mengurangi kuota.</p></aside>
        )}
      </div>
      {related.length > 0 && <Row title="Judul terkait">{related.map((r) => <Poster key={r.id} t={r} />)}</Row>}
    </div>
  );
}
