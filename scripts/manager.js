    function handleRecordOutgoingGoods(e) {
      e.preventDefault();
      const productId = document.getElementById('out-product-id').value;
      const qty = Number(document.getElementById('out-qty').value || 0);
      const jenisKeluar = document.getElementById('out-jenis').value;
      const catatan = document.getElementById('out-catatan').value.trim();

      const prod = (appState.products || []).find((p) => p.id === productId);
      if (!prod) {
        showToast('Pilih produk terlebih dahulu.', 'error');
        return;
      }
      if (qty <= 0) {
        showToast('Jumlah barang keluar harus lebih dari 0.', 'error');
        return;
      }
      if (Number(prod.stok || 0) < qty) {
        showToast(`Stok "${prod.nama}" hanya tersisa ${prod.stok} unit!`, 'error');
        return;
      }

      prod.stok = Number(prod.stok || 0) - qty;
      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');
      const actor = getCurrentActorName('Manajer');

      appState.stockMovements.unshift({
        id: 'OUT-' + Date.now(),
        tanggal: nowStr,
        barcode: prod.barcode,
        namaProduk: prod.nama,
        tipe: jenisKeluar,
        qtyDelta: -qty,
        stokAkhir: prod.stok,
        catatan: catatan || jenisKeluar,
        petugas: actor
      });

      saveAppState();
      showToast(`Barang keluar (${jenisKeluar}: ${prod.nama} x${qty}) dicatat. Sisa stok: ${prod.stok}.`, 'success');
      renderApp();
    }

    function getFilteredOutgoingMovements() {
      const dateFilter = manajerOutgoingDateFilter.trim();
      return (appState.stockMovements || []).filter((m) => {
        const isOut = Number(m.qtyDelta || 0) < 0;
        const matchDate = !dateFilter || String(m.tanggal || '').startsWith(dateFilter);
        return isOut && matchDate;
      });
    }

    function renderOutgoingGoodsRowsHtml(outgoingList) {
      if (outgoingList.length === 0) {
        return `<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada data barang keluar.</td></tr>`;
      }
      return outgoingList.map((m) => `
        <tr>
          <td class="py-2.5 px-3 font-mono text-[11px]">${escapeHtml(m.tanggal)}</td>
          <td class="py-2.5 px-3 font-bold text-slate-900">${escapeHtml(m.namaProduk)}</td>
          <td class="py-2.5 px-3">${escapeHtml(m.tipe)}</td>
          <td class="py-2.5 px-3 font-extrabold text-merah-700">${Number(m.qtyDelta || 0)}</td>
          <td class="py-2.5 px-3 font-bold">${Number(m.stokAkhir || 0)}</td>
          <td class="py-2.5 px-3 text-slate-600">${escapeHtml(m.petugas)} &bull; ${escapeHtml(m.catatan)}</td>
        </tr>
      `).join('');
    }

    function updateOutgoingGoodsPartialDom() {
      const outgoingList = getFilteredOutgoingMovements();
      const countEl = document.getElementById('manajer-outgoing-count');
      if (countEl) countEl.textContent = String(outgoingList.length);
      refreshPartialSection('manajer-outgoing-tbody', renderOutgoingGoodsRowsHtml(outgoingList));
    }

    function renderManajerOutgoingGoodsSection() {
      const outgoingList = getFilteredOutgoingMovements();

      return `
        <div class="space-y-4 text-xs">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Catat Barang Keluar Gerai (Non-Kasir / Distribusi / Rusak / Retur)</h3>
              <p class="text-slate-500">Setiap pencatatan barang keluar akan mengurangi stok fisik barang secara otomatis dan masuk ke riwayat mutasi.</p>
            </div>
            <form onsubmit="handleRecordOutgoingGoods(event)" class="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div class="md:col-span-4">
                <label class="block font-bold mb-1">Pilih Barang *</label>
                <select id="out-product-id" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                  ${(appState.products || []).map((p) => `<option value="${p.id}">${escapeHtml(p.nama)} (Stok: ${Number(p.stok || 0)})</option>`).join('')}
                </select>
              </div>
              <div class="md:col-span-2">
                <label class="block font-bold mb-1">Jumlah Keluar *</label>
                <input type="number" id="out-qty" min="1" required value="1" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
              </div>
              <div class="md:col-span-3">
                <label class="block font-bold mb-1">Jenis Pengeluaran Barang</label>
                <select id="out-jenis" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                  <option value="Barang Keluar - Distribusi / Konsumsi">Distribusi / Konsumsi</option>
                  <option value="Barang Keluar - Rusak / Kedaluwarsa">Rusak / Kedaluwarsa</option>
                  <option value="Barang Keluar - Retur Supplier">Retur Supplier</option>
                </select>
              </div>
              <div class="md:col-span-3">
                <label class="block font-bold mb-1">Keterangan / Penerima</label>
                <input type="text" id="out-catatan" placeholder="Catatan singkat" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
              </div>
              <div class="md:col-span-12 flex justify-end">
                <button type="submit" class="px-5 py-2.5 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold cursor-pointer">
                  Simpan Barang Keluar
                </button>
              </div>
            </form>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="font-extrabold text-slate-900 text-sm">Riwayat Barang Keluar (<span id="manajer-outgoing-count">${outgoingList.length}</span>)</div>
              <input type="date" id="manajer-outgoing-date-input" value="${escapeHtml(manajerOutgoingDateFilter)}" onchange="manajerOutgoingDateFilter = this.value; updateOutgoingGoodsPartialDom();" class="px-3 py-1.5 rounded-xl border border-slate-300" />
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                    <th class="py-2.5 px-3">Waktu</th>
                    <th class="py-2.5 px-3">Barang</th>
                    <th class="py-2.5 px-3">Jenis</th>
                    <th class="py-2.5 px-3">Qty</th>
                    <th class="py-2.5 px-3">Stok Akhir</th>
                    <th class="py-2.5 px-3">Petugas &amp; Catatan</th>
                  </tr>
                </thead>
                <tbody id="manajer-outgoing-tbody" class="divide-y divide-slate-100">
                  ${renderOutgoingGoodsRowsHtml(outgoingList)}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    function renderManajerPortal() {
      const activeShift = getActiveKasirSession();
      const rt = calculateRealtimeOmzetAndShuMetrics();
      return `
        <div class="space-y-5">
          <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold mb-2">
                PORTAL MANAJER GERAI &amp; KASIR POS
              </div>
              <h1 class="text-xl sm:text-2xl font-extrabold text-slate-900">Operasional Gerai, Shift Kasir &amp; Stok</h1>
              <p class="text-xs text-slate-500 mt-1">Kelola kasir POS, pencatatan barang keluar, stok &amp; retur, serta rekap tutup shift kasir.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <div class="px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div class="text-[10px] text-slate-500">Omzet POS Hari Ini</div>
                <div class="font-extrabold text-sm text-slate-900">${formatRupiah(rt.omzetHarian)}</div>
              </div>
              <div class="px-4 py-2.5 rounded-2xl ${activeShift ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'} border">
                <div class="text-[10px]">Status Shift</div>
                <div class="font-extrabold text-sm">${activeShift ? `${escapeHtml(activeShift.shift)} Aktif` : 'Belum Buka Shift'}</div>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap gap-2 text-xs">
            ${[
              { id: 'kasir', label: 'Kasir POS & Shift' },
              { id: 'barang-keluar', label: 'Barang Keluar' },
              { id: 'stok-retur', label: 'Stok & Retur Barang' },
              { id: 'riwayat-shift', label: 'Riwayat Tutup Shift' }
            ].map((t) => `
              <button type="button" onclick="manajerActiveTab = '${t.id}'; renderApp();"
                class="px-4 py-2.5 rounded-xl font-extrabold cursor-pointer ${manajerActiveTab === t.id ? 'bg-merah-700 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}">
                ${t.label}
              </button>
            `).join('')}
          </div>

          ${manajerActiveTab === 'kasir' ? renderKasirPosSection() : ''}
          ${manajerActiveTab === 'barang-keluar' ? renderManajerOutgoingGoodsSection() : ''}
          ${manajerActiveTab === 'stok-retur' ? renderPengurusStokReturSection() : ''}
          ${manajerActiveTab === 'riwayat-shift' ? renderPengurusShiftHistorySection() : ''}
        </div>
      `;
    }

