import test from "node:test";
import assert from "node:assert/strict";
import { cleanRows, convertUrl, parseCsvText, processVideoCells } from "../src/lib/csv-cleaner";

const src = "https://hls.drakor.cc/bogor/www/vod2/sb3.drakor.cc/480p/22-2023-03-29-18ba859a0678ffd56bb96bbe051be97f.mp4/mono.m3u8";
const want = "http://sb3.drakor.cc/480p/22-2023-03-29-18ba859a0678ffd56bb96bbe051be97f.mp4";

test("URL sumber diubah ke format baru dan idempoten", () => {
  assert.equal(convertUrl(src).url, want);
  assert.equal(convertUrl(want).url, want);
});

test("hanya satu URL: hanya satu kolom yang diisi", () => {
  assert.deepEqual(processVideoCells(src, "").v720, "");
  assert.equal(processVideoCells(src, "").v480, want);
  const same = processVideoCells(src, src);
  assert.equal(same.v480, want);
  assert.equal(same.v720, "");
});

test("/files/ masuk kolom 720, pola stream hanya dibuang m3u8-nya", () => {
  const files = "https://hls.drakor.cc/bogor/home/vod5/sb1.drakor.cc/files/a.mp4/mono.m3u8";
  const r = processVideoCells(src, files);
  assert.equal(r.v720, "http://sb1.drakor.cc/files/a.mp4");
  const st = processVideoCells("https://stream.drakor.cc/s/002/x.360p.mp4/mono.m3u8", "");
  assert.equal(st.v480, "http://stream.drakor.cc/s/002/x.360p.mp4");
  assert.equal(st.warn.length, 1);
});

test("header bergaris bawah dikenali dan baris kosong dibuang", () => {
  const csv = `judul,url_video_480,url_video_720,lain\r\n"A, B",${src},,x\r\n,,,\r\n`;
  const r = cleanRows(parseCsvText(csv));
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0][0], "A, B");
  assert.equal(r.rows[0][7], want);
  assert.deepEqual(r.extra, ["lain"]);
});
