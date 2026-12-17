    function getActiveKasirSession() {
      return (appState.kasirSessions || []).find((s) => s.status === 'Belum Tutup Shift') || null;
    }

    function openStartKasirShiftModal() {
      const defaultKasir = authSession?.role === 'kasir' ? authSession.nama : (authSession?.nama || 'Kasir Shift');
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Mulai Penjagaan Shift Kasir</h3>
            <p class="text-xs text-slate-300">Catat petugas kasir &amp; modal awal laci sebelum transaksi</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitStartKasirShift(event)" class="p-6 space-y-3 text-xs">
          <div>
            <label class="block font-bold mb-1">Nama Kasir Bertugas</label>
            <input type="text" id="shift-kasir-name" required value="${escapeHtml(defaultKasir)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block font-bold mb-1">Pilih Shift</label>
              <select id="shift-slot" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Shift 1">Shift 1 (Pagi)</option>
                <option value="Shift 2">Shift 2 (Siang/Sore)</option>
                <option value="Shift 3">Shift 3 (Malam)</option>
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Modal Awal Laci (Rp)</label>
              <input type="number" id="shift-modal-awal" min="0" value="200000" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Buka Shift Sekarang</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function submitStartKasirShift(e) {
      e.preventDefault();
      if (getActiveKasirSession()) {
        showToast('Masih ada shift kasir yang aktif. Tutup shift aktif terlebih dahulu.', 'warning');
        closeModal(true);
        return;
      }
      const namaKasir = document.getElementById('shift-kasir-name').value.trim();
      const shift = document.getElementById('shift-slot').value;
      const modalAwal = Number(document.getElementById('shift-modal-awal').value || 0);
      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');

      appState.kasirSessions.unshift({
        id: 'SHF-' + Date.now(),
        namaKasir,
        shift,
        waktuMulai: nowStr,
        waktuSelesai: null,
        modalAwal,
        jumlahTransaksi: 0,
        totalOmsetTransaksi: 0,
        omsetTunaiSistem: 0,
        omsetNonTunaiSistem: 0,
        estimasiLabaKotor: 0,
        uangFisikAktual: null,
        selisihOmset: null,
        catatanTutup: '',
        status: 'Belum Tutup Shift'
      });

      saveAppState();
      closeModal(true);
      showToast(`Shift kasir (${shift} — ${namaKasir}) dimulai.`, 'success');
      renderApp();
    }

    function attemptSwitchShiftWarning() {
      const active = getActiveKasirSession();
      if (!active) {
        openStartKasirShiftModal();
        return;
      }
      openModal(`
        <div class="bg-amber-600 text-white px-6 py-4 flex items-center justify-between">
          <h3 class="font-bold text-base">Peringatan Pergantian Shift</h3>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-4 text-xs">
          <p class="text-slate-700">Sesi <strong>${escapeHtml(active.shift)}</strong> oleh <strong>${escapeHtml(active.namaKasir)}</strong> masih berstatus <strong>Belum Tutup Shift</strong>. Anda wajib melakukan <strong>Tutup Shift</strong> dan hitung uang fisik sebelum membuka shift baru.</p>
          <div class="flex justify-end gap-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Kembali</button>
            <button type="button" onclick="openTutupShiftModal('${active.id}')" class="px-4 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Lanjut Tutup Shift</button>
          </div>
        </div>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function openTutupShiftModal(shiftId) {
      const s = (appState.kasirSessions || []).find((x) => x.id === shiftId);
      if (!s) return;
      const expectedCash = Number(s.modalAwal || 0) + Number(s.omsetTunaiSistem || 0);
      openModal(`
        <div class="bg-merah-800 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Tutup Shift &amp; Rekonsiliasi Kas Laci</h3>
            <p class="text-xs text-merah-100">${escapeHtml(s.namaKasir)} &bull; ${escapeHtml(s.shift)}</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitTutupShift(event, '${s.id}')" class="p-6 space-y-3 text-xs">
          <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
            <div class="flex justify-between"><span>Modal Awal Laci:</span><strong>${formatRupiah(s.modalAwal)}</strong></div>
            <div class="flex justify-between"><span>Omset Tunai Sistem:</span><strong>${formatRupiah(s.omsetTunaiSistem)}</strong></div>
            <div class="flex justify-between"><span>Omset Non-Tunai Sistem:</span><strong>${formatRupiah(s.omsetNonTunaiSistem)}</strong></div>
            <div class="flex justify-between pt-1 border-t border-slate-200 text-slate-900"><span>Total Uang Tunai Seharusnya di Laci:</span><strong>${formatRupiah(expectedCash)}</strong></div>
          </div>
          <div>
            <label class="block font-bold mb-1">Jumlah Uang Tunai Fisik di Laci (Rp) *</label>
            <input type="number" id="close-shift-cash" min="0" required value="${expectedCash}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-extrabold" />
          </div>
          <div>
            <label class="block font-bold mb-1">Catatan Serah Terima Shift</label>
            <input type="text" id="close-shift-note" placeholder="Catatan kondisi kasir / selisih bila ada" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Selesaikan Tutup Shift</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    function submitTutupShift(e, shiftId) {
      e.preventDefault();
      const s = (appState.kasirSessions || []).find((x) => x.id === shiftId);
      if (!s) return;
      const actualCash = Number(document.getElementById('close-shift-cash').value || 0);
      const note = document.getElementById('close-shift-note').value.trim();
      const expectedCash = Number(s.modalAwal || 0) + Number(s.omsetTunaiSistem || 0);

      s.uangFisikAktual = actualCash;
      s.selisihOmset = actualCash - expectedCash;
      s.catatanTutup = note;
      s.waktuSelesai = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');
      s.status = 'Sudah Tutup Shift';

      saveAppState();
      closeModal(true);
      showToast(`Shift ${s.shift} ditutup. Selisih kas: ${formatRupiah(s.selisihOmset)}.`, s.selisihOmset === 0 ? 'success' : 'warning');
      renderApp();
    }

    function classifyInstallmentStatus(inst) {
      if (inst.status === 'Lunas') {
        return { code: 'LUNAS', label: 'Lunas', daysLate: 0, remainingTolerance: 0 };
      }
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const due = new Date(inst.jatuhTempo + 'T00:00:00');
      const diffDays = Math.floor((today - due) / (1000 * 60 * 60 * 24));
      const tolerance = Number(appState.ratSettings.toleransiHariMandet ?? 3);

      if (diffDays > tolerance) {
        return { code: 'MANDET', label: 'Mandet (SHU Beku)', daysLate: diffDays, remainingTolerance: 0 };
      }
      if (diffDays > 0) {
        return { code: 'TOLERANSI', label: 'Masa Toleransi', daysLate: diffDays, remainingTolerance: tolerance - diffDays };
      }
      if (diffDays >= -3) {
        return { code: 'JATUH_TEMPO_SEGERA', label: 'Jatuh Tempo Segera', daysLate: 0, remainingTolerance: tolerance };
      }
      return { code: 'BELUM_JATUH_TEMPO', label: 'Belum Jatuh Tempo', daysLate: 0, remainingTolerance: tolerance };
    }

    function evaluateMemberShuStatus(member) {
      if (member.statusKeanggotaan !== 'Aktif') {
        return { isDibekukan: true, statusLabel: 'Non-Aktif / Keluar', overdueDetails: [] };
      }
      const overdueDetails = [];
      (member.loans || []).forEach((loan) => {
        (loan.installments || []).forEach((inst) => {
          const st = classifyInstallmentStatus(inst);
          if (st.code === 'MANDET') {
            overdueDetails.push(`${loan.id} Cicilan #${inst.nomor} (telat ${st.daysLate} hr)`);
          }
        });
      });
      if (overdueDetails.length > 0) {
        return { isDibekukan: true, statusLabel: 'DIBEKUKAN (Cicilan Mandet)', overdueDetails };
      }
      return { isDibekukan: false, statusLabel: 'Dapat Dicairkan', overdueDetails: [] };
    }

    function calculateRealtimeOmzetAndShuMetrics() {
      const todayStr = formatLocalDateIso();
      let omzetHarian = 0;
      let omzetAkumulasi = 0;
      let marginKasirHarian = 0;
      let marginKasirAkumulasi = 0;

      (appState.transactions || []).forEach((trx) => {
        if (trx.status === 'Dibatalkan / Retur') return;
        const omzet = Number(trx.totalBelanja || 0);
        const hpp = Number(trx.totalHpp || 0);
        const laba = Math.max(0, omzet - hpp);
        omzetAkumulasi += omzet;
        marginKasirAkumulasi += laba;
        if (String(trx.tanggal || '').startsWith(todayStr)) {
          omzetHarian += omzet;
          marginKasirHarian += laba;
        }
      });

      let pendapatanBungaPinjaman = 0;
      (appState.members || []).forEach((m) => {
        (m.loans || []).forEach((loan) => {
          const pokokPerBulan = Number(loan.pokokPinjaman || 0) / Math.max(1, Number(loan.tenor || 1));
          (loan.installments || []).forEach((inst) => {
            if (inst.status === 'Lunas') {
              pendapatanBungaPinjaman += Math.max(0, Number(inst.nominal || 0) - pokokPerBulan);
            }
          });
        });
      });
      pendapatanBungaPinjaman = Math.round(pendapatanBungaPinjaman);

      const basisShuAwal = Number(appState.ratSettings?.totalShuKoperasiTahunIni || 0);
      const shuKotorHarian = marginKasirHarian;
      const shuKotorAkumulasi = basisShuAwal + marginKasirAkumulasi + pendapatanBungaPinjaman;

      let operasionalHarianTotal = 0;
      let operasionalBulananTotal = 0;
      let totalOperasional = 0;
      (appState.operationalExpenses || []).forEach((exp) => {
        const nom = Number(exp.nominal || 0);
        totalOperasional += nom;
        if (exp.kategori === 'Operasional Harian') {
          operasionalHarianTotal += nom;
        } else {
          operasionalBulananTotal += nom;
        }
      });

      const sisaShuBersihTersedia = shuKotorAkumulasi - totalOperasional;
      const rasioOperasionalPersen = shuKotorAkumulasi > 0 ? (totalOperasional / shuKotorAkumulasi) * 100 : 0;

      return {
        omzetHarian,
        omzetAkumulasi,
        marginKasirHarian,
        marginKasirAkumulasi,
        pendapatanBungaPinjaman,
        basisShuAwal,
        shuKotorHarian,
        shuKotorAkumulasi,
        operasionalHarianTotal,
        operasionalBulananTotal,
        totalOperasional,
        sisaShuBersihTersedia,
        rasioOperasionalPersen
      };
    }

    function calculateMemberEstimatedShu(member) {
      const r = appState.ratSettings;
      const rt = calculateRealtimeOmzetAndShuMetrics();
      const totalShuPool = rt.sisaShuBersihTersedia > 0 ? rt.sisaShuBersihTersedia : Number(r.totalShuKoperasiTahunIni || 0);
      const pModalPct = Number(r.persentaseShu?.jasaModal || 0);
      const pUsahaPct = Number(r.persentaseShu?.jasaUsaha || 0);
      const danaJasaModal = Math.round(totalShuPool * (pModalPct / 100));
      const danaJasaUsaha = Math.round(totalShuPool * (pUsahaPct / 100));

      const activeMembers = (appState.members || []).filter((m) => m.statusKeanggotaan === 'Aktif');
      const totalSimpananAll = activeMembers.reduce(
        (sum, m) => sum + Number(m.saldoPokok || 0) + Number(m.saldoWajib || 0) + Number(m.saldoSukarela || 0),
        0
      );
      const totalBelanjaAll = activeMembers.reduce((sum, m) => sum + Number(m.belanjaPeriodeShuIni || 0), 0);

      if (member.statusKeanggotaan !== 'Aktif') {
        return {
          totalShuPool, pModalPct, pUsahaPct, danaJasaModal, danaJasaUsaha,
          memberSimpanan: 0, totalSimpananAll, porsiModalPersen: 0,
          memberBelanja: 0, totalBelanjaAll, porsiUsahaPersen: 0,
          jasaModal: 0, jasaUsaha: 0, totalShu: 0
        };
      }

      const memberSimpanan = Number(member.saldoPokok || 0) + Number(member.saldoWajib || 0) + Number(member.saldoSukarela || 0);
      const memberBelanja = Number(member.belanjaPeriodeShuIni || 0);
      const porsiModalPersen = totalSimpananAll > 0 ? (memberSimpanan / totalSimpananAll) * 100 : 0;
      const porsiUsahaPersen = totalBelanjaAll > 0 ? (memberBelanja / totalBelanjaAll) * 100 : 0;

      const jasaModal = totalSimpananAll > 0 ? Math.round((memberSimpanan / totalSimpananAll) * danaJasaModal) : 0;
      const jasaUsaha = totalBelanjaAll > 0 ? Math.round((memberBelanja / totalBelanjaAll) * danaJasaUsaha) : 0;

      return {
        totalShuPool,
        pModalPct,
        pUsahaPct,
        danaJasaModal,
        danaJasaUsaha,
        memberSimpanan,
        totalSimpananAll,
        porsiModalPersen,
        memberBelanja,
        totalBelanjaAll,
        porsiUsahaPersen,
        jasaModal,
        jasaUsaha,
        totalShu: jasaModal + jasaUsaha
      };
    }

    function handleRecordOperationalExpense(e) {
      e.preventDefault();
      const kategori = document.getElementById('opr-kategori').value;
      const keterangan = document.getElementById('opr-keterangan').value.trim();
      const nominal = Number(document.getElementById('opr-nominal').value || 0);
      if (!keterangan || nominal <= 0) return;

      const rtBefore = calculateRealtimeOmzetAndShuMetrics();
      const sisaShuTersedia = Number(rtBefore.shuKotorAkumulasi || 0) - Number(rtBefore.totalOperasional || 0);

      if (nominal > sisaShuTersedia) {
        showToast(
          `PENGINGAT BATAS SHU: Pengeluaran (${formatRupiah(nominal)}) melebihi sisa SHU tersedia (${formatRupiah(sisaShuTersedia)})! Kurangi nominal atau tambah basis SHU terlebih dahulu.`,
          'error'
        );
        return;
      }

      const todayStr = formatLocalDateIso();
      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');
      appState.operationalExpenses.unshift({
        id: 'OPR-' + Date.now(),
        tanggal: todayStr,
        waktu: nowStr,
        kategori,
        keterangan,
        nominal,
        petugas: getCurrentActorName('Pengurus')
      });

      const rtAfter = calculateRealtimeOmzetAndShuMetrics();
      saveAppState();
      if (rtAfter.sisaShuBersihTersedia <= 0 || rtAfter.rasioOperasionalPersen >= 90) {
        showToast(`PERINGATAN KRITIS: Pemakaian SHU mencapai ${rtAfter.rasioOperasionalPersen.toFixed(1)}% (Sisa SHU: ${formatRupiah(rtAfter.sisaShuBersihTersedia)})!`, 'error');
      } else if (rtAfter.rasioOperasionalPersen >= 75) {
        showToast(`Pengingat Waspada: Pemakaian SHU mencapai ${rtAfter.rasioOperasionalPersen.toFixed(1)}% dari total SHU.`, 'warning');
      } else {
        showToast(`Pengeluaran SHU [${kategori}] sebesar ${formatRupiah(nominal)} dicatat.`, 'success');
      }
      renderApp();
    }

    function deleteOperationalExpense(expId) {
      recordTombstone('operationalExpenses', expId);
      appState.operationalExpenses = (appState.operationalExpenses || []).filter((x) => x.id !== expId);
      saveAppState();
      showToast('Catatan pengeluaran operasional dihapus.', 'info');
      renderApp();
    }

    function getOperationalBreakdownByCategory() {
      let modalTotal = 0;
      let harianTotal = 0;
      let bulananTotal = 0;
      let pengembanganTotal = 0;

      (appState.operationalExpenses || []).forEach((exp) => {
        const nom = Number(exp.nominal || 0);
        const cat = String(exp.kategori || '');
        if (cat === 'Keperluan Modal' || cat.toLowerCase().includes('modal')) {
          modalTotal += nom;
        } else if (cat === 'Operasional Harian' || cat.toLowerCase().includes('harian')) {
          harianTotal += nom;
        } else if (cat === 'Operasional Bulanan' || cat.toLowerCase().includes('bulanan')) {
          bulananTotal += nom;
        } else if (cat === 'Pengembangan Koperasi' || cat.toLowerCase().includes('pengembangan')) {
          pengembanganTotal += nom;
        } else {
          harianTotal += nom;
        }
      });

      return {
        modalTotal,
        harianTotal,
        bulananTotal,
        pengembanganTotal,
        grandTotal: modalTotal + harianTotal + bulananTotal + pengembanganTotal
      };
    }

    function renderRealtimeOmzetShuOverviewCards(isPengurus = false) {
      const rt = calculateRealtimeOmzetAndShuMetrics();
      const cat = getOperationalBreakdownByCategory();
      const isOverBudget = rt.totalOperasional > rt.shuKotorAkumulasi;
      const isKritis = rt.rasioOperasionalPersen >= 90 || isOverBudget;
      const isWaspada = !isKritis && rt.rasioOperasionalPersen >= 75;

      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Pemantauan Omzet &amp; SHU Real-Time (Harian &amp; Akumulasi)</h3>
              <p class="text-slate-500">Sumber pembentukan SHU koperasi beserta rasio pemakaian dana SHU secara transparan.</p>
            </div>
            <span class="px-3 py-1 rounded-full font-extrabold text-[11px] ${isKritis ? 'bg-merah-100 text-merah-800' : isWaspada ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}">
              Terpakai: ${rt.rasioOperasionalPersen.toFixed(1)}% dari SHU (${formatRupiah(rt.totalOperasional)} / ${formatRupiah(rt.shuKotorAkumulasi)})
            </span>
          </div>

          ${isPengurus && (isKritis || isWaspada) ? `
            <div class="p-3.5 rounded-xl border ${isKritis ? 'bg-merah-50 border-merah-300 text-merah-900' : 'bg-amber-50 border-amber-300 text-amber-950'} font-bold">
              ${isOverBudget
                ? `PENGINGAT MELEBIHI SHU: Total pengeluaran (${formatRupiah(rt.totalOperasional)}) melebihi SHU tersedia (${formatRupiah(rt.shuKotorAkumulasi)})! Pengeluaran baru diblokir hingga saldo SHU mencukupi.`
                : isKritis
                  ? `PERINGATAN KRITIS (${rt.rasioOperasionalPersen.toFixed(1)}%): Pengeluaran hampir menghabiskan seluruh SHU tersedia! Sisa SHU: ${formatRupiah(Math.max(0, rt.shuKotorAkumulasi - rt.totalOperasional))}.`
                  : `PENGINGAT WASPADA (${rt.rasioOperasionalPersen.toFixed(1)}%): Pemakaian SHU sudah melebihi 75%. Sisa batas aman pengeluaran SHU: ${formatRupiah(Math.max(0, rt.shuKotorAkumulasi - rt.totalOperasional))}.`}
            </div>
          ` : ''}

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
              <div class="text-slate-500 font-semibold">Omzet Kasir Hari Ini / Akumulasi</div>
              <div class="font-extrabold text-sm text-slate-900 mt-1">${formatRupiah(rt.omzetHarian)}</div>
              <div class="text-[10px] text-slate-500 mt-0.5">Akumulasi: <strong>${formatRupiah(rt.omzetAkumulasi)}</strong></div>
            </div>
            <div class="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <div class="text-emerald-900 font-semibold">SHU Kotor Hari Ini / Akumulasi</div>
              <div class="font-extrabold text-sm text-emerald-950 mt-1">${formatRupiah(rt.shuKotorHarian)}</div>
              <div class="text-[10px] text-emerald-800 mt-0.5">Akumulasi SHU Kotor: <strong>${formatRupiah(rt.shuKotorAkumulasi)}</strong></div>
            </div>
            <div class="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200">
              <div class="text-amber-900 font-semibold">Total Pengeluaran dari SHU</div>
              <div class="font-extrabold text-sm text-amber-950 mt-1">${formatRupiah(rt.totalOperasional)}</div>
              <div class="text-[10px] text-amber-800 mt-0.5">Modal: ${formatRupiah(cat.modalTotal)} &bull; Harian: ${formatRupiah(cat.harianTotal)} &bull; Bulanan: ${formatRupiah(cat.bulananTotal)} &bull; Pengembangan: ${formatRupiah(cat.pengembanganTotal)}</div>
            </div>
            <div class="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200">
              <div class="text-blue-900 font-semibold">Sisa SHU Bersih Tersedia</div>
              <div class="font-extrabold text-sm ${rt.sisaShuBersihTersedia < 0 ? 'text-merah-700' : 'text-blue-950'} mt-1">${formatRupiah(rt.sisaShuBersihTersedia)}</div>
              <div class="text-[10px] text-blue-800 mt-0.5">Batas maksimal pengeluaran tambahan</div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-[11px]">
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span class="text-slate-600">1. Margin Laba Kasir (POS):</span>
              <strong class="text-slate-900">${formatRupiah(rt.marginKasirAkumulasi)}</strong>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span class="text-slate-600">2. Jasa / Bunga Pinjaman Lunas:</span>
              <strong class="text-slate-900">${formatRupiah(rt.pendapatanBungaPinjaman)}</strong>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span class="text-slate-600">3. Saldo Basis SHU Tahun Buku:</span>
              <strong class="text-slate-900">${formatRupiah(rt.basisShuAwal)}</strong>
            </div>
          </div>
        </div>
      `;
    }

    function calculatePengurusTreasuryBalance() {
      let netSimpananMutasi = 0;
      let totalPokokPinjamanCair = 0;
      let totalAngsuranLunasMasuk = 0;

      (appState.members || []).forEach((m) => {
        const mutasiList = Array.isArray(m.mutasiSimpanan) ? m.mutasiSimpanan : [];
        if (mutasiList.length > 0) {
          mutasiList.forEach((mut) => {
            const nom = Math.max(0, Number(mut.nominal || 0));
            if (mut.tipe === 'tarik') {
              netSimpananMutasi -= nom;
            } else {
              netSimpananMutasi += nom;
            }
          });
        } else {
          netSimpananMutasi +=
            Number(m.saldoPokok || 0) +
            Number(m.saldoWajib || 0) +
            Number(m.saldoSukarela || 0);
        }

        (m.loans || []).forEach((loan) => {
          totalPokokPinjamanCair += Math.max(0, Number(loan.pokokPinjaman || 0));
          (loan.installments || []).forEach((inst) => {
            if (inst.status === 'Lunas') {
              totalAngsuranLunasMasuk += Math.max(0, Number(inst.nominal || 0));
            }
          });
        });
      });

      const rt = calculateRealtimeOmzetAndShuMetrics();
      const totalPencairanShuKeluar = Object.values(appState.shuDisbursements || {}).reduce(
        (sum, d) => {
          const metode = String(d?.metode || '').toLowerCase();
          return metode !== 'simpanan sukarela' ? sum + Math.max(0, Number(d?.nominal || 0)) : sum;
        },
        0
      );

      const saldoBawaan = (appState.tutupBukuArchives || []).reduce(
        (sum, arc) => sum + Number(arc.kasBawaan || 0),
        0
      );

      const totalKasMasuk =
        saldoBawaan +
        netSimpananMutasi +
        Math.max(0, Number(rt.omzetAkumulasi || 0)) +
        totalAngsuranLunasMasuk +
        Math.max(0, Number(rt.basisShuAwal || 0));

      const totalKasKeluar =
        totalPokokPinjamanCair +
        Math.max(0, Number(rt.totalOperasional || 0)) +
        totalPencairanShuKeluar;

      const saldoSeharusnyaAda = totalKasMasuk - totalKasKeluar;

      return {
        saldoBawaan,
        totalSimpananMasuk: netSimpananMutasi,
        omzetKasirMasuk: rt.omzetAkumulasi,
        totalAngsuranLunasMasuk,
        basisShuAwal: rt.basisShuAwal,
        totalKasMasuk,
        totalPokokPinjamanCair,
        totalOperasional: rt.totalOperasional,
        totalPencairanShuKeluar,
        totalPencairanShuTunai: totalPencairanShuKeluar,
        totalKasKeluar,
        saldoSeharusnyaAda
      };
    }

    function handleVerifyTreasuryCash(e) {
      e.preventDefault();
      const fisikTunai = Number(document.getElementById('treasury-cash-physical').value || 0);
      const saldoBank = Number(document.getElementById('treasury-bank-balance').value || 0);
      const totalAktual = fisikTunai + saldoBank;
      const tr = calculatePengurusTreasuryBalance();
      const selisih = totalAktual - tr.saldoSeharusnyaAda;

      if (!Array.isArray(appState.treasuryAudits)) appState.treasuryAudits = [];
      appState.treasuryAudits.unshift({
        waktu: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
        fisikTunai,
        saldoBank,
        totalAktual,
        saldoSistem: tr.saldoSeharusnyaAda,
        selisih
      });
      saveAppState();
      if (selisih < 0) {
        showToast(`PERINGATAN SELISIH KAS: Saldo fisik & bank kurang ${formatRupiah(Math.abs(selisih))} dari catatan sistem!`, 'error');
      } else {
        showToast(`Rekonsiliasi kas pengurus sesuai (Selisih: ${formatRupiah(selisih)}).`, 'success');
      }
      renderApp();
    }

    function renderPengurusTreasuryControlCard() {
      const tr = calculatePengurusTreasuryBalance();
      const lastAudit = (appState.treasuryAudits || [])[0];

      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Total Keuangan yang Seharusnya Ada di Pengurus (Kontrol Anti Kebocoran)</h3>
              <p class="text-slate-500">Akumulasi seluruh kas masuk tercatat dikurangi kas keluar tercatat untuk memastikan tidak ada pengeluaran tanpa catatan.</p>
            </div>
            <div class="px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-right">
              <div class="text-[10px] text-slate-300">Saldo Keuangan Wajib Ada</div>
              <div class="font-extrabold text-base sm:text-lg text-emerald-300">${formatRupiah(tr.saldoSeharusnyaAda)}</div>
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
            <div class="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-1">
              <div class="font-extrabold text-emerald-900">Arus Kas Masuk Tercatat (${formatRupiah(tr.totalKasMasuk)})</div>
              ${tr.saldoBawaan ? `<div class="flex justify-between"><span>Saldo Bawaan Tahun Buku Sebelumnya:</span><strong>${formatRupiah(tr.saldoBawaan)}</strong></div>` : ''}
              <div class="flex justify-between"><span>Simpanan Bersih Anggota (Setoran - Penarikan):</span><strong>${formatRupiah(tr.totalSimpananMasuk)}</strong></div>
              <div class="flex justify-between"><span>Omzet Penjualan Kasir POS:</span><strong>${formatRupiah(tr.omzetKasirMasuk)}</strong></div>
              <div class="flex justify-between"><span>Angsuran Pinjaman Lunas:</span><strong>${formatRupiah(tr.totalAngsuranLunasMasuk)}</strong></div>
              <div class="flex justify-between"><span>Saldo Basis SHU Tahun Buku:</span><strong>${formatRupiah(tr.basisShuAwal)}</strong></div>
            </div>

            <div class="p-3.5 rounded-xl bg-merah-50/50 border border-merah-200 space-y-1">
              <div class="font-extrabold text-merah-900">Arus Kas Keluar Tercatat (${formatRupiah(tr.totalKasKeluar)})</div>
              <div class="flex justify-between"><span>Pokok Pinjaman Dicairkan ke Anggota:</span><strong>${formatRupiah(tr.totalPokokPinjamanCair)}</strong></div>
              <div class="flex justify-between"><span>Biaya Operasional Harian &amp; Bulanan:</span><strong>${formatRupiah(tr.totalOperasional)}</strong></div>
              <div class="flex justify-between"><span>Pencairan SHU Keluar (Tunai / Transfer):</span><strong>${formatRupiah(tr.totalPencairanShuKeluar)}</strong></div>
            </div>
          </div>

          <form onsubmit="handleVerifyTreasuryCash(event)" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
            <div class="sm:col-span-4">
              <input type="number" id="treasury-cash-physical" min="0" required placeholder="Uang Tunai di Brankas (Rp)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div class="sm:col-span-4">
              <input type="number" id="treasury-bank-balance" min="0" required placeholder="Saldo Rekening Bank Koperasi (Rp)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-bold" />
            </div>
            <div class="sm:col-span-4">
              <button type="submit" class="w-full py-2 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer">
                Cocokkan Kas Fisik &amp; Bank
              </button>
            </div>
          </form>

          ${lastAudit ? `
            <div class="p-3 rounded-xl border ${lastAudit.selisih < 0 ? 'bg-merah-50 border-merah-300 text-merah-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'} flex flex-wrap items-center justify-between gap-2">
              <span>Pengecekan Terakhir (${escapeHtml(lastAudit.waktu)}): Aktual <strong>${formatRupiah(lastAudit.totalAktual)}</strong> vs Sistem <strong>${formatRupiah(lastAudit.saldoSistem)}</strong></span>
              <strong class="font-extrabold">Selisih: ${lastAudit.selisih > 0 ? '+' : ''}${formatRupiah(lastAudit.selisih)} ${lastAudit.selisih < 0 ? '(TERDETEKSI SELISIH KURANG!)' : '(COCOK)'}</strong>
            </div>
          ` : ''}
        </div>
      `;
    }

/* ===== NOTIFIKASI OTOMATIS VIA WHATSAPP ===== */
function getOverdueLoansForWA() {
  const alerts = [];
  (appState.members || []).forEach((m) => {
    if (m.statusKeanggotaan !== 'Aktif') return;
    (m.loans || []).forEach((loan) => {
      (loan.installments || []).forEach((inst) => {
        if (inst.status !== 'Lunas') {
          const st = classifyInstallmentStatus(inst);
          if (st.code === 'MANDET' || st.code === 'TOLERANSI' || st.code === 'JATUH_TEMPO_SEGERA') {
            alerts.push({ member: m, loan, installment: inst, status: st, phone: m.noHp });
          }
        }
      });
    });
  });
  return alerts;
}
function getShuReadyMembers() {
  const list = [];
  (appState.members || []).forEach((m) => {
    if (m.statusKeanggotaan !== 'Aktif') return;
    const st = evaluateMemberShuStatus(m);
    const est = calculateMemberEstimatedShu(m);
    const already = appState.shuDisbursements && appState.shuDisbursements[m.id];
    if (!st.isDibekukan && est.totalShu > 0 && !already) {
      list.push({ member: m, est, phone: m.noHp });
    }
  });
  return list;
}
function buildLoanReminderWAText(item) {
  const m = item.member;
  const inst = item.installment;
  return [`*PENGINGAT CICILAN PINJAMAN — KOPERASI MERAH PUTIH PADALARANG*`, `Halo ${m.namaLengkap} (${m.nomorAnggota}),`, `Cicilan pinjaman Anda:`, `• Pinjaman : ${item.loan.id}`, `• Cicilan  : #${inst.nomor}`, `• Nominal  : ${formatRupiah(inst.nominal)}`, `• Jatuh Tempo : ${inst.jatuhTempo}`, `• Status   : ${item.status.label}`, ``, `Silakan segera melunasi ke Pengurus koperasi agar SHU Anda tidak dibekukan.`, `Terima kasih.`].join('\n');
}
function buildShuReadyWAText(item) {
  const m = item.member;
  const est = item.est;
  return [`*INFO SHU SIAP CAIR — KOPERASI MERAH PUTIH PADALARANG*`, `Halo ${m.namaLengkap} (${m.nomorAnggota}),`, `Estimasi Bagian Hasil (SHU) tahun buku ${appState.meta.tahunBukuAktif} Anda telah siap dicairkan:`, `• Estimasi SHU : ${formatRupiah(est.totalShu)}`, `  - Jasa Modal : ${formatRupiah(est.jasaModal)}`, `  - Jasa Usaha  : ${formatRupiah(est.jasaUsaha)}`, ``, `Silakan hubungi Pengurus untuk pencairan SHU (Tunai atau Simpanan Sukarela).`, `Terima kasih.`].join('\n');
}
function sendReminderWA(phone, text) { window.open(`https://wa.me/${normalizeWaPhone(phone)}?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); }
function renderPengurusWANotificationSection() {
  const overdue = getOverdueLoansForWA();
  const shuReady = getShuReadyMembers();
  const total = overdue.length + shuReady.length;
  return `<div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5 text-xs sm:text-sm"><div class="flex items-center justify-between gap-3"><div><div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold mb-2">NOTIFIKASI OTOMATIS VIA WHATSAPP</div><h2 class="text-lg font-extrabold text-slate-900">Pengingat PINJAMAN &amp; SHU</h2><p class="text-slate-500">Klik tombol di bawah untuk membuka WhatsApp dan mengirim pengingat ke anggota terkait.</p></div><span class="px-3 py-1 rounded-full bg-merah-100 text-merah-800 font-bold text-sm">${total} Anggota Perlu Kontak</span></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4"><div class="bg-amber-50 border border-amber-200 rounded-2xl p-4"><div class="flex items-center gap-2 mb-3"><i data-lucide="alert-circle" class="w-5 h-5 text-amber-700"></i><span class="font-bold text-amber-900 text-sm">Cicilan Pinjaman Terlambat / Segera Jatuh Tempo (${overdue.length})</span></div>${overdue.length === 0 ? `<div class="text-center text-slate-400 text-xs py-4">Semua anggota lancar membayar cicilan.</div>` : overdue.map((item) => `<div class="p-3 rounded-xl bg-white border border-amber-200 mb-3"><div class="font-bold text-slate-900 text-sm">${escapeHtml(item.member.namaLengkap)} <span class="font-mono text-[10px] text-slate-500">(${item.member.nomorAnggota})</span></div><div class="text-[11px] text-slate-600">${item.loan.id} • Cicilan #${item.installment.nomor}</div><div class="text-sm font-bold text-merah-700 mt-1">${formatRupiah(item.installment.nominal)}</div><div class="text-[10px] text-slate-500 mt-1">Jatuh tempo: ${item.installment.jatuhTempo}</div><button onclick="sendReminderWA('${escapeHtml(item.phone)}', buildLoanReminderWAText(${JSON.stringify(item).replace(/"/g, '&quot;')}))" class="w-full mt-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer">Kirim Pengingat WA</button></div>`).join('')}</div><div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-4"><div class="flex items-center gap-2 mb-3"><i data-lucide="award" class="w-5 h-5 text-emerald-700"></i><span class="font-bold text-emerald-900 text-sm">SHU Siap Dicairkan (${shuReady.length})</span></div>${shuReady.length === 0 ? `<div class="text-center text-slate-400 text-xs py-4">Tidak ada anggota yang SHU-nya siap cair saat ini.</div>` : shuReady.map((item) => `<div class="p-3 rounded-xl bg-white border border-emerald-200 mb-3"><div class="font-bold text-slate-900 text-sm">${escapeHtml(item.member.namaLengkap)} <span class="font-mono text-[10px] text-slate-500">(${item.member.nomorAnggota})</span></div><div class="text-sm font-bold text-emerald-700 mt-1">Estimasi SHU: ${formatRupiah(item.est.totalShu)}</div><div class="text-[10px] text-slate-500 mt-1">Jasa Modal ${formatRupiah(item.est.jasaModal)} + Jasa Usaha ${formatRupiah(item.est.jasaUsaha)}</div><button onclick="sendReminderWA('${escapeHtml(item.phone)}', buildShuReadyWAText(item))" class="w-full mt-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer">Kirim Info WA</button></div>`).join('')}</div></div></div>`;
}