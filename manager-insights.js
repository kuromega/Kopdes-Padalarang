/* =========================================================
   MODUL RINGKASAN PERFORMA & REKOMENDASI STOK MANAJER
   Koperasi Merah Putih Padalarang
   Fitur:
   1. Ringkasan Performa Harian (Hari Ini) & Mingguan (7 Hari Terakhir)
   2. Analisis Fast vs Slow Moving & Peringatan Stok Menipis
   3. Rekomendasi Repeat Order otomatis:
      - TAMBAH STOK (laku / stok menipis)
      - KURANGI STOK (lambat laku / stok menumpuk)
      - SUDAH PAS (barang masuk & keluar seimbang)
   ========================================================= */
(function () {
  let activeFilter = 'all'; // 'all' | 'tambah' | 'kurang' | 'pas'
  let isCollapsed = false;

  function formatRp(n) {
    return 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
  }

  function parseTrxDate(trx) {
    if (!trx) return null;
    const raw = trx.tanggal || trx.createdAt || trx.timestamp || trx.waktu || '';
    if (!raw) return null;
    const normalized = String(raw).replace(' ', 'T');
    const d = new Date(normalized);
    if (!isNaN(d.getTime())) return d;
    const m = String(raw).match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return null;
  }

  function getProductList() {
    if (typeof appState === 'undefined' || !appState) return [];
    const list = appState.products || appState.barang || appState.inventory || appState.items || [];
    return Array.isArray(list) ? list : [];
  }

  function getTransactionList() {
    if (typeof appState === 'undefined' || !appState) return [];
    const list = appState.transactions || appState.transaksi || [];
    return Array.isArray(list) ? list.filter(t => t && t.status !== 'Dibatalkan / Retur') : [];
  }

  function computeInsights() {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOf7Days = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);

    const trxs = getTransactionList();
    let omzetHariIni = 0, trxHariIni = 0;
    let omzet7Hari = 0, trx7Hari = 0;
    const terjual7HariMap = {};

    trxs.forEach(function (trx) {
      const dt = parseTrxDate(trx);
      const total = Number(trx.totalBelanja || trx.total || 0);
      const inToday = dt && dt >= startOfToday;
      const in7Days = dt && dt >= startOf7Days;

      if (inToday) { omzetHariIni += total; trxHariIni += 1; }
      if (in7Days) {
        omzet7Hari += total;
        trx7Hari += 1;
        (trx.items || []).forEach(function (it) {
          const key = String(it.id || it.productId || it.sku || it.nama || '').trim().toLowerCase();
          if (!key) return;
          terjual7HariMap[key] = (terjual7HariMap[key] || 0) + Number(it.qty || 1);
        });
      }
    });

    const products = getProductList();
    const recommendations = products.map(function (p) {
      const nama = p.nama || p.name || 'Barang';
      const stok = Number(p.stok ?? p.stock ?? p.qty ?? 0);
      const stokMin = Number(p.stokMinimum ?? p.minStock ?? 10);
      const keyId = String(p.id || p.sku || '').trim().toLowerCase();
      const keyNama = String(nama).trim().toLowerCase();
      const terjual7 = Number(terjual7HariMap[keyId] || terjual7HariMap[keyNama] || 0);
      const rataHarian = terjual7 / 7;
      const estimasiHabisHari = rataHarian > 0 ? Math.round(stok / rataHarian) : 999;

      let status = 'pas';
      let badge = 'Sudah Pas';
      let alasan = 'Stok & perputaran barang seimbang.';
      let saranQty = 0;

      // Aturan Rekomendasi Repeat Order (7 hari terakhir)
      if (stok <= stokMin || (terjual7 >= 5 && estimasiHabisHari <= 7)) {
        status = 'tambah';
        badge = 'Perlu Tambah Stok';
        const target = Math.max(stokMin * 2, Math.ceil(terjual7 * 1.5), 10);
        saranQty = Math.max(1, target - stok);
        alasan = stok <= stokMin
          ? 'Stok menipis (' + stok + ' tersisa). Disarankan repeat order +' + saranQty + '.'
          : 'Barang cepat laku (' + terjual7 + ' terjual/7 hari), perkiraan habis ±' + estimasiHabisHari + ' hari.';
      } else if (terjual7 <= 1 && stok >= Math.max(stokMin * 2, 15)) {
        status = 'kurang';
        badge = 'Perlu Kurangi Stok';
        alasan = 'Lambat laku (' + terjual7 + ' terjual/7 hari), stok menumpuk (' + stok + '). Tunda repeat order / buat promo.';
      } else if (terjual7 === 0 && stok > 0) {
        status = 'kurang';
        badge = 'Lambat Laku';
        alasan = 'Belum ada penjualan dalam 7 hari terakhir (stok ' + stok + ').';
      } else {
        status = 'pas';
        badge = 'Sudah Pas';
        alasan = 'Terjual ' + terjual7 + '/7 hari, sisa ' + stok + ' cukup aman.';
      }

      return { nama, stok, stokMin, terjual7, estimasiHabisHari, status, badge, alasan, saranQty };
    });

    const countTambah = recommendations.filter(r => r.status === 'tambah').length;
    const countKurang = recommendations.filter(r => r.status === 'kurang').length;
    const countPas = recommendations.filter(r => r.status === 'pas').length;

    // Urutkan prioritas: Tambah Stok -> Kurangi Stok -> Sudah Pas
    const orderMap = { tambah: 0, kurang: 1, pas: 2 };
    recommendations.sort((a, b) => (orderMap[a.status] - orderMap[b.status]) || (b.terjual7 - a.terjual7));

    return { omzetHariIni, trxHariIni, omzet7Hari, trx7Hari, recommendations, countTambah, countKurang, countPas };
  }

  window.kmpSetManagerInsightFilter = function (f) {
    activeFilter = f;
    renderManagerInsights();
  };
  window.kmpToggleManagerInsights = function () {
    isCollapsed = !isCollapsed;
    renderManagerInsights();
  };

  function isManagerScreenActive() {
    if (typeof authSession === 'undefined' || !authSession) return false;
    return authSession.role === 'manajer' || authSession.role === 'pengurus';
  }

  function renderManagerInsights() {
    const root = document.getElementById('app-root');
    if (!root) return;
    let box = document.getElementById('kmp-manager-insights');
    if (!isManagerScreenActive()) {
      if (box) box.remove();
      return;
    }

    // Hanya tampilkan penuh pada tab Stok & Retur / Riwayat Shift / Barang Keluar di Manajer
    if (authSession.role === 'manajer' && typeof manajerActiveTab !== 'undefined' && manajerActiveTab === 'kasir') {
      if (box) box.remove();
      return;
    }

    const data = computeInsights();
    const filtered = activeFilter === 'all'
      ? data.recommendations
      : data.recommendations.filter(r => r.status === activeFilter);

    if (!box) {
      box = document.createElement('div');
      box.id = 'kmp-manager-insights';
      root.insertBefore(box, root.firstChild);
    }

    let rowsHtml = '';
    if (filtered.length === 0) {
      rowsHtml = '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:16px;">Belum ada data barang pada kategori ini.</td></tr>';
    } else {
      rowsHtml = filtered.slice(0, 12).map(function (item) {
        const badgeCls = item.status === 'tambah' ? 'kmp-badge-tambah' : item.status === 'kurang' ? 'kmp-badge-kurang' : 'kmp-badge-pas';
        return '<tr>' +
          '<td><strong>' + item.nama + '</strong><div style="font-size:0.78rem;color:#64748b;">' + item.alasan + '</div></td>' +
          '<td style="text-align:center;font-weight:700;">' + item.stok + '</td>' +
          '<td style="text-align:center;font-weight:700;">' + item.terjual7 + '</td>' +
          '<td style="text-align:center;"><span class="' + badgeCls + '">' + item.badge + '</span></td>' +
        '</tr>';
      }).join('');
    }

    box.innerHTML =
      '<div class="kmp-mi-header">' +
        '<div>' +
          '<div class="kmp-mi-title">📊 Ringkasan Performa &amp; Rekomendasi Stok (Repeat Order)</div>' +
          '<div style="font-size:0.8rem;color:#64748b;">Dihitung otomatis dari transaksi harian &amp; 7 hari terakhir</div>' +
        '</div>' +
        '<button type="button" onclick="kmpToggleManagerInsights()" class="kmp-pbar-btn">' +
          (isCollapsed ? 'Tampilkan' : 'Sembunyikan') +
        '</button>' +
      '</div>' +
      (isCollapsed ? '' : (
        '<div class="kmp-mi-grid">' +
          '<div class="kmp-mi-card">' +
            '<div class="label">Omzet Hari Ini</div>' +
            '<div class="value">' + formatRp(data.omzetHariIni) + '</div>' +
            '<div class="sub">' + data.trxHariIni + ' transaksi selesai</div>' +
          '</div>' +
          '<div class="kmp-mi-card">' +
            '<div class="label">Omzet 7 Hari Terakhir</div>' +
            '<div class="value">' + formatRp(data.omzet7Hari) + '</div>' +
            '<div class="sub">' + data.trx7Hari + ' transaksi (rata-rata ' + formatRp(data.omzet7Hari / 7) + '/hari)</div>' +
          '</div>' +
          '<div class="kmp-mi-card" style="background:#fef2f2;border-color:#fecaca;">' +
            '<div class="label" style="color:#991b1b;">Perlu Tambah Stok</div>' +
            '<div class="value" style="color:#991b1b;">' + data.countTambah + ' barang</div>' +
            '<div class="sub" style="color:#7f1d1d;">Cepat laku / stok menipis</div>' +
          '</div>' +
          '<div class="kmp-mi-card" style="background:#fffbeb;border-color:#fde68a;">' +
            '<div class="label" style="color:#92400e;">Lambat Laku / Kurangi</div>' +
            '<div class="value" style="color:#92400e;">' + data.countKurang + ' barang</div>' +
            '<div class="sub" style="color:#78350f;">Stok cukup banyak &amp; lambat</div>' +
          '</div>' +
        '</div>' +
        '<div class="kmp-mi-tabs">' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'all\')" class="kmp-mi-tab ' + (activeFilter === 'all' ? 'active' : '') + '">Semua (' + data.recommendations.length + ')</button>' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'tambah\')" class="kmp-mi-tab ' + (activeFilter === 'tambah' ? 'active' : '') + '">Perlu Tambah (' + data.countTambah + ')</button>' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'kurang\')" class="kmp-mi-tab ' + (activeFilter === 'kurang' ? 'active' : '') + '">Kurangi Stok (' + data.countKurang + ')</button>' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'pas\')" class="kmp-mi-tab ' + (activeFilter === 'pas' ? 'active' : '') + '">Sudah Pas (' + data.countPas + ')</button>' +
        '</div>' +
        '<div class="overflow-x-auto">' +
          '<table style="width:100%;border-collapse:collapse;">' +
            '<thead><tr style="background:#f1f5f9;border-bottom:1.5px solid #cbd5e1;">' +
              '<th style="text-align:left;">Nama Barang &amp; Alasan</th>' +
              '<th style="text-align:center;">Sisa Stok</th>' +
              '<th style="text-align:center;">Terjual (7 Hari)</th>' +
              '<th style="text-align:center;">Rekomendasi</th>' +
            '</tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>'
      ));
  }

  window.addEventListener('DOMContentLoaded', function () {
    if (typeof window.renderApp === 'function') {
      const origRender = window.renderApp;
      window.renderApp = function () {
        origRender.apply(this, arguments);
        renderManagerInsights();
      };
    }
    setTimeout(renderManagerInsights, 300);
  });
})();
