    function openAddLoanModal(memberId) {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      const defBunga = Number(appState.ratSettings.bungaPinjamanPersen || 1.5);
      const defSkema = appState.ratSettings.skemaBunga || 'Flat';
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Buat Pinjaman Baru Anggota</h3>
            <p class="text-xs text-slate-300">${escapeHtml(m.namaLengkap)} (${escapeHtml(m.nomorAnggota)})</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitAddLoan(event, '${m.id}')" class="p-6 space-y-3 text-xs">
          <div>
            <label class="block font-bold mb-1">Pokok Pinjaman (Rp) *</label>
            <input type="number" id="loan-pokok" min="100000" step="50000" required value="1200000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-bold mb-1">Tenor (Bulan)</label>
              <input type="number" id="loan-tenor" min="1" max="36" required value="6" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Bunga / Bln (%)</label>
              <input type="number" id="loan-bunga" min="0" max="20" step="0.1" required value="${defBunga}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Skema Bunga</label>
              <select id="loan-skema" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Flat" ${defSkema === 'Flat' ? 'selected' : ''}>Flat</option>
                <option value="Menurun" ${defSkema === 'Menurun' ? 'selected' : ''}>Menurun</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block font-bold mb-1">Tanggal Pencairan</label>
            <input type="date" id="loan-tgl-cair" required value="${formatLocalDateIso()}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Cairkan &amp; Buat Jadwal Cicilan</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function submitAddLoan(e, memberId) {
      e.preventDefault();
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      const pokok = Number(document.getElementById('loan-pokok').value || 0);
      const tenor = Math.max(1, Number(document.getElementById('loan-tenor').value || 1));
      const bungaPersen = Number(document.getElementById('loan-bunga').value || 0);
      const skemaBunga = document.getElementById('loan-skema').value || 'Flat';
      const tglCair = document.getElementById('loan-tgl-cair').value || formatLocalDateIso();

      if (pokok <= 0) {
        showToast('Pokok pinjaman harus lebih dari 0.', 'error');
        return;
      }

      const pokokPerBulan = pokok / tenor;
      const installments = [];
      for (let i = 1; i <= tenor; i++) {
        const sisaPokok = skemaBunga === 'Menurun' ? Math.max(0, pokok - pokokPerBulan * (i - 1)) : pokok;
        const bungaBulanIni = sisaPokok * (bungaPersen / 100);
        const nominalCicilan = Math.round(pokokPerBulan + bungaBulanIni);
        installments.push({
          nomor: i,
          jatuhTempo: addDaysToIso(tglCair, i * 30),
          nominal: nominalCicilan,
          status: 'Belum Bayar',
          tanggalBayar: null,
          metodeBayar: null
        });
      }

      if (!Array.isArray(m.loans)) m.loans = [];
      const loanId = 'PINJ-' + Date.now().toString().slice(-6);
      m.loans.unshift({
        id: loanId,
        tanggalCair: tglCair,
        pokokPinjaman: pokok,
        tenor,
        bungaPersen,
        skemaBunga,
        installments
      });

      saveAppState();
      closeModal(true);
      expandedLoanMembers[m.id] = true;
      showToast(`Pinjaman ${loanId} (${formatRupiah(pokok)}) untuk ${m.namaLengkap} berhasil dibuat.`, 'success');
      renderApp();
    }

    function payLoanInstallment(memberId, loanId, instNumber, method = 'Tunai') {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      const loan = (m.loans || []).find((l) => l.id === loanId);
      if (!loan) return;
      const inst = (loan.installments || []).find((c) => Number(c.nomor) === Number(instNumber));
      if (!inst || inst.status === 'Lunas') return;

      inst.status = 'Lunas';
      inst.tanggalBayar = formatLocalDateIso();
      inst.metodeBayar = method;

      saveAppState();
      showToast(`Cicilan #${inst.nomor} (${loan.id}) atas nama ${m.namaLengkap} ditandai LUNAS.`, 'success');
      renderApp();
    }

    function openDepositModal(memberId) {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Catat Setoran / Penarikan Simpanan</h3>
            <p class="text-xs text-slate-300">${escapeHtml(m.namaLengkap)} (${escapeHtml(m.nomorAnggota)})</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitMemberDeposit(event, '${m.id}')" class="p-6 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold mb-1">Jenis Simpanan</label>
              <select id="dep-jenis" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Pokok">Simpanan Pokok</option>
                <option value="Wajib" selected>Simpanan Wajib</option>
                <option value="Sukarela">Simpanan Sukarela</option>
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Arah Mutasi</label>
              <select id="dep-tipe" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="tambah">Setor / Tambah (+)</option>
                <option value="tarik">Tarik Saldo (-)</option>
              </select>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold mb-1">Nominal (Rp) *</label>
              <input type="number" id="dep-nominal" min="1000" step="1000" required value="50000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Metode Pembayaran</label>
              <select id="dep-metode" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Tunai">Tunai</option>
                <option value="Non-Tunai (Transfer)">Non-Tunai (Transfer)</option>
              </select>
            </div>
          </div>
          <div>
            <label class="block font-bold mb-1">Catatan Mutasi</label>
            <input type="text" id="dep-catatan" placeholder="Contoh: Setoran simpanan wajib bulan berjalan" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Simpan Mutasi</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function submitMemberDeposit(e, memberId) {
      e.preventDefault();
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      const jenis = document.getElementById('dep-jenis').value;
      const tipe = document.getElementById('dep-tipe').value;
      const nominal = Number(document.getElementById('dep-nominal').value || 0);
      const metode = document.getElementById('dep-metode').value;
      const catatan = document.getElementById('dep-catatan').value.trim();

      if (nominal <= 0) {
        showToast('Nominal harus lebih dari 0.', 'error');
        return;
      }

      const fieldMap = { Pokok: 'saldoPokok', Wajib: 'saldoWajib', Sukarela: 'saldoSukarela' };
      const saldoKey = fieldMap[jenis] || 'saldoWajib';
      const currentSaldo = Number(m[saldoKey] || 0);

      if (tipe === 'tarik' && currentSaldo < nominal) {
        showToast(`Saldo simpanan ${jenis} tidak mencukupi (${formatRupiah(currentSaldo)}).`, 'error');
        return;
      }

      m[saldoKey] = tipe === 'tambah' ? currentSaldo + nominal : currentSaldo - nominal;
      if (!Array.isArray(m.mutasiSimpanan)) m.mutasiSimpanan = [];
      m.mutasiSimpanan.unshift({
        id: 'MUT-' + Date.now(),
        tanggal: formatLocalDateIso(),
        jenis,
        tipe,
        nominal,
        metode,
        catatan: catatan || `${tipe === 'tambah' ? 'Setoran' : 'Penarikan'} Simpanan ${jenis}`,
        petugas: getCurrentActorName('Pengurus')
      });

      saveAppState();
      closeModal(true);
      showToast(`Mutasi simpanan ${jenis} (${formatRupiah(nominal)}) untuk ${m.namaLengkap} berhasil disimpan.`, 'success');
      renderApp();
    }

    function renderPengurusLoansListHtml() {
      const q = loanSearchQuery.trim().toLowerCase();
      const filteredMembers = (appState.members || []).filter((m) => {
        if (!q) return true;
        return (
          m.namaLengkap.toLowerCase().includes(q) ||
          m.nomorAnggota.toLowerCase().includes(q) ||
          String(m.nik || '').includes(q)
        );
      });

      const itemsHtml = filteredMembers.map((m) => {
        const loans = m.loans || [];
        const hasMandet = loans.some((l) => (l.installments || []).some((c) => classifyInstallmentStatus(c).code === 'MANDET'));
        const hasTolerance = loans.some((l) => (l.installments || []).some((c) => classifyInstallmentStatus(c).code === 'TOLERANSI'));
        const allPaid = loans.length > 0 && loans.every((l) => (l.installments || []).every((c) => c.status === 'Lunas'));

        if (loanStatusFilter === 'Mandet' && !hasMandet) return '';
        if (loanStatusFilter === 'Toleransi' && !hasTolerance) return '';
        if (loanStatusFilter === 'Lunas' && !allPaid) return '';

        const isExpanded = Boolean(expandedLoanMembers[m.id]);
        const totalPokok = loans.reduce((sum, l) => sum + Number(l.pokokPinjaman || 0), 0);

        return `
          <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="font-extrabold text-sm text-slate-900">${escapeHtml(m.namaLengkap)} <span class="font-mono text-xs text-slate-500">(${escapeHtml(m.nomorAnggota)})</span></div>
                <div class="text-[11px] text-slate-500">Jumlah Pinjaman: ${loans.length} &bull; Total Pokok: <strong>${formatRupiah(totalPokok)}</strong></div>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" onclick="openDepositModal('${m.id}')" class="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer">+/- Simpanan</button>
                <button type="button" onclick="openAddLoanModal('${m.id}')" class="px-3 py-1.5 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">+ Pinjaman Baru</button>
                <button type="button" onclick="expandedLoanMembers['${m.id}'] = !expandedLoanMembers['${m.id}']; updateLoansPartialDom();" class="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
                  ${isExpanded ? 'Tutup Jadwal' : 'Detail Cicilan'}
                </button>
              </div>
            </div>

            ${isExpanded ? (loans.length === 0 ? `
              <div class="p-3 rounded-xl bg-white border border-slate-200 text-slate-400">Anggota ini belum memiliki pinjaman aktif.</div>
            ` : loans.map((loan) => `
              <div class="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="font-bold text-slate-900">${escapeHtml(loan.id)} &bull; Cair: ${escapeHtml(loan.tanggalCair)} &bull; Pokok: ${formatRupiah(loan.pokokPinjaman)} (${escapeHtml(loan.skemaBunga)} ${loan.bungaPersen}%/bln)</div>
                </div>
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr class="text-slate-500 border-b border-slate-100">
                        <th class="py-1.5 px-2">Ke-#</th>
                        <th class="py-1.5 px-2">Jatuh Tempo</th>
                        <th class="py-1.5 px-2">Nominal</th>
                        <th class="py-1.5 px-2">Status</th>
                        <th class="py-1.5 px-2 text-right">Pembayaran</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${(loan.installments || []).map((inst) => {
                        const cls = classifyInstallmentStatus(inst);
                        return `
                          <tr>
                            <td class="py-1.5 px-2 font-mono font-bold">#${inst.nomor}</td>
                            <td class="py-1.5 px-2 font-mono">${escapeHtml(inst.jatuhTempo)}</td>
                            <td class="py-1.5 px-2 font-bold">${formatRupiah(inst.nominal)}</td>
                            <td class="py-1.5 px-2">
                              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${cls.code === 'LUNAS' ? 'bg-emerald-100 text-emerald-800' : cls.code === 'MANDET' ? 'bg-merah-100 text-merah-800' : cls.code === 'TOLERANSI' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}">
                                ${escapeHtml(cls.label)}
                              </span>
                            </td>
                            <td class="py-1.5 px-2 text-right">
                              ${inst.status === 'Lunas'
                                ? `<span class="text-emerald-700 font-bold">Lunas (${escapeHtml(inst.tanggalBayar || '-')})</span>`
                                : `<button type="button" onclick="payLoanInstallment('${m.id}', '${loan.id}', ${inst.nomor}, 'Tunai')" class="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] cursor-pointer">Bayar Lunas</button>`}
                            </td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `).join('')) : ''}
          </div>
        `;
      }).join('');

      return itemsHtml.trim() || `<div class="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl">Tidak ada data simpanan/pinjaman yang sesuai filter.</div>`;
    }

    function updateLoansPartialDom() {
      refreshPartialSection('pengurus-loans-list', renderPengurusLoansListHtml());
      const filterWrap = document.getElementById('pengurus-loans-filter-btns');
      if (filterWrap) {
        filterWrap.innerHTML = ['Semua', 'Mandet', 'Toleransi', 'Lunas'].map((st) => `
          <button type="button" onclick="loanStatusFilter = '${st}'; updateLoansPartialDom();"
            class="px-3.5 py-2 rounded-xl font-bold cursor-pointer ${loanStatusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">
            ${st}
          </button>
        `).join('');
      }
    }

    function renderPengurusLoansSection() {
      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <input type="text" id="pengurus-loan-search-input" value="${escapeHtml(loanSearchQuery)}" oninput="loanSearchQuery = this.value; updateLoansPartialDom();"
              placeholder="Cari anggota pinjaman berdasarkan Nama, No. Anggota, atau NIK..."
              class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300" />
            <div id="pengurus-loans-filter-btns" class="flex flex-wrap gap-1.5">
              ${['Semua', 'Mandet', 'Toleransi', 'Lunas'].map((st) => `
                <button type="button" onclick="loanStatusFilter = '${st}'; updateLoansPartialDom();"
                  class="px-3.5 py-2 rounded-xl font-bold cursor-pointer ${loanStatusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">
                  ${st}
                </button>
              `).join('')}
            </div>
          </div>

          <div id="pengurus-loans-list" class="space-y-3">
            ${renderPengurusLoansListHtml()}
          </div>
        </div>
      `;
    }

    function openAddProductModal() {
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Tambah Barang / Produk Baru Gerai</h3>
            <p class="text-xs text-slate-300">Catat barcode, HPP, harga jual, dan stok awal</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitAddProduct(event)" class="p-6 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold mb-1">Barcode / SKU *</label>
              <input type="text" id="prod-barcode" required placeholder="8991001006" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono" />
            </div>
            <div>
              <label class="block font-bold mb-1">Stok Awal *</label>
              <input type="number" id="prod-stok" min="0" required value="10" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
          </div>
          <div>
            <label class="block font-bold mb-1">Nama Barang *</label>
            <input type="text" id="prod-nama" required placeholder="Contoh: Tepung Terigu 1kg" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
          </div>
          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block font-bold mb-1">HPP (Rp) *</label>
              <input type="number" id="prod-hpp" min="0" required value="10000" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Harga Jual (Rp) *</label>
              <input type="number" id="prod-jual" min="0" required value="12500" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Batas Min. Stok</label>
              <input type="number" id="prod-min" min="0" required value="5" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Simpan Barang</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function submitAddProduct(e) {
      e.preventDefault();
      const barcode = document.getElementById('prod-barcode').value.trim();
      const nama = document.getElementById('prod-nama').value.trim();
      const stok = Number(document.getElementById('prod-stok').value || 0);
      const hpp = Number(document.getElementById('prod-hpp').value || 0);
      const hargaJual = Number(document.getElementById('prod-jual').value || 0);
      const batasStokMinimum = Number(document.getElementById('prod-min').value || 5);

      const newProd = {
        id: 'PRD-' + Date.now(),
        barcode,
        nama,
        hpp,
        hargaJual,
        stok,
        batasStokMinimum
      };
      appState.products.unshift(newProd);

      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');
      appState.stockMovements.unshift({
        id: 'STK-' + Date.now(),
        tanggal: nowStr,
        barcode,
        namaProduk: nama,
        tipe: 'Restok / Stok Masuk',
        qtyDelta: stok,
        stokAkhir: stok,
        catatan: 'Input barang baru gerai',
        petugas: getCurrentActorName('Pengurus')
      });

      saveAppState();
      closeModal(true);
      showToast(`Barang "${nama}" ditambahkan ke katalog gerai.`, 'success');
      renderApp();
    }

    function openRestockProductModal(productId) {
      const prod = (appState.products || []).find((p) => p.id === productId);
      if (!prod) return;
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Restok / Penyesuaian Stok Barang</h3>
            <p class="text-xs text-slate-300">${escapeHtml(prod.nama)} &bull; Stok saat ini: ${Number(prod.stok || 0)}</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitRestockProduct(event, '${prod.id}')" class="p-6 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold mb-1">Tipe Mutasi</label>
              <select id="restock-type" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Restok / Stok Masuk">Restok / Stok Masuk (+)</option>
                <option value="Retur Pelanggan (Masuk)">Retur Pelanggan (+)</option>
                <option value="Koreksi Rusak / Hilang (-)">Koreksi Rusak / Hilang (-)</option>
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Jumlah Unit *</label>
              <input type="number" id="restock-qty" min="1" required value="5" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
          </div>
          <div>
            <label class="block font-bold mb-1">Catatan Mutasi</label>
            <input type="text" id="restock-note" placeholder="Nomor nota / alasan restok atau retur" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Simpan Mutasi Stok</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function submitRestockProduct(e, productId) {
      e.preventDefault();
      const prod = (appState.products || []).find((p) => p.id === productId);
      if (!prod) return;
      const tipe = document.getElementById('restock-type').value;
      const qty = Math.max(1, Number(document.getElementById('restock-qty').value || 1));
      const note = document.getElementById('restock-note').value.trim();
      const isMinus = tipe.includes('(-)');

      if (isMinus && Number(prod.stok || 0) < qty) {
        showToast(`Stok "${prod.nama}" hanya ${prod.stok} unit.`, 'error');
        return;
      }

      const delta = isMinus ? -qty : qty;
      prod.stok = Number(prod.stok || 0) + delta;
      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');

      appState.stockMovements.unshift({
        id: 'STK-' + Date.now(),
        tanggal: nowStr,
        barcode: prod.barcode,
        namaProduk: prod.nama,
        tipe,
        qtyDelta: delta,
        stokAkhir: prod.stok,
        catatan: note || tipe,
        petugas: getCurrentActorName('Pengurus')
      });

      saveAppState();
      closeModal(true);
      showToast(`Stok "${prod.nama}" diperbarui menjadi ${prod.stok} unit.`, 'success');
      renderApp();
    }

    function processTransactionReturn(trxId) {
      const trx = (appState.transactions || []).find((t) => t.id === trxId);
      if (!trx || trx.status === 'Dibatalkan / Retur') return;

      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');
      (trx.items || []).forEach((item) => {
        const prod = (appState.products || []).find((p) => p.id === item.productId);
        if (prod) {
          prod.stok = Number(prod.stok || 0) + Number(item.qty || 0);
          appState.stockMovements.unshift({
            id: 'RET-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            tanggal: nowStr,
            barcode: prod.barcode,
            namaProduk: prod.nama,
            tipe: 'Retur Penjualan (Masuk Stok)',
            qtyDelta: Number(item.qty || 0),
            stokAkhir: prod.stok,
            catatan: `Retur transaksi ${trx.id}`,
            petugas: getCurrentActorName('Pengurus')
          });
        }
      });

      if (trx.memberId) {
        const member = (appState.members || []).find((m) => m.id === trx.memberId);
        if (member) {
          member.totalBelanjaSejakAwal = Math.max(0, Number(member.totalBelanjaSejakAwal || 0) - Number(trx.totalBelanja || 0));
          member.belanjaPeriodeShuIni = Math.max(0, Number(member.belanjaPeriodeShuIni || 0) - Number(trx.totalBelanja || 0));
        }
      }

      if (trx.shiftId) {
        const shift = (appState.kasirSessions || []).find((s) => s.id === trx.shiftId);
        if (shift) {
          const trxLaba = Number(trx.labaKotor || 0);
          const trxTotal = Number(trx.totalBelanja || 0);
          shift.jumlahTransaksi = Math.max(0, Number(shift.jumlahTransaksi || 0) - 1);
          shift.totalOmsetTransaksi = Math.max(0, Number(shift.totalOmsetTransaksi || 0) - trxTotal);
          shift.estimasiLabaKotor = Math.max(0, Number(shift.estimasiLabaKotor || 0) - trxLaba);
          if (trx.metodePembayaran === 'Tunai') {
            shift.omsetTunaiSistem = Math.max(0, Number(shift.omsetTunaiSistem || 0) - trxTotal);
          } else {
            shift.omsetNonTunaiSistem = Math.max(0, Number(shift.omsetNonTunaiSistem || 0) - trxTotal);
          }
        }
      }

      trx.status = 'Dibatalkan / Retur';
      saveAppState();
      showToast(`Transaksi ${trx.id} diretur dan stok barang dikembalikan.`, 'warning');
      renderApp();
    }

    function renderPengurusStokReturSection() {
      const products = (appState.products || []).filter((p) => {
        if (!productFilterLowStockOnly) return true;
        return Number(p.stok || 0) <= Number(p.batasStokMinimum || 5);
      });

      return `
        <div class="space-y-4 text-xs">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-extrabold text-slate-900 text-sm">Inventaris Stok Barang Gerai (${products.length})</h3>
                <p class="text-slate-500">Pantau stok menipis, tambah produk baru, atau lakukan restok/koreksi unit.</p>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" onclick="productFilterLowStockOnly = !productFilterLowStockOnly; renderApp();" class="px-3.5 py-2 rounded-xl border font-bold cursor-pointer ${productFilterLowStockOnly ? 'bg-amber-100 border-amber-300 text-amber-950' : 'bg-slate-100 border-slate-200 text-slate-700'}">
                  ${productFilterLowStockOnly ? 'Menampilkan Stok Menipis' : 'Filter Stok Menipis'}
                </button>
                <button type="button" onclick="openAddProductModal()" class="px-4 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">+ Barang Baru</button>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                    <th class="py-2.5 px-3">Barcode &amp; Barang</th>
                    <th class="py-2.5 px-3">HPP</th>
                    <th class="py-2.5 px-3">Harga Jual</th>
                    <th class="py-2.5 px-3">Stok (Min.)</th>
                    <th class="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${products.map((p) => {
                    const isLow = Number(p.stok || 0) <= Number(p.batasStokMinimum || 5);
                    return `
                      <tr>
                        <td class="py-2.5 px-3">
                          <div class="font-extrabold text-slate-900">${escapeHtml(p.nama)}</div>
                          <div class="font-mono text-[10px] text-slate-500">${escapeHtml(p.barcode)}</div>
                        </td>
                        <td class="py-2.5 px-3">${formatRupiah(p.hpp)}</td>
                        <td class="py-2.5 px-3 font-bold text-slate-900">${formatRupiah(p.hargaJual)}</td>
                        <td class="py-2.5 px-3">
                          <span class="px-2.5 py-0.5 rounded-full font-bold text-[10px] ${isLow ? 'bg-merah-100 text-merah-800' : 'bg-emerald-100 text-emerald-800'}">
                            ${Number(p.stok || 0)} unit (Min: ${Number(p.batasStokMinimum || 5)})
                          </span>
                        </td>
                        <td class="py-2.5 px-3 text-right">
                          <button type="button" onclick="openRestockProductModal('${p.id}')" class="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-[10px] cursor-pointer">Restok / Koreksi</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div class="font-extrabold text-slate-900 text-sm">Riwayat Transaksi Kasir &amp; Retur (${(appState.transactions || []).length})</div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                    <th class="py-2.5 px-3">ID &amp; Waktu</th>
                    <th class="py-2.5 px-3">Pembeli &amp; Kasir</th>
                    <th class="py-2.5 px-3">Total</th>
                    <th class="py-2.5 px-3">Status</th>
                    <th class="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${(appState.transactions || []).length === 0 ? `
                    <tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada transaksi kasir tercatat.</td></tr>
                  ` : (appState.transactions || []).map((t) => `
                    <tr>
                      <td class="py-2.5 px-3">
                        <div class="font-mono font-bold text-slate-900">${escapeHtml(t.id)}</div>
                        <div class="text-[10px] text-slate-500">${escapeHtml(t.tanggal)}</div>
                      </td>
                      <td class="py-2.5 px-3">
                        <div class="font-bold">${escapeHtml(t.pembeli)}</div>
                        <div class="text-[10px] text-slate-500">Kasir: ${escapeHtml(t.kasir)} &bull; ${escapeHtml(t.metodePembayaran)}</div>
                      </td>
                      <td class="py-2.5 px-3 font-extrabold text-slate-900">${formatRupiah(t.totalBelanja)}</td>
                      <td class="py-2.5 px-3">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${t.status === 'Dibatalkan / Retur' ? 'bg-merah-100 text-merah-800' : 'bg-emerald-100 text-emerald-800'}">${escapeHtml(t.status)}</span>
                      </td>
                      <td class="py-2.5 px-3 text-right">
                        <div class="inline-flex gap-1.5">
                          <button type="button" onclick="printPosReceipt('${t.id}')" class="px-2.5 py-1 rounded-lg border border-slate-300 font-bold text-[10px] cursor-pointer">Struk</button>
                          ${t.status !== 'Dibatalkan / Retur' ? `<button type="button" onclick="processTransactionReturn('${t.id}')" class="px-2.5 py-1 rounded-lg bg-merah-50 border border-merah-300 text-merah-800 font-bold text-[10px] cursor-pointer">Retur</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    function getFilteredKasirSessions() {
      return (appState.kasirSessions || []).filter((s) => {
        const matchDate = !shiftHistoryFilterDate || String(s.waktuMulai || '').startsWith(shiftHistoryFilterDate);
        const matchShift = shiftHistoryFilterShift === 'Semua' || s.shift === shiftHistoryFilterShift;
        const matchKasir = !shiftHistoryFilterKasir.trim() || String(s.namaKasir || '').toLowerCase().includes(shiftHistoryFilterKasir.trim().toLowerCase());
        return matchDate && matchShift && matchKasir;
      });
    }

    function renderShiftHistoryRowsHtml(list) {
      if (list.length === 0) {
        return `<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada riwayat sesi shift kasir yang cocok.</td></tr>`;
      }
      return list.map((s) => `
        <tr>
          <td class="py-2.5 px-3">
            <div class="font-extrabold text-slate-900">${escapeHtml(s.shift)} &bull; ${escapeHtml(s.namaKasir)}</div>
            <div class="font-mono text-[10px] text-slate-500">${escapeHtml(s.id)} &bull; Modal: ${formatRupiah(s.modalAwal)}</div>
          </td>
          <td class="py-2.5 px-3 text-[11px]">
            <div>Mulai: ${escapeHtml(s.waktuMulai)}</div>
            <div class="text-slate-500">Tutup: ${escapeHtml(s.waktuSelesai || '-')}</div>
          </td>
          <td class="py-2.5 px-3">
            <div class="font-extrabold text-slate-900">${formatRupiah(s.totalOmsetTransaksi)} (${Number(s.jumlahTransaksi || 0)} trx)</div>
            <div class="text-[10px] text-slate-500">Tunai: ${formatRupiah(s.omsetTunaiSistem)} &bull; Non-Tunai: ${formatRupiah(s.omsetNonTunaiSistem)}</div>
          </td>
          <td class="py-2.5 px-3">
            ${s.uangFisikAktual !== null && s.uangFisikAktual !== undefined ? `
              <div class="font-bold">Fisik: ${formatRupiah(s.uangFisikAktual)}</div>
              <div class="text-[10px] font-extrabold ${Number(s.selisihOmset || 0) < 0 ? 'text-merah-700' : 'text-emerald-700'}">Selisih: ${formatRupiah(s.selisihOmset || 0)}</div>
            ` : `<span class="text-slate-400">-</span>`}
          </td>
          <td class="py-2.5 px-3">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${s.status === 'Sudah Tutup Shift' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}">${escapeHtml(s.status)}</span>
          </td>
        </tr>
      `).join('');
    }

    function updateShiftHistoryPartialDom() {
      const list = getFilteredKasirSessions();
      const countEl = document.getElementById('pengurus-shift-history-count');
      if (countEl) countEl.textContent = String(list.length);
      refreshPartialSection('pengurus-shift-history-tbody', renderShiftHistoryRowsHtml(list));
    }

    function renderPengurusShiftHistorySection() {
      const list = getFilteredKasirSessions();

      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Riwayat Sesi &amp; Tutup Shift Kasir (<span id="pengurus-shift-history-count">${list.length}</span>)</h3>
              <p class="text-slate-500">Audit omset tunai/non-tunai, modal awal, kas fisik laci, serta selisih per shift.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <input type="date" id="pengurus-shift-filter-date" value="${escapeHtml(shiftHistoryFilterDate)}" onchange="shiftHistoryFilterDate = this.value; updateShiftHistoryPartialDom();" class="px-3 py-1.5 rounded-xl border border-slate-300" />
              <select id="pengurus-shift-filter-slot" onchange="shiftHistoryFilterShift = this.value; updateShiftHistoryPartialDom();" class="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Semua" ${shiftHistoryFilterShift === 'Semua' ? 'selected' : ''}>Semua Shift</option>
                <option value="Shift 1" ${shiftHistoryFilterShift === 'Shift 1' ? 'selected' : ''}>Shift 1</option>
                <option value="Shift 2" ${shiftHistoryFilterShift === 'Shift 2' ? 'selected' : ''}>Shift 2</option>
                <option value="Shift 3" ${shiftHistoryFilterShift === 'Shift 3' ? 'selected' : ''}>Shift 3</option>
              </select>
              <input type="text" id="pengurus-shift-filter-kasir" value="${escapeHtml(shiftHistoryFilterKasir)}" oninput="shiftHistoryFilterKasir = this.value; updateShiftHistoryPartialDom();" placeholder="Nama kasir..." class="px-3 py-1.5 rounded-xl border border-slate-300" />
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                  <th class="py-2.5 px-3">Shift &amp; Kasir</th>
                  <th class="py-2.5 px-3">Waktu</th>
                  <th class="py-2.5 px-3">Omset Sistem</th>
                  <th class="py-2.5 px-3">Kas Fisik &amp; Selisih</th>
                  <th class="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody id="pengurus-shift-history-tbody" class="divide-y divide-slate-100">
                ${renderShiftHistoryRowsHtml(list)}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

