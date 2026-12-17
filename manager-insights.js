/* =========================================================
   MODUL RINGKASAN PERFORMA & REKOMENDASI STOK MANAJER (v4.0)
   Koperasi Merah Putih Padalarang
   Desain bersih, tanpa emoji, siap dipakai rapat & repeat order
   ========================================================= */
(function () {
  let activeFilter = 'all';
  let isCollapsed = false;

  function formatRp(n) { return 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID'); }

  function parseTrxDate(trx) {
    if (!trx) return null;
    const raw = trx.tanggal || trx.createdAt || trx.timestamp || trx.waktu || '';
    if (!raw) return null;
    const d = new Date(String(raw).replace(' ', 'T'));
    if (!isNaN(d.getTime())) return d;
    const m = String(raw).match(/(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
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
    let omzetHariIni = 0, trxHariIni = 0, omzet7Hari = 0, trx7Hari = 0;
    const terjual7HariMap = {};

    trxs.forEach(function (trx) {
      const dt = parseTrxDate(trx);
      const total = Number(trx.totalBelanja || trx.total || 0);
      if (dt && dt >= startOfToday) { omzetHariIni += total; trxHariIni += 1; }
      if (dt && dt >= startOf7Days) {
        omzet7Hari += total; trx7Hari += 1;
        (trx.items || []).forEach(function (it) {
          const key = String(it.id || it.productId || it.sku || it.nama || '').trim().toLowerCase();
          if (key) terjual7HariMap[key] = (terjual7HariMap[key] || 0) + Number(it.qty || 1);
        });
      }
    });

    const recommendations = getProductList().map(function (p) {
      const nama = p.nama || p.name || 'Barang';
      const stok = Number(p.stok ?? p.stock ?? p.qty ?? 0);
      const stokMin = Number(p.stokMinimum ?? p.minStock ?? 10);
      const keyId = String(p.id || p.sku || '').trim().toLowerCase();
      const keyNama = String(nama).trim().toLowerCase();
      const terjual7 = Number(terjual7HariMap[keyId] || terjual7HariMap[keyNama] || 0);
      const rataHarian = terjual7 / 7;
      const estimasiHabisHari = rataHarian > 0 ? Math.round(stok / rataHarian) : 999;

      let status = 'pas', badge = 'Sudah Pas', alasan = 'Stok dan perputaran barang seimbang.';
      if (stok <= stokMin || (terjual7 >= 5 && estimasiHabisHari <= 7)) {
        status = 'tambah'; badge = 'Tambah Stok';
        const saranQty = Math.max(1, Math.max(stokMin * 2, Math.ceil(terjual7 * 1.5), 10) - stok);
        alasan = stok <= stokMin
          ? 'Stok menipis (' + stok + ' unit). Saran repeat order: +' + saranQty + ' unit.'
          : 'Cepat laku (' + terjual7 + ' unit/7 hari). Perkiraan habis dalam ' + estimasiHabisHari + ' hari.';
      } else if (terjual7 <= 1 && stok >= Math.max(stokMin * 2, 15)) {
        status = 'kurang'; badge = 'Kurangi Stok';
        alasan = 'Lambat laku (' + terjual7 + ' unit/7 hari), stok menumpuk. Tunda repeat order.';
      } else if (terjual7 === 0 && stok > 0) {
        status = 'kurang'; badge = 'Lambat Laku';
        alasan = 'Tidak ada penjualan dalam 7 hari terakhir (stok ' + stok + ' unit).';
      } else {
        alasan = 'Terjual ' + terjual7 + ' unit/7 hari, sisa stok aman.';
      }
      return { nama, stok, terjual7, status, badge, alasan };
    });

    const orderMap = { tambah: 0, kurang: 1, pas: 2 };
    recommendations.sort((a, b) => (orderMap[a.status] - orderMap[b.status]) || (b.terjual7 - a.terjual7));

    return {
      omzetHariIni, trxHariIni, omzet7Hari, trx7Hari, recommendations,
      countTambah: recommendations.filter(r => r.status === 'tambah').length,
      countKurang: recommendations.filter(r => r.status === 'kurang').length,
      countPas: recommendations.filter(r => r.status === 'pas').length
    };
  }

  window.kmpSetManagerInsightFilter = function (f) { activeFilter = f; renderManagerInsights(); };
  window.kmpToggleManagerInsights = function () { isCollapsed = !isCollapsed; renderManagerInsights(); };

  function renderManagerInsights() {
    const root = document.getElementById('app-root');
    if (!root) return;
    let box = document.getElementById('kmp-manager-insights');
    const isAllowed = typeof authSession !== 'undefined' && authSession && (authSession.role === 'manajer' || authSession.role === 'pengurus');
    if (!isAllowed || (authSession.role === 'manajer' && typeof manajerActiveTab !== 'undefined' && manajerActiveTab === 'kasir')) {
      if (box) box.remove();
      return;
    }

    const data = computeInsights();
    const filtered = activeFilter === 'all' ? data.recommendations : data.recommendations.filter(r => r.status === activeFilter);
    if (!box) { box = document.createElement('div'); box.id = 'kmp-manager-insights'; root.insertBefore(box, root.firstChild); }

    const rowsHtml = filtered.length === 0
      ? '<tr><td colspan="4" style="text-align:center;color:#64748b;padding:18px;">Belum ada data barang pada kategori ini.</td></tr>'
      : filtered.slice(0, 12).map(function (item) {
          const badgeCls = item.status === 'tambah' ? 'kmp-badge-tambah' : item.status === 'kurang' ? 'kmp-badge-kurang' : 'kmp-badge-pas';
          return '<tr>' +
            '<td><strong style="color:#0f172a;">' + item.nama + '</strong><div style="font-size:0.78rem;color:#64748b;margin-top:2px;">' + item.alasan + '</div></td>' +
            '<td style="text-align:center;font-weight:600;">' + item.stok + '</td>' +
            '<td style="text-align:center;font-weight:600;">' + item.terjual7 + '</td>' +
            '<td style="text-align:center;"><span class="' + badgeCls + '">' + item.badge + '</span></td>' +
          '</tr>';
        }).join('');

    box.innerHTML =
      '<div class="kmp-mi-header">' +
        '<div>' +
          '<div class="kmp-mi-title">Ringkasan Performa &amp; Rekomendasi Stok</div>' +
          '<div class="kmp-mi-sub">Analisis otomatis berdasarkan transaksi hari ini dan 7 hari terakhir</div>' +
        '</div>' +
        '<button type="button" onclick="kmpToggleManagerInsights()" class="kmp-pbar-btn">' + (isCollapsed ? 'Tampilkan' : 'Sembunyikan') + '</button>' +
      '</div>' +
      (isCollapsed ? '' : (
        '<div class="kmp-mi-grid">' +
          '<div class="kmp-mi-card"><div class="label">Omzet Hari Ini</div><div class="value">' + formatRp(data.omzetHariIni) + '</div><div class="sub">' + data.trxHariIni + ' transaksi</div></div>' +
          '<div class="kmp-mi-card"><div class="label">Omzet 7 Hari</div><div class="value">' + formatRp(data.omzet7Hari) + '</div><div class="sub">Rata-rata ' + formatRp(data.omzet7Hari / 7) + '/hari</div></div>' +
          '<div class="kmp-mi-card"><div class="label">Perlu Tambah Stok</div><div class="value" style="color:#991b1b;">' + data.countTambah + ' item</div><div class="sub">Prioritas repeat order</div></div>' +
          '<div class="kmp-mi-card"><div class="label">Lambat Laku</div><div class="value" style="color:#92400e;">' + data.countKurang + ' item</div><div class="sub">Pertimbangkan tunda order</div></div>' +
        '</div>' +
        '<div class="kmp-mi-tabs">' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'all\')" class="kmp-mi-tab ' + (activeFilter === 'all' ? 'active' : '') + '">Semua (' + data.recommendations.length + ')</button>' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'tambah\')" class="kmp-mi-tab ' + (activeFilter === 'tambah' ? 'active' : '') + '">Tambah Stok (' + data.countTambah + ')</button>' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'kurang\')" class="kmp-mi-tab ' + (activeFilter === 'kurang' ? 'active' : '') + '">Kurangi Stok (' + data.countKurang + ')</button>' +
          '<button type="button" onclick="kmpSetManagerInsightFilter(\'pas\')" class="kmp-mi-tab ' + (activeFilter === 'pas' ? 'active' : '') + '">Sudah Pas (' + data.countPas + ')</button>' +
        '</div>' +
        '<div class="overflow-x-auto"><table style="width:100%;"><thead><tr>' +
          '<th style="text-align:left;">Nama Barang &amp; Keterangan</th>' +
          '<th style="text-align:center;">Sisa Stok</th>' +
          '<th style="text-align:center;">Terjual 7 Hari</th>' +
          '<th style="text-align:center;">Keputusan</th>' +
        '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>'
      ));
  }

  window.addEventListener('DOMContentLoaded', function () {
    if (typeof window.renderApp === 'function') {
      const origRender = window.renderApp;
      window.renderApp = function () { origRender.apply(this, arguments); renderManagerInsights(); };
    }
    setTimeout(renderManagerInsights, 300);
  });
})();
