import test from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_ROWS, parseImport, toCsv, toJson } from "../src/lib/import";

const H = "judul,tahun,kategori,episode,url_video_480,url_video_720";
const u = (n: string) => `http://v.test/${n}.mp4`;

test("kategori multi-nilai: ambil kategori utama, sisanya jadi tag, tahun diabaikan", () => {
  const r = parseImport(`${H}\nA,2026,"2026|Action|Drama Korea|Historical|Romance|Thriller",1,${u("a1")},${u("a1b")}\nA,2026,"2026|Action|Drama Korea|Historical|Romance|Thriller",2,${u("a2")},${u("a2b")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles.length, 1);
  assert.equal(r.titles[0].category, "Drama Korea");
  assert.deepEqual(r.titles[0].tags, ["Action", "Historical", "Romance", "Thriller"]);
  assert.equal(r.titles[0].episodes.length, 2);
  assert.equal(r.titles[0].type, "series");
});

test("kategori tanpa kecocokan menjadi Lainnya dengan peringatan, bukan ditolak", () => {
  const r = parseImport(`${H}\nB,2025,"2025|Action",,${u("b")},${u("bb")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.rejected.length, 0);
  assert.equal(r.titles[0].category, "Lainnya");
  assert.ok(r.titles[0].warnings.some((w) => w.includes("Lainnya")));
});

test("lebih dari satu kategori utama: pakai yang pertama dengan peringatan", () => {
  const r = parseImport(`${H}\nC,2025,"Film Korea|Film Jepang",,${u("c")},${u("cc")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles[0].category, "Film Korea");
  assert.ok(r.titles[0].warnings.some((w) => w.includes("Beberapa kategori")));
});

test("URL http dan https sama-sama diterima, tanpa skema ditolak", () => {
  const ok = parseImport(`${H}\nD,2025,Film Korea,,http://a.test/d.mp4,https://a.test/d7.mp4`, "csv");
  assert.ok(!("error" in ok) && ok.rejected.length === 0);
  const bad = parseImport(`${H}\nD,2025,Film Korea,,a.test/d.mp4,https://a.test/d7.mp4`, "csv");
  assert.ok(!("error" in bad) && bad.rejected.length === 1 && bad.rejected[0].message.includes("480"));
  const notMp4 = parseImport(`${H}\nD,2025,Film Korea,,http://a.test/d.webm,http://a.test/d.mp4`, "csv");
  assert.ok(!("error" in notMp4) && notMp4.rejected[0].message.includes(".mp4"));
});

test("aturan episode: film tanpa episode, drama tanpa episode jadi film, angka bulat", () => {
  const r = parseImport([H,
    `F1,2025,Film Thailand,1,${u("1")},${u("1b")}`,
    `S1,2025,Drama Korea,,${u("2")},${u("2b")}`,
    `S2,2025,Drama Korea,1.5,${u("3")},${u("3b")}`,
    `X1,2025,Lainnya,2,${u("4")},${u("4b")}`,
  ].join("\n"), "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.rejected.length, 1); // hanya episode 1.5
  assert.equal(r.titles.length, 3); // Lainnya boleh episode
  const f1 = r.titles.find((t) => t.title === "F1")!;
  assert.equal(f1.type, "film");
  assert.match(f1.warnings.join(), /diabaikan/);
  const s1 = r.titles.find((t) => t.title === "S1")!;
  assert.equal(s1.type, "film");
  assert.equal(s1.category, "Drama Korea");
  assert.match(s1.warnings.join(), /dimasukkan sebagai film/);
});

test("duplikat dan campuran film dan episode ditolak", () => {
  const r = parseImport([H,
    `A,2026,Drama Korea,1,${u("1")},${u("1b")}`,
    `A,2026,Drama Korea,1,${u("1")},${u("1b")}`,
    `M,2026,Lainnya,,${u("m")},${u("mb")}`,
    `M,2026,Lainnya,1,${u("m1")},${u("m1b")}`,
  ].join("\n"), "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  const msgs = r.rejected.map((x) => x.message).join(" | ");
  assert.match(msgs, /Duplikat/);
  assert.match(msgs, /bercampur/);
  assert.equal(r.rejected.length, 2);
});

test("tahun longgar: format lain, kosong, atau tidak wajar diloloskan dengan peringatan", () => {
  const now = new Date("2026-12-07T00:00:00Z");
  const r = parseImport([H,
    `A,2016.0,Drama Korea,1,${u("a")},${u("ab")}`,
    `B,2015-2016,Drama Korea,1,${u("b")},${u("bb")}`,
    `C,,2014|Drama Korea,1,${u("c")},${u("cb")}`,
    `D,,Drama Korea,1,${u("d")},${u("db")}`,
    `E,1800,Film Korea,,${u("e")},${u("eb")}`,
  ].join("\n"), "csv", now);
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.rejected.length, 0);
  const by = Object.fromEntries(r.titles.map((t) => [t.title, t]));
  assert.equal(by.A.year, 2016);
  assert.equal(by.A.warnings.some((w) => /Tahun/.test(w)), false);
  assert.equal(by.B.year, 2015);
  assert.equal(by.C.year, 2014);
  assert.match(by.C.warnings.join(), /Tahun kosong, dipakai 2014/);
  assert.equal(by.D.year, 2026);
  assert.match(by.D.warnings.join(), /sementara diisi 2026/);
  assert.match(by.E.warnings.join(), /tidak terbaca/);
});

test("pemisah titik koma, BOM, dan header longgar terbaca", () => {
  const r = parseImport(`﻿Judul;Tahun;Kategori;Episode;URL video 480;URL video 720\nA;2026;Drama Korea;1;${u("1")};${u("1b")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles.length, 1);
});

test("kolom wajib hilang, berkas kosong, dan JSON bukan array menghasilkan error", () => {
  assert.match(String((parseImport("judul,tahun\nA,2026", "csv") as { error: string }).error), /Kolom wajib/);
  assert.match(String((parseImport("", "csv") as { error: string }).error), /kosong/i);
  assert.match(String((parseImport('{"a":1}', "json") as { error: string }).error), /array/);
  assert.match(String((parseImport("[]", "json") as { error: string }).error), /Tidak ada baris/);
});

test("JSON: pemeran berupa array dan peringatan nomor episode hilang", () => {
  const json = JSON.stringify([
    { judul: "J", tahun: 2026, kategori: "Drama China", pemeran: ["A", "B"], sinopsis: "x", episode: 1, url_video_480: u("1"), url_video_720: u("1b"), url_poster: "https://i.test/p.jpg" },
    { judul: "J", tahun: 2026, kategori: "Drama China", episode: 3, url_video_480: u("3"), url_video_720: u("3b") },
  ]);
  const r = parseImport(json, "json");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.deepEqual(r.titles[0].cast, ["A", "B"]);
  assert.ok(r.titles[0].warnings.some((w) => w.includes("belum ada: 2")));
});

test("templat CSV dan JSON dari contoh dapat diparse kembali tanpa penolakan", () => {
  const c = parseImport(toCsv(SAMPLE_ROWS), "csv");
  const j = parseImport(toJson(SAMPLE_ROWS), "json");
  for (const r of [c, j]) {
    assert.ok(!("error" in r));
    if ("error" in r) return;
    assert.equal(r.rejected.length, 0);
    assert.equal(r.titles.length, 3);
    assert.equal(r.titles.find((t) => t.title === "Running Man")?.category, "Running Man");
  }
});

test("tanggal rilis: berbagai format, ambil yang terbaru per judul, yang salah jadi peringatan", async () => {
  const { parseReleaseDate } = await import("../src/lib/import");
  const now = new Date("2026-12-06T00:00:00Z");
  assert.equal(parseReleaseDate("2026-11-28", now), "2026-11-28");
  assert.equal(parseReleaseDate("2026/1/5", now), "2026-01-05");
  assert.equal(parseReleaseDate("28/11/2026", now), "2026-11-28");
  assert.equal(parseReleaseDate("2026-11-28T10:00:00Z", now), "2026-11-28");
  assert.equal(parseReleaseDate("2026-02-30", now), null);
  assert.equal(parseReleaseDate("kemarin", now), null);
  assert.equal(parseReleaseDate("2030-01-01", now), null);

  const H2 = `${H},Tanggal Rilis`;
  const r = parseImport(`${H2}\nR,2026,Drama Korea,1,${u("r1")},${u("r1b")},2026-11-20\nR,2026,Drama Korea,2,${u("r2")},${u("r2b")},27/11/2026\nS,2026,Drama Korea,1,${u("s1")},${u("s1b")},bukan-tanggal`, "csv", now);
  assert.ok(!("error" in r));
  if ("error" in r) return;
  const R = r.titles.find((t) => t.title === "R")!, S = r.titles.find((t) => t.title === "S")!;
  assert.equal(R.releaseDate, "2026-11-27");
  assert.equal(S.releaseDate, null);
  assert.ok(S.warnings.some((w) => w.includes("Tanggal rilis tidak valid")));
  assert.equal(r.rejected.length, 0);

  const j = parseImport(JSON.stringify([{ judul: "T", tahun: 2026, kategori: "Film Korea", url_video_480: u("t"), url_video_720: u("tb"), release_date: "2026-10-01" }]), "json", now);
  assert.ok(!("error" in j) && j.titles[0].releaseDate === "2026-10-01");
});

test("satu URL video cukup: kolom kosong diisi dari kolom lainnya", () => {
  const r = parseImport([H,
    `A,2026,Film Korea,,,${u("a7")}`,
    `B,2026,Drama Korea,1,${u("b4")},`,
    `B,2026,Drama Korea,2,${u("b4-2")},${u("b7-2")}`,
    `C,2026,Film Korea,,,`,
  ].join("\n"), "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.rejected.length, 1);
  assert.match(r.rejected[0].message, /URL video kosong/);
  const a = r.titles.find((t) => t.title === "A")!;
  assert.equal(a.episodes[0].url480, u("a7"));
  assert.equal(a.episodes[0].url720, u("a7"));
  assert.match(a.warnings.join(), /satu URL video/);
  const b = r.titles.find((t) => t.title === "B")!;
  assert.equal(b.episodes[0].url720, u("b4"));
  assert.match(b.warnings.join(), /1 episode hanya punya satu URL/);
  const onlyOne = parseImport(`judul,tahun,kategori,url_video_720\nD,2026,Film Korea,${u("d")}`, "csv");
  assert.ok(!("error" in onlyOne) && onlyOne.titles.length === 1);
});

test("kategori Running Man dikenali dan berupa serial", () => {
  const r = parseImport([H, `Running Man,2010,2010|Variety|running man,1,${u("rm1")},${u("rm1b")}`].join("\n"), "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles[0].category, "Running Man");
  assert.equal(r.titles[0].type, "series");
});

test("kategori dipisah titik koma (;) dikenali seperti |", () => {
  const r = parseImport(`${H}\nE,2023,"Drama China; Fantasy; mystery; Wuxia",1,${u("e1")},${u("e1b")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles[0].category, "Drama China");
  assert.deepEqual(r.titles[0].tags, ["Fantasy", "Mystery", "Wuxia"]);
});

test("pemeran dipisah titik koma dipecah per orang", () => {
  const r = parseImport(`judul,tahun,kategori,pemeran,url_video_480\nF,2023,Drama China,"Peng Yu Chang - Zhang Chu Lan; Neo Hou - Wang Ye",${u("f")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.deepEqual(r.titles[0].cast, ["Peng Yu Chang - Zhang Chu Lan", "Neo Hou - Wang Ye"]);
});

test("kategori dengan metadata mentah: tag bersih, tanggal rilis diambil, sutradara dirapikan", () => {
  const kat = "Drama Korea|Comedy|crime|Crime Release Date: September 6|2025 -- Runtime: Saturday & Sunday 21:10 Language: Korean Country: South Korea";
  const r = parseImport(`judul,tahun,kategori,sutradara,episode,url_video_480\nQ,2025,"${kat}","Writer: Kim A Network: MBN",1,${u("q1")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.deepEqual(r.titles[0].tags, ["Comedy", "Crime"]);
  assert.equal(r.titles[0].releaseDate, "2025-09-06");
  assert.equal(r.titles[0].director, null);
});

test("metadata mentah: rentang tanggal, Mystery / Thriller, dan tanggal_rilis kolom tetap diutamakan", () => {
  const kat = "Drama Korea|Romance|mystery|Mystery / Thriller Release Date: September 10 - October 1|2025 Runtime: Language: Korean";
  const a = parseImport(`${H}\nR,2025,"${kat}",1,${u("r1")},${u("r1b")}`, "csv");
  assert.ok(!("error" in a));
  if ("error" in a) return;
  assert.deepEqual(a.titles[0].tags, ["Romance", "Mystery", "Thriller"]);
  assert.equal(a.titles[0].releaseDate, "2025-09-10");
  const b = parseImport(`judul,tahun,kategori,episode,url_video_480,tanggal_rilis\nR,2025,"${kat}",1,${u("r2")},2025-09-12`, "csv");
  assert.ok(!("error" in b));
  if ("error" in b) return;
  assert.equal(b.titles[0].releaseDate, "2025-09-12");
});

test("sutradara bercampur daftar nama dan tag berkoma dirapikan", () => {
  const r = parseImport(`judul,tahun,kategori,sutradara,url_video_480\nS,2025,"Film Thailand|Romance, Comedy|Political Duration: 50 min.","A B, C D Director: E F",${u("s")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.deepEqual(r.titles[0].tags, ["Romance", "Comedy", "Political"]);
  assert.equal(r.titles[0].director, "E F");
});

test("kategori 18+ dikenali (diawali angka tetapi bukan tahun) dan berupa serial", () => {
  const r = parseImport([H, `Contoh 18,2025,2025|18+|Romance,1,${u("a1")},${u("a1b")}`].join("\n"), "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.titles[0].category, "18+");
  assert.equal(r.titles[0].type, "series");
  assert.ok(!r.titles[0].tags.includes("18+"));
});

test("episode format musim-episode (1-1, 1-2) dibaca sebagai nomor episode", () => {
  const r = parseImport(`${H}\nBlackpink House,2022,Variety,1-1,${u("p1")},${u("p1b")}\nBlackpink House,2022,Variety,1-12,${u("p2")},${u("p2b")}`, "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.rejected.length, 0);
  assert.deepEqual(r.titles[0].episodes.map((e) => e.number), [1, 12]);
  assert.ok(r.titles[0].warnings.some((w) => w.includes("musim-episode")));
});

test("episode: penanda end/full dibuang, bagian 1-1 dilewati bila episode utuh ada", () => {
  const r = parseImport([H,
    `BP,2022,Variety Show,1-1,${u("a")},${u("a2")}`,
    `BP,2022,Variety Show,1-2,${u("b")},${u("b2")}`,
    `BP,2022,Variety Show,1 full,${u("c")},${u("c2")}`,
    `BP,2022,Variety Show,2-1,${u("d")},${u("d2")}`,
    `BP,2022,Variety Show,2 full,${u("e")},${u("e2")}`,
    `BP,2022,Variety Show,3 end,${u("f")},${u("f2")}`,
  ].join("\n"), "csv");
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.rejected.length, 0);
  assert.deepEqual(r.titles[0].episodes.map((e) => e.number), [1, 2, 3]);
  assert.ok(r.titles[0].warnings.some((w) => w.includes("dilewati")));
});
