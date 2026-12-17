    function getFraudReviewStatus(flagId) {
      return (appState.fraudReviewStatuses && appState.fraudReviewStatuses[flagId]) || 'Belum Ditinjau';
    }

    function setFraudReviewStatus(flagId, status) {
      if (!appState.fraudReviewStatuses) appState.fraudReviewStatuses = {};
      appState.fraudReviewStatuses[flagId] = status;
      saveAppState();
      showToast(`Status temuan ${flagId} diubah menjadi "${status}".`, 'info');
      renderApp();
    }

    function collectFraudAlerts() {
      const alerts = [...(appState.fraudManualFlags || [])];
      const tolerance = Number(appState.ratSettings?.toleransiHariMandet ?? 3);

      (appState.kasirSessions || []).forEach((s) => {
        if (s.status === 'Sudah Tutup Shift' && Number(s.selisihOmset || 0) !== 0) {
          const sel = Number(s.selisihOmset || 0);
          alerts.push({
            id: `FRD-SHF-${s.id}`,
            severity: sel < -50000 ? 'Tinggi' : 'Sedang',
            kategori: 'Selisih Kas Shift Kasir',
            judul: `Selisih kas ${formatRupiah(sel)} pada ${s.shift} (${s.namaKasir})`,
            detail: `Modal awal ${formatRupiah(s.modalAwal)}, omset tunai ${formatRupiah(s.omsetTunaiSistem)}, kas fisik aktual ${formatRupiah(s.uangFisikAktual)}.`,
            waktu: s.waktuSelesai || s.waktuMulai
          });
        }
      });

      (appState.treasuryAudits || []).forEach((aud, idx) => {
        if (Number(aud.selisih || 0) < 0) {
          alerts.push({
            id: `FRD-TRS-${idx}-${aud.waktu}`,
            severity: 'Tinggi',
            kategori: 'Selisih Brankas / Bank Pengurus',
            judul: `Kas fisik & bank pengurus kurang ${formatRupiah(Math.abs(aud.selisih))}`,
            detail: `Aktual ${formatRupiah(aud.totalAktual)} vs catatan sistem ${formatRupiah(aud.saldoSistem)}.`,
            waktu: aud.waktu
          });
        }
      });

      (appState.members || []).forEach((m) => {
        (m.loans || []).forEach((loan) => {
          (loan.installments || []).forEach((inst) => {
            const st = classifyInstallmentStatus(inst);
            if (st.code === 'MANDET') {
              alerts.push({
                id: `FRD-LOAN-${loan.id}-${inst.nomor}`,
                severity: st.daysLate > tolerance + 7 ? 'Tinggi' : 'Sedang',
                kategori: 'Kredit Mandet / Lewat Toleransi',
                judul: `Cicilan #${inst.nomor} (${loan.id}) milik ${m.namaLengkap} telat ${st.daysLate} hari`,
                detail: `Nominal ${formatRupiah(inst.nominal)}, jatuh tempo ${inst.jatuhTempo}. Hak SHU anggota dibekukan otomatis.`,
                waktu: inst.jatuhTempo
              });
            }
          });
        });
      });

      (appState.transactions || []).forEach((trx) => {
        if (trx.status === 'Dibatalkan / Retur') {
          alerts.push({
            id: `FRD-RET-${trx.id}`,
            severity: 'Rendah',
            kategori: 'Pembatalan / Retur Transaksi POS',
            judul: `Transaksi ${trx.id} (${formatRupiah(trx.totalBelanja)}) dibatalkan / diretur`,
            detail: `Kasir: ${trx.kasir} • Pembeli: ${trx.pembeli}. Pastikan fisik barang kembali ke rak.`,
            waktu: trx.tanggal
          });
        }
      });

      return alerts;
    }

    function renderAntiFraudAlertsListHtml(allAlerts) {
      const filtered = allAlerts.filter((a) => {
        const rev = getFraudReviewStatus(a.id);
        const matchSev = fraudSeverityFilter === 'Semua' || a.severity === fraudSeverityFilter;
        const matchRev = fraudReviewFilter === 'Semua' || rev === fraudReviewFilter;
        return matchSev && matchRev;
      });

      if (filtered.length === 0) {
        return `<div class="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl">Tidak ada anomali atau temuan fraud yang cocok dengan filter saat ini.</div>`;
      }

      return `
        <div class="space-y-3">
          ${filtered.map((a) => {
            const rev = getFraudReviewStatus(a.id);
            const badgeCls = a.severity === 'Tinggi'
              ? 'bg-merah-100 text-merah-800'
              : a.severity === 'Sedang'
                ? 'bg-amber-100 text-amber-900'
                : 'bg-slate-200 text-slate-700';
            return `
              <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${badgeCls}">Risiko ${escapeHtml(a.severity)}</span>
                    <span class="font-bold text-slate-600">${escapeHtml(a.kategori)}</span>
                    <span class="font-mono text-[10px] text-slate-400">${escapeHtml(a.waktu || '')}</span>
                  </div>
                  <div class="font-extrabold text-sm text-slate-900">${escapeHtml(a.judul)}</div>
                  <div class="text-slate-600">${escapeHtml(a.detail)}</div>
                </div>
                <div class="shrink-0">
                  <select onchange="setFraudReviewStatus('${escapeJsSingleQuote(a.id)}', this.value)" class="px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold">
                    <option value="Belum Ditinjau" ${rev === 'Belum Ditinjau' ? 'selected' : ''}>Belum Ditinjau</option>
                    <option value="Sedang Diinvestigasi" ${rev === 'Sedang Diinvestigasi' ? 'selected' : ''}>Sedang Diinvestigasi</option>
                    <option value="Selesai / Klarifikasi Valid" ${rev === 'Selesai / Klarifikasi Valid' ? 'selected' : ''}>Selesai / Klarifikasi Valid</option>
                  </select>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    function updateAntiFraudPartialDom() {
      const allAlerts = collectFraudAlerts();
      refreshPartialSection('pengurus-antifraud-list', renderAntiFraudAlertsListHtml(allAlerts));
    }

    function renderPengurusAntiFraudSection() {
      const allAlerts = collectFraudAlerts();

      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Sistem Deteksi Dini &amp; Audit Anti-Fraud (${allAlerts.length})</h3>
              <p class="text-slate-500">Pemantauan otomatis selisih laci kasir, selisih brankas pengurus, kredit mandet, dan retur transaksi.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <select id="pengurus-fraud-sev-filter" onchange="fraudSeverityFilter = this.value; updateAntiFraudPartialDom();" class="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Semua" ${fraudSeverityFilter === 'Semua' ? 'selected' : ''}>Semua Tingkat Risiko</option>
                <option value="Tinggi" ${fraudSeverityFilter === 'Tinggi' ? 'selected' : ''}>Risiko Tinggi</option>
                <option value="Sedang" ${fraudSeverityFilter === 'Sedang' ? 'selected' : ''}>Risiko Sedang</option>
                <option value="Rendah" ${fraudSeverityFilter === 'Rendah' ? 'selected' : ''}>Risiko Rendah</option>
              </select>
              <select id="pengurus-fraud-rev-filter" onchange="fraudReviewFilter = this.value; updateAntiFraudPartialDom();" class="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Semua" ${fraudReviewFilter === 'Semua' ? 'selected' : ''}>Semua Status Tinjauan</option>
                <option value="Belum Ditinjau" ${fraudReviewFilter === 'Belum Ditinjau' ? 'selected' : ''}>Belum Ditinjau</option>
                <option value="Sedang Diinvestigasi" ${fraudReviewFilter === 'Sedang Diinvestigasi' ? 'selected' : ''}>Sedang Diinvestigasi</option>
                <option value="Selesai / Klarifikasi Valid" ${fraudReviewFilter === 'Selesai / Klarifikasi Valid' ? 'selected' : ''}>Selesai / Klarifikasi Valid</option>
              </select>
            </div>
          </div>

          <div id="pengurus-antifraud-list">
            ${renderAntiFraudAlertsListHtml(allAlerts)}
          </div>
        </div>
      `;
    }

    function handleSaveRatSettings(e) {
      e.preventDefault();
      const jasaModal = Number(document.getElementById('rat-jasa-modal').value || 0);
      const jasaUsaha = Number(document.getElementById('rat-jasa-usaha').value || 0);
      const danaCadangan = Number(document.getElementById('rat-cadangan').value || 0);
      const pengurus = Number(document.getElementById('rat-pengurus').value || 0);
      const sosialPendidikan = Number(document.getElementById('rat-sosial').value || 0);

      const totalPct = jasaModal + jasaUsaha + danaCadangan + pengurus + sosialPendidikan;
      if (Math.round(totalPct) !== 100) {
        showToast(`Total persentase pembagian SHU harus tepat 100% (Saat ini: ${totalPct}%).`, 'error');
        return;
      }

      appState.ratSettings = {
        persentaseShu: { jasaModal, jasaUsaha, danaCadangan, pengurus, sosialPendidikan },
        simpananPokokDefault: Number(document.getElementById('rat-pokok').value || 100000),
        simpananWajibDefault: Number(document.getElementById('rat-wajib').value || 50000),
        bungaPinjamanPersen: Number(document.getElementById('rat-bunga').value || 1.5),
        skemaBunga: document.getElementById('rat-skema').value || 'Flat',
        toleransiHariMandet: Number(document.getElementById('rat-toleransi').value || 3),
        totalShuKoperasiTahunIni: Number(document.getElementById('rat-basis-shu').value || 0)
      };
      appState.meta.rekeningKoperasi = document.getElementById('rat-rekening').value.trim() || appState.meta.rekeningKoperasi;

      saveAppState();
      showToast('Parameter RAT & pembagian SHU berhasil disimpan.', 'success');
      renderApp();
    }

    function disburseMemberShu(memberId, metode = 'Tunai') {
      const m = (appState.members || []).find((x) => x.id === memberId);
      if (!m) return;
      const statusShu = evaluateMemberShuStatus(m);
      if (statusShu.isDibekukan) {
        showToast(`SHU ${m.namaLengkap} dibekukan (${statusShu.statusLabel}) dan belum dapat dicairkan.`, 'error');
        return;
      }
      if (appState.shuDisbursements && appState.shuDisbursements[memberId]) {
        showToast(`SHU untuk ${m.namaLengkap} sudah dicairkan sebelumnya.`, 'warning');
        return;
      }

      const est = calculateMemberEstimatedShu(m);
      if (est.totalShu <= 0) {
        showToast('Nominal SHU anggota bernilai Rp 0.', 'warning');
        return;
      }

      const todayStr = formatLocalDateIso();
      if (metode === 'Simpanan Sukarela') {
        m.saldoSukarela = Number(m.saldoSukarela || 0) + est.totalShu;
        if (!Array.isArray(m.mutasiSimpanan)) m.mutasiSimpanan = [];
        m.mutasiSimpanan.unshift({
          id: 'MUT-SHU-' + Date.now(),
          tanggal: todayStr,
          jenis: 'Sukarela',
          tipe: 'tambah',
          nominal: est.totalShu,
          metode: 'Konversi SHU Tahunan',
          catatan: `Pencairan SHU Tahun Buku ${appState.meta.tahunBukuAktif}`,
          petugas: getCurrentActorName('Pengurus')
        });
      }

      if (!appState.shuDisbursements) appState.shuDisbursements = {};
      appState.shuDisbursements[memberId] = {
        tanggal: todayStr,
        nominal: est.totalShu,
        metode,
        petugas: getCurrentActorName('Pengurus')
      };

      saveAppState();
      showToast(`SHU ${m.namaLengkap} sebesar ${formatRupiah(est.totalShu)} dicairkan via ${metode}.`, 'success');
      renderApp();
    }

    function handleExecuteAnnualTutupBuku(e) {
      e.preventDefault();
      const confirmWord = (document.getElementById('tutup-buku-confirm')?.value || '').trim().toUpperCase();
      if (confirmWord !== 'TUTUP BUKU') {
        showToast('Ketik kata TUTUP BUKU untuk mengonfirmasi penutupan tahun buku.', 'error');
        return;
      }

      const oldYear = Number(appState.meta?.tahunBukuAktif || 2026);
      const nextYear = Number(document.getElementById('tutup-buku-next-year')?.value || (oldYear + 1));
      if (!Number.isInteger(nextYear) || nextYear <= oldYear) {
        showToast(`Tahun buku selanjutnya harus lebih besar dari ${oldYear}.`, 'error');
        return;
      }

      const rt = calculateRealtimeOmzetAndShuMetrics();
      const tr = typeof calculatePengurusTreasuryBalance === 'function'
        ? calculatePengurusTreasuryBalance()
        : { saldoSeharusnyaAda: 0 };
      const disbursements = appState.shuDisbursements || {};
      const totalNominalPencairan = Object.values(disbursements).reduce(
        (sum, d) => sum + Math.max(0, Number(d?.nominal || 0)),
        0
      );

      // Buat save point otomatis tanpa me-render ulang di tengah proses tutup buku
      if (typeof createLocalSavePoint === 'function') {
        createLocalSavePoint(`Pra-Tutup Buku ${oldYear}`, { silent: true });
      }

      if (!Array.isArray(appState.tutupBukuArchives)) appState.tutupBukuArchives = [];
      appState.tutupBukuArchives.unshift({
        id: 'TB-' + oldYear + '-' + Date.now(),
        tahunBuku: oldYear,
        tahunBerikutnya: nextYear,
        tanggalTutup: formatLocalDateIso(),
        petugas: getCurrentActorName('Pengurus'),
        jumlahTransaksi: (appState.transactions || []).filter((t) => t.status !== 'Dibatalkan / Retur').length,
        totalOmzet: rt.omzetAkumulasi,
        totalShuKotor: rt.shuKotorAkumulasi,
        totalOperasional: rt.totalOperasional,
        sisaShuBersih: rt.sisaShuBersihTersedia,
        jumlahPencairan: Object.keys(disbursements).length,
        totalNominalPencairan,
        saldoKasSeharusnya: tr.saldoSeharusnyaAda,
        rincianPengeluaran: [...(appState.operationalExpenses || [])]
      });

      // Reset akumulasi belanja periode SHU berjalan setiap anggota untuk memulai tahun buku baru,
      // sementara totalBelanjaSejakAwal (akumulasi sepanjang menjadi anggota) dan saldo simpanan tetap terjaga.
      (appState.members || []).forEach((m) => {
        m.belanjaPeriodeShuIni = 0;
      });

      // Reset transaksi & pencairan SHU tahun buku lama agar perhitungan SHU tahun buku baru dimulai bersih dari 0
      appState.transactions = [];
      appState.operationalExpenses = [];
      appState.shuDisbursements = {};
      appState.ratSettings.totalShuKoperasiTahunIni = 0;
      appState.meta.tahunBukuAktif = nextYear;
      appState.meta.tanggalTutupBuku = `${nextYear}-12-31`;

      saveAppState();
      showToast(`Tutup Buku Tahun ${oldYear} selesai! Periode SHU Tahun Buku ${nextYear} telah dimulai dan perhitungan SHU tahunan di-reset.`, 'success');
      renderApp();
    }

    function renderPengurusShuRatSection() {
      const r = appState.ratSettings;
      const p = r.persentaseShu || {};
      const rt = calculateRealtimeOmzetAndShuMetrics();

      return `
        <div class="space-y-5 text-xs">
          ${renderRealtimeOmzetShuOverviewCards(true)}

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div>
                <h3 class="font-extrabold text-slate-900 text-sm">Pengaturan Hasil RAT &amp; Alokasi SHU</h3>
                <p class="text-slate-500">Total persentase pos pembagian SHU wajib berjumlah 100%.</p>
              </div>
              <form onsubmit="handleSaveRatSettings(event)" class="space-y-3">
                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label class="block font-bold mb-1">Jasa Modal (%)</label>
                    <input type="number" id="rat-jasa-modal" step="0.5" min="0" max="100" required value="${Number(p.jasaModal || 25)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Jasa Usaha (%)</label>
                    <input type="number" id="rat-jasa-usaha" step="0.5" min="0" max="100" required value="${Number(p.jasaUsaha || 35)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Dana Cadangan (%)</label>
                    <input type="number" id="rat-cadangan" step="0.5" min="0" max="100" required value="${Number(p.danaCadangan || 20)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Pengurus (%)</label>
                    <input type="number" id="rat-pengurus" step="0.5" min="0" max="100" required value="${Number(p.pengurus || 10)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Sosial &amp; Pend. (%)</label>
                    <input type="number" id="rat-sosial" step="0.5" min="0" max="100" required value="${Number(p.sosialPendidikan || 10)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Toleransi Mandet (Hr)</label>
                    <input type="number" id="rat-toleransi" min="0" max="60" required value="${Number(r.toleransiHariMandet ?? 3)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2.5">
                  <div>
                    <label class="block font-bold mb-1">Simpanan Pokok Default (Rp)</label>
                    <input type="number" id="rat-pokok" min="0" required value="${Number(r.simpananPokokDefault || 100000)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Simpanan Wajib Default (Rp)</label>
                    <input type="number" id="rat-wajib" min="0" required value="${Number(r.simpananWajibDefault || 50000)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Bunga Pinjaman (%/bln)</label>
                    <input type="number" id="rat-bunga" step="0.1" min="0" required value="${Number(r.bungaPinjamanPersen || 1.5)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Skema Bunga</label>
                    <select id="rat-skema" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold">
                      <option value="Flat" ${r.skemaBunga === 'Flat' ? 'selected' : ''}>Flat</option>
                      <option value="Menurun" ${r.skemaBunga === 'Menurun' ? 'selected' : ''}>Menurun</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label class="block font-bold mb-1">Saldo Basis SHU Tahun Buku (Rp)</label>
                  <input type="number" id="rat-basis-shu" min="0" required value="${Number(r.totalShuKoperasiTahunIni || 0)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Rekening Resmi Koperasi</label>
                  <input type="text" id="rat-rekening" required value="${escapeHtml(appState.meta.rekeningKoperasi)}" class="w-full px-3 py-2 rounded-xl border border-slate-300" />
                </div>

                <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold cursor-pointer">
                  Simpan Pengaturan RAT
                </button>
              </form>
            </div>

            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div>
                <h3 class="font-extrabold text-slate-900 text-sm">Catat Pengeluaran Operasional dari Pos SHU</h3>
                <p class="text-slate-500">Sisa batas aman pengeluaran SHU: <strong>${formatRupiah(Math.max(0, rt.sisaShuBersihTersedia))}</strong></p>
              </div>
              <form onsubmit="handleRecordOperationalExpense(event)" class="space-y-3">
                <div class="grid grid-cols-2 gap-2.5">
                  <div>
                    <label class="block font-bold mb-1">Kategori Biaya</label>
                    <select id="opr-kategori" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold">
                      <option value="Operasional Harian">Operasional Harian</option>
                      <option value="Operasional Bulanan">Operasional Bulanan</option>
                      <option value="Keperluan Modal">Keperluan Modal</option>
                      <option value="Pengembangan Koperasi">Pengembangan Koperasi</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-bold mb-1">Nominal (Rp) *</label>
                    <input type="number" id="opr-nominal" min="1000" required placeholder="50000" class="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold" />
                  </div>
                </div>
                <div>
                  <label class="block font-bold mb-1">Keterangan Pengeluaran *</label>
                  <input type="text" id="opr-keterangan" required placeholder="Uraian keperluan operasional koperasi" class="w-full px-3 py-2 rounded-xl border border-slate-300" />
                </div>
                <button type="submit" class="w-full py-2.5 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold cursor-pointer">
                  Catat Pengeluaran SHU
                </button>
              </form>

              <div class="space-y-2 max-h-56 overflow-y-auto pt-2 border-t border-slate-100">
                ${(appState.operationalExpenses || []).map((exp) => `
                  <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-bold text-slate-900">${escapeHtml(exp.keterangan)}</div>
                      <div class="text-[10px] text-slate-500">${escapeHtml(exp.waktu || exp.tanggal)} &bull; ${escapeHtml(exp.kategori)}</div>
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="font-extrabold text-merah-700">${formatRupiah(exp.nominal)}</span>
                      <button type="button" onclick="deleteOperationalExpense('${exp.id}')" class="text-slate-400 hover:text-merah-700 font-bold cursor-pointer">x</button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 class="font-extrabold text-slate-900 text-sm">Tutup Buku Tahunan &amp; Reset Siklus SHU Tahun Berikutnya</h3>
                <p class="text-slate-500">Jalankan setelah pembagian/pencairan SHU Tahun Buku <strong>${appState.meta.tahunBukuAktif}</strong> selesai dilaksanakan. Sistem akan mengarsipkan laporan tahun berjalan, mereset belanja periode SHU &amp; pos SHU tahunan ke Rp 0 untuk tahun buku baru, serta mempertahankan total belanja sepanjang keanggotaan dan saldo simpanan anggota.</p>
              </div>
              <span class="px-3 py-1 rounded-full bg-slate-900 text-white font-bold text-[11px] shrink-0">Tahun Buku Aktif: ${appState.meta.tahunBukuAktif}</span>
            </div>

            <form onsubmit="handleExecuteAnnualTutupBuku(event)" class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div class="sm:col-span-3">
                <label class="block font-bold mb-1">Tahun Buku Selanjutnya</label>
                <input type="number" id="tutup-buku-next-year" required value="${Number(appState.meta.tahunBukuAktif || 2026) + 1}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-bold" />
              </div>
              <div class="sm:col-span-5">
                <label class="block font-bold mb-1">Ketik <span class="font-mono text-merah-700">TUTUP BUKU</span> untuk Konfirmasi</label>
                <input type="text" id="tutup-buku-confirm" required placeholder="TUTUP BUKU" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono uppercase" />
              </div>
              <div class="sm:col-span-4">
                <button type="submit" class="w-full py-2.5 px-4 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold cursor-pointer">
                  Tutup Buku &amp; Reset SHU Baru
                </button>
              </div>
            </form>

            ${(appState.tutupBukuArchives || []).length > 0 ? `
              <div class="pt-2 border-t border-slate-100 space-y-1.5">
                <div class="font-bold text-slate-700">Arsip Tutup Buku Sebelumnya:</div>
                ${(appState.tutupBukuArchives || []).map((arc) => `
                  <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-2 text-[11px]">
                    <span><strong>Tahun Buku ${arc.tahunBuku}</strong> (Ditutup: ${escapeHtml(arc.tanggalTutup)} oleh ${escapeHtml(arc.petugas)})</span>
                    <span>
                      Omzet: <strong>${formatRupiah(arc.totalOmzet)}</strong> &bull;
                      SHU Bersih: <strong>${formatRupiah(arc.sisaShuBersih)}</strong>
                      ${arc.saldoKasSeharusnya !== undefined ? `&bull; Saldo Kas: <strong>${formatRupiah(arc.saldoKasSeharusnya)}</strong>` : ''}
                    </span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div class="font-extrabold text-slate-900 text-sm">Simulasi &amp; Pencairan SHU Per Anggota</div>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                    <th class="py-2.5 px-3">Anggota</th>
                    <th class="py-2.5 px-3">Jasa Modal</th>
                    <th class="py-2.5 px-3">Jasa Usaha</th>
                    <th class="py-2.5 px-3">Total Estimasi SHU</th>
                    <th class="py-2.5 px-3">Status SHU</th>
                    <th class="py-2.5 px-3 text-right">Pencairan</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${(appState.members || []).map((m) => {
                    const est = calculateMemberEstimatedShu(m);
                    const st = evaluateMemberShuStatus(m);
                    const disb = appState.shuDisbursements && appState.shuDisbursements[m.id];
                    return `
                      <tr>
                        <td class="py-2.5 px-3 font-extrabold text-slate-900">${escapeHtml(m.namaLengkap)} <span class="font-mono text-[10px] text-slate-500">(${escapeHtml(m.nomorAnggota)})</span></td>
                        <td class="py-2.5 px-3">${formatRupiah(est.jasaModal)}</td>
                        <td class="py-2.5 px-3">${formatRupiah(est.jasaUsaha)}</td>
                        <td class="py-2.5 px-3 font-extrabold text-emerald-700">${formatRupiah(est.totalShu)}</td>
                        <td class="py-2.5 px-3">
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${st.isDibekukan ? 'bg-merah-100 text-merah-800' : 'bg-emerald-100 text-emerald-800'}">${escapeHtml(st.statusLabel)}</span>
                        </td>
                        <td class="py-2.5 px-3 text-right">
                          ${disb
                            ? `<span class="text-emerald-700 font-bold">Cair (${escapeHtml(disb.metode)} • ${escapeHtml(disb.tanggal)})</span>`
                            : st.isDibekukan
                              ? `<span class="text-slate-400">Tertahan</span>`
                              : `
                                <div class="inline-flex gap-1">
                                  <button type="button" onclick="disburseMemberShu('${m.id}', 'Tunai')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[10px] cursor-pointer">Cair Tunai</button>
                                  <button type="button" onclick="disburseMemberShu('${m.id}', 'Simpanan Sukarela')" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[10px] cursor-pointer">+ Sukarela</button>
                                </div>
                              `}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    function createLocalSavePoint(label = 'Save Point Manual', options = {}) {
      try {
        const list = JSON.parse(localStorage.getItem(SAVE_POINTS_KEY) || '[]');
        list.unshift({
          id: 'SP-' + Date.now(),
          createdAt: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
          label,
          snapshot: JSON.parse(JSON.stringify(appState))
        });
        localStorage.setItem(SAVE_POINTS_KEY, JSON.stringify(list.slice(0, 10)));
        if (!options.silent) {
          showToast(`Save point "${label}" berhasil disimpan di perangkat.`, 'success');
          renderApp();
        }
      } catch (e) {
        if (!options.silent) {
          showToast('Gagal membuat save point lokal.', 'error');
        }
      }
    }

    function restoreLocalSavePoint(spId) {
      try {
        const list = JSON.parse(localStorage.getItem(SAVE_POINTS_KEY) || '[]');
        const found = list.find((x) => x.id === spId);
        if (!found || !found.snapshot) return;
        const validated = normalizeAndValidateAppState(found.snapshot, appState);
        if (!validated.valid) {
          showToast('Data save point tidak valid atau korup.', 'error');
          return;
        }
        appState = validated.state;
        saveAppState();
        showToast(`Data berhasil dipulihkan ke titik "${found.label}".`, 'success');
        renderApp();
      } catch (e) {
        showToast('Gagal memulihkan save point.', 'error');
      }
    }

    function downloadJsonBackup() {
      appState.meta.lastBackupAt = new Date().toISOString();
      saveAppState();
      const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-koperasi-merah-putih-${formatLocalDateIso()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('File backup JSON berhasil diunduh.', 'success');
    }

    function handleImportJsonBackup(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          const validated = normalizeAndValidateAppState(parsed, appState);
          if (!validated.valid) {
            showToast('Format atau skema file backup JSON tidak valid.', 'error');
            return;
          }
          appState = validated.state;
          saveAppState();
          showToast('Restore data dari file backup JSON berhasil!', 'success');
          renderApp();
        } catch (err) {
          showToast('File JSON rusak atau tidak dapat dibaca.', 'error');
        }
      };
      reader.readAsText(file);
    }

    function resetAllDataToInitial() {
      appState = createInitialData();
      saveAppState();
      showToast('Seluruh data aplikasi telah di-reset ke data awal.', 'warning');
      renderApp();
    }

    function renderPengurusBackupSection() {
      let savePoints = [];
      try {
        savePoints = JSON.parse(localStorage.getItem(SAVE_POINTS_KEY) || '[]');
      } catch (e) {}

      return `
        <div class="space-y-4 text-xs">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Cadangan Data (Backup JSON), Save Point &amp; Sinkronisasi Cloud</h3>
              <p class="text-slate-500">Simpan titik pemulihan lokal, unduh cadangan JSON, atau sinkronkan manual dengan server Supabase.</p>
            </div>
            <div class="flex flex-wrap gap-2.5">
              <button type="button" onclick="createLocalSavePoint('Save Point Pengurus')" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
                Buat Save Point Lokal
              </button>
              <button type="button" onclick="downloadJsonBackup()" class="px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-bold cursor-pointer">
                Unduh Backup (.JSON)
              </button>
              <label class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer">
                Restore dari JSON
                <input type="file" accept=".json,application/json" onchange="handleImportJsonBackup(event)" class="hidden" />
              </label>
              ${supabaseClient ? `
                <button type="button" onclick="pullLatestStateFromCloud(true);" class="px-4 py-2.5 rounded-xl bg-sky-700 text-white font-bold cursor-pointer">
                  Tarik Data Cloud Terbaru
                </button>
                <button type="button" onclick="pushStateToCloudNow(); showToast('Sinkronisasi paksa ke cloud dikirim.', 'info');" class="px-4 py-2.5 rounded-xl bg-blue-700 text-white font-bold cursor-pointer">
                  Push ke Cloud Sekarang
                </button>
              ` : ''}
              <button type="button" onclick="resetAllDataToInitial()" class="px-4 py-2.5 rounded-xl bg-merah-50 border border-merah-300 text-merah-800 font-bold cursor-pointer">
                Reset ke Data Awal
              </button>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Keamanan Akun Staf (Server-Side Supabase)</h3>
              <p class="text-slate-500">Ubah username, kata sandi Pengurus/Manajer, atau PIN Kasir langsung ke database terenkripsi tanpa menyimpannya di kode HTML.</p>
            </div>
            <form onsubmit="handleUpdateStaffSecret(event)" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label class="block font-bold mb-1">Peran Target *</label>
                <select id="staff-sec-role" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold">
                  <option value="pengurus">Pengurus Utama</option>
                  <option value="manajer">Manajer Gerai</option>
                  <option value="kasir">Kasir POS (PIN)</option>
                </select>
              </div>
              <div>
                <label class="block font-bold mb-1">Username Target *</label>
                <input type="text" id="staff-sec-username" required placeholder="Username (mis. KopdesPadalara / KasirPOS)" class="w-full px-3 py-2 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label class="block font-bold mb-1">Sandi Pengurus Saat Ini *</label>
                ${renderPasswordInput({ id: 'staff-sec-current', required: true, placeholder: 'Konfirmasi sandi Anda', extraClasses: 'py-2' })}
              </div>
              <div>
                <label class="block font-bold mb-1">Sandi / PIN Baru *</label>
                ${renderPasswordInput({ id: 'staff-sec-new', required: true, minlength: 4, placeholder: 'Sandi atau PIN baru', extraClasses: 'py-2' })}
              </div>
              <div class="sm:col-span-2 lg:col-span-4 flex justify-end">
                <button type="submit" class="px-5 py-2.5 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold cursor-pointer">
                  Simpan Kredensial Baru ke Server
                </button>
              </div>
            </form>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div class="font-extrabold text-slate-900 text-sm">Daftar Save Point Tersimpan (${savePoints.length}/10)</div>
            ${savePoints.length === 0 ? `
              <div class="p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">Belum ada save point lokal yang dibuat.</div>
            ` : `
              <div class="space-y-2">
                ${savePoints.map((sp) => `
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-bold text-slate-900">${escapeHtml(sp.label)}</div>
                      <div class="font-mono text-[10px] text-slate-500">${escapeHtml(sp.createdAt)}</div>
                    </div>
                    <button type="button" onclick="restoreLocalSavePoint('${sp.id}')" class="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-[10px] cursor-pointer">
                      Pulihkan Titik Ini
                    </button>
                  </div>
                `).join('')}
              </div>
            `}
          </div>
        </div>
      `;
    }

    function renderPengurusPortal() {
  const pendingCount = (appState.pendingRegistrations || []).length;
  const alertCount = collectFraudAlerts().length;
  const overdueCount = getOverdueLoansForWA().length;
  const shuReadyCount = getShuReadyMembers().length;
  return `<div class="space-y-4 text-xs sm:text-sm"><div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"><div><div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-merah-700 text-white text-[11px] font-bold mb-2">PORTAL PENGURUS UTAMA KOPERASI</div><h1 class="text-xl sm:text-2xl font-extrabold text-slate-900">Tata Kelola, Keuangan &amp; SHU</h1><p class="text-slate-500 mt-1">Tahun Buku Aktif: <strong>${appState.meta.tahunBukuAktif}</strong> &bull; Tutup Buku: <strong>${escapeHtml(appState.meta.tanggalTutupBuku)}</strong></p></div><div class="flex flex-wrap gap-2 text-xs"><div class="px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200"><div class="text-[10px] text-slate-500">Total Anggota</div><div class="font-extrabold text-sm text-slate-900">${(appState.members || []).length} Orang</div></div><div class="px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200"><div class="text-[10px] text-amber-800">Menunggu Verifikasi</div><div class="font-extrabold text-sm text-amber-950">${pendingCount} Calon</div></div>${overdueCount > 0 ? `<div class="px-4 py-2.5 rounded-2xl bg-merah-50 border border-merah-200"><div class="text-[10px] text-merah-800">Cicilan Terlambat</div><div class="font-extrabold text-sm text-merah-900">${overdueCount} Anggota</div></div>` : ''}${shuReadyCount > 0 ? `<div class="px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200"><div class="text-[10px] text-emerald-800">SHU Siap Cair</div><div class="font-extrabold text-sm text-emerald-900">${shuReadyCount} Anggota</div></div>` : ''}</div></div>${renderPengurusTreasuryControlCard()}${(overdueCount > 0 || shuReadyCount > 0) ? renderPengurusWANotificationSection() : ''}<div class="flex flex-wrap gap-3">${[{ id: 'anggota', label: 'Data Anggota', icon: 'users', color: 'bg-slate-900' }, { id: 'persetujuan', label: `Persetujuan Baru (${pendingCount})`, icon: 'user-check', color: 'bg-emerald-700' }, { id: 'akun', label: 'Akun &amp; Password', icon: 'lock', color: 'bg-slate-800' }, { id: 'pinjaman', label: 'Simpanan &amp; Pinjaman', icon: 'credit-card', color: 'bg-merah-700' }, { id: 'shu-rat', label: 'RAT &amp; Pencairan SHU', icon: 'award', color: 'bg-emerald-700' }, { id: 'kasir', label: 'Kasir POS', icon: 'shopping-cart', color: 'bg-slate-800' }, { id: 'stok-retur', label: 'Stok &amp; Retur', icon: 'package', color: 'bg-blue-700' }, { id: 'riwayat-shift', label: 'Riwayat Shift', icon: 'clock', color: 'bg-amber-700' }, { id: 'anti-fraud', label: `Anti-Fraud (${alertCount})`, icon: 'shield-alert', color: 'bg-merah-600' }, { id: 'backup', label: 'Backup &amp; Cloud', icon: 'download', color: 'bg-slate-700' }].map((t) => `<button type="button" onclick="pengurusActiveTab = '${t.id}'; renderApp();" class="flex-1 min-w-[140px] px-4 py-3.5 rounded-2xl font-extrabold cursor-pointer shadow-sm flex items-center justify-center gap-2 ${pengurusActiveTab === t.id ? `${t.color} text-white` : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}"><i data-lucide="${t.icon}" class="w-5 h-5"></i><span>${t.label}</span></button>`).join('')}</div>${pengurusActiveTab === 'anggota' ? renderPengurusMembersSection() : ''}${pengurusActiveTab === 'persetujuan' ? renderPengurusPersetujuanAnggotaSection() : ''}${pengurusActiveTab === 'akun' ? renderPengurusAkunPasswordSection() : ''}${pengurusActiveTab === 'pinjaman' ? renderPengurusLoansSection() : ''}${pengurusActiveTab === 'shu-rat' ? renderPengurusShuRatSection() : ''}${pengurusActiveTab === 'kasir' ? renderKasirPosSection() : ''}${pengurusActiveTab === 'stok-retur' ? renderPengurusStokReturSection() : ''}${pengurusActiveTab === 'riwayat-shift' ? renderPengurusShiftHistorySection() : ''}${pengurusActiveTab === 'anti-fraud' ? renderPengurusAntiFraudSection() : ''}${pengurusActiveTab === 'backup' ? renderPengurusBackupSection() : ''}</div>`;
}

          ${renderPengurusTreasuryControlCard()}

          <div class="flex flex-wrap gap-2 text-xs">
            ${[
              { id: 'anggota', label: 'Data Anggota' },
              { id: 'persetujuan', label: `Persetujuan Baru (${pendingCount})` },
              { id: 'akun', label: 'Akun & Password' },
              { id: 'pinjaman', label: 'Simpanan & Pinjaman' },
              { id: 'shu-rat', label: 'RAT & Pencairan SHU' },
              { id: 'kasir', label: 'Kasir POS' },
              { id: 'stok-retur', label: 'Stok & Retur' },
              { id: 'riwayat-shift', label: 'Riwayat Shift' },
              { id: 'anti-fraud', label: `Anti-Fraud (${alertCount})` },
              { id: 'backup', label: 'Backup & Cloud' }
            ].map((t) => `
              <button type="button" onclick="pengurusActiveTab = '${t.id}'; renderApp();"
                class="px-3.5 py-2 rounded-xl font-extrabold cursor-pointer ${pengurusActiveTab === t.id ? 'bg-merah-700 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}">
                ${t.label}
              </button>
            `).join('')}
          </div>

          ${pengurusActiveTab === 'anggota' ? renderPengurusMembersSection() : ''}
          ${pengurusActiveTab === 'persetujuan' ? renderPengurusPersetujuanAnggotaSection() : ''}
          ${pengurusActiveTab === 'akun' ? renderPengurusAkunPasswordSection() : ''}
          ${pengurusActiveTab === 'pinjaman' ? renderPengurusLoansSection() : ''}
          ${pengurusActiveTab === 'shu-rat' ? renderPengurusShuRatSection() : ''}
          ${pengurusActiveTab === 'kasir' ? renderKasirPosSection() : ''}
          ${pengurusActiveTab === 'stok-retur' ? renderPengurusStokReturSection() : ''}
          ${pengurusActiveTab === 'riwayat-shift' ? renderPengurusShiftHistorySection() : ''}
          ${pengurusActiveTab === 'anti-fraud' ? renderPengurusAntiFraudSection() : ''}
          ${pengurusActiveTab === 'backup' ? renderPengurusBackupSection() : ''}
        </div>
      `;
    }

