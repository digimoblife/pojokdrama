/** Kerangka tampilan saat halaman dimuat, supaya HP tidak terasa kosong di jaringan lambat. */
export default function Loading() {
  return (
    <div className="container" aria-busy="true" aria-label="Memuat">
      {[0, 1].map((r) => (
        <section className="row" key={r}>
          <div className="rowhead"><div className="skl" style={{ height: 22, width: 140 }} /></div>
          <div className="scroller">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i}><div className="skl p" /><div className="skl t" /><div className="skl t2" /></div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
