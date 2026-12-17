    let anggotaShuExpenseCatFilter = 'Semua';

    function openMemberSelfChangePasswordModal() {
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Ubah Kata Sandi Akun Anggota</h3>
            <p class="text-xs text-slate-300">Kata sandi Anda dienkripsi dengan PBKDF2-SHA256 sebelum disimpan.</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <form onsubmit="submitMemberSelfChangePassword(event)" class="p-6 space-y-3 text-xs">
          <div>
            <label class="block font-bold mb-1">Kata Sandi Saat Ini *</label>
            ${renderPasswordInput({ id: 'self-pwd-old', required: true, placeholder: 'Masukkan kata sandi saat ini' })}
          </div>
          <div>
            <label class="block font-bold mb-1">Kata Sandi Baru (Minimal 8 Karakter) *</label>
            ${renderPasswordInput({ id: 'self-pwd-new', minlength: 8, required: true, placeholder: 'Minimal 8 karakter' })}
          </div>
          <div>
            <label class="block font-bold mb-1">Konfirmasi Kata Sandi Baru *</label>
            ${renderPasswordInput({ id: 'self-pwd-confirm', minlength: 8, required: true, placeholder: 'Ulangi kata sandi baru' })}
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button type="button" onclick="closeModal(true)" class="px-4 py-2 rounded-xl border border-slate-300 cursor-pointer">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-merah-700 text-white font-bold cursor-pointer">Simpan Kata Sandi Baru</button>
          </div>
        </form>
      `, { closable: true, maxWidth: 'max-w-md' });
    }

    async function submitMemberSelfChangePassword(e) {
      e.preventDefault();
      const member = (appState.members || []).find((m) => m.id === authSession?.memberId);
      if (!member) return;
      const oldPwd = document.getElementById('self-pwd-old').value;
      const newPwd = document.getElementById('self-pwd-new').value;
      const confirmPwd = document.getElementById('self-pwd-confirm').value;

      if (newPwd.length < 8) {
        showToast('Kata sandi baru minimal 8 karakter.', 'error');
        return;
      }
      if (newPwd !== confirmPwd) {
        showToast('Konfirmasi kata sandi baru tidak cocok.', 'error');
        return;
      }

      const check = await verifyMemberPassword(oldPwd, member.passwordHash || member.password || '');
      if (!check.valid) {
        showToast('Kata sandi saat ini salah.', 'error');
        return;
      }

      member.passwordHash = await hashMemberPassword(newPwd);
      delete member.password;
      saveAppState();
      closeModal(true);
      showToast('Kata sandi akun Anda berhasil diperbarui.', 'success');
    }

    function renderAnggotaPortal() {
      const member = (appState.members || []).find((m) => m.id === authSession?.memberId);
      if (!member) {
        return `
          <div class="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 p-6 text-center space-y-3 text-xs">
            <div class="font-extrabold text-base text-slate-900">Data Anggota Tidak Ditemukan</div>
            <p class="text-slate-500">Sesi akun Anda tidak lagi tersedia di database lokal.</p>
            <button type="button" onclick="logoutUser()" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">Keluar</button>
          </div>
        `;
      }

      const totalSimpanan = Number(member.saldoPokok || 0) + Number(member.saldoWajib || 0) + Number(member.saldoSukarela || 0);
      const estShu = calculateMemberEstimatedShu(member);
      const shuStatus = evaluateMemberShuStatus(member);
      const rt = calculateRealtimeOmzetAndShuMetrics();
      const cat = getOperationalBreakdownByCategory();
      const ratPct = appState.ratSettings?.persentaseShu || {};
      const poolBersih = Math.max(0, rt.sisaShuBersihTersedia);
      const alokasiPos = [
        { label: 'Jasa Modal Anggota', pct: Number(ratPct.jasaModal || 0), nom: Math.round(poolBersih * (Number(ratPct.jasaModal || 0) / 100)), color: 'bg-emerald-600' },
        { label: 'Jasa Usaha / Belanja Anggota', pct: Number(ratPct.jasaUsaha || 0), nom: Math.round(poolBersih * (Number(ratPct.jasaUsaha || 0) / 100)), color: 'bg-blue-600' },
        { label: 'Dana Cadangan Koperasi', pct: Number(ratPct.danaCadangan || 0), nom: Math.round(poolBersih * (Number(ratPct.danaCadangan || 0) / 100)), color: 'bg-slate-700' },
        { label: 'Dana Pengurus & Pengawas', pct: Number(ratPct.pengurus || 0), nom: Math.round(poolBersih * (Number(ratPct.pengurus || 0) / 100)), color: 'bg-amber-600' },
        { label: 'Dana Sosial & Pendidikan', pct: Number(ratPct.sosialPendidikan || 0), nom: Math.round(poolBersih * (Number(ratPct.sosialPendidikan || 0) / 100)), color: 'bg-merah-600' }
      ];
      const allExpenses = appState.operationalExpenses || [];
      const filteredExpenses = allExpenses.filter((exp) => {
        if (anggotaShuExpenseCatFilter === 'Semua') return true;
        return String(exp.kategori || '') === anggotaShuExpenseCatFilter;
      });
      const disbRecord = appState.shuDisbursements && appState.shuDisbursements[member.id];

      return `
        <div class="space-y-5 text-xs">
          <div class="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-bold mb-2">
                ${escapeHtml(member.nomorAnggota)} &bull; ${escapeHtml(member.statusKeanggotaan)}
              </div>
              <h1 class="text-xl font-extrabold text-slate-900">${escapeHtml(member.namaLengkap)}</h1>
              <p class="text-slate-500 mt-0.5">NIK: <span class="font-mono">${escapeHtml(member.nik)}</span> &bull; Bergabung: ${escapeHtml(member.tanggalBergabung)}</p>
            </div>
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div class="p-4 rounded-2xl bg-slate-900 text-white">
                <div class="text-[10px] text-slate-300">Estimasi SHU Tahun Buku ${appState.meta.tahunBukuAktif}</div>
                <div class="text-lg font-extrabold text-emerald-300">${formatRupiah(estShu.totalShu)}</div>
                <div class="text-[10px] mt-0.5 ${shuStatus.isDibekukan ? 'text-amber-300 font-bold' : 'text-slate-300'}">${escapeHtml(shuStatus.statusLabel)}</div>
                ${disbRecord ? `<div class="text-[10px] text-emerald-300 font-bold mt-0.5">Sudah Dicairkan (${escapeHtml(disbRecord.metode)} • ${escapeHtml(disbRecord.tanggal)})</div>` : ''}
              </div>
              <button type="button" onclick="openMemberSelfChangePasswordModal()" class="px-4 py-2.5 rounded-2xl border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold text-slate-800 cursor-pointer inline-flex items-center justify-center gap-1.5">
                <i data-lucide="key-round" class="w-3.5 h-3.5 text-merah-700"></i> Ubah Sandi Akun
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div class="text-slate-500 font-semibold">Total Seluruh Simpanan</div>
              <div class="text-base font-extrabold text-slate-900 mt-1">${formatRupiah(totalSimpanan)}</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div class="text-slate-500 font-semibold">Simpanan Pokok / Wajib</div>
              <div class="text-sm font-extrabold text-slate-900 mt-1">${formatRupiah(member.saldoPokok)} / ${formatRupiah(member.saldoWajib)}</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div class="text-slate-500 font-semibold">Simpanan Sukarela</div>
              <div class="text-base font-extrabold text-emerald-700 mt-1">${formatRupiah(member.saldoSukarela)}</div>
            </div>
            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div class="text-slate-500 font-semibold">Belanja Periode SHU Ini</div>
              <div class="text-base font-extrabold text-merah-700 mt-1">${formatRupiah(member.belanjaPeriodeShuIni)}</div>
            </div>
          </div>

          <!-- Transparansi Pembukuan, Penggunaan & Pembagian SHU Koperasi -->
          <div class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-extrabold mb-1">
                  TRANSPARANSI KEUANGAN &amp; PEMBUKUAN SHU
                </div>
                <h2 class="text-base font-extrabold text-slate-900">Rincian Sumber, Pemakaian &amp; Alokasi SHU Koperasi</h2>
                <p class="text-slate-500">Laporan terbuka arus pembentukan SHU kotor, pengeluaran operasional yang dibiayai SHU, serta perhitungan porsi SHU Anda.</p>
              </div>
              <span class="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 font-bold text-[11px] self-start md:self-center">
                Rasio Pemakaian Operasional: ${rt.rasioOperasionalPersen.toFixed(1)}% dari SHU Kotor
              </span>
            </div>

            <!-- 1. Alur Perhitungan SHU Kotor ke Sisa SHU Bersih -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div class="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                <div class="text-[11px] font-extrabold text-emerald-900">1. Total SHU Kotor Terkumpul</div>
                <div class="text-lg font-extrabold text-emerald-950">${formatRupiah(rt.shuKotorAkumulasi)}</div>
                <div class="pt-1.5 border-t border-emerald-200/80 space-y-1 text-[11px] text-emerald-900">
                  <div class="flex justify-between"><span>Margin Laba Kasir POS:</span><strong>${formatRupiah(rt.marginKasirAkumulasi)}</strong></div>
                  <div class="flex justify-between"><span>Jasa / Bunga Pinjaman:</span><strong>${formatRupiah(rt.pendapatanBungaPinjaman)}</strong></div>
                  <div class="flex justify-between"><span>Saldo Basis SHU Awal:</span><strong>${formatRupiah(rt.basisShuAwal)}</strong></div>
                </div>
              </div>

              <div class="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                <div class="text-[11px] font-extrabold text-amber-900">2. Total Penggunaan / Biaya dari SHU</div>
                <div class="text-lg font-extrabold text-amber-950">- ${formatRupiah(rt.totalOperasional)}</div>
                <div class="pt-1.5 border-t border-amber-200/80 space-y-1 text-[11px] text-amber-900">
                  <div class="flex justify-between"><span>Operasional Harian:</span><strong>${formatRupiah(cat.harianTotal)}</strong></div>
                  <div class="flex justify-between"><span>Operasional Bulanan:</span><strong>${formatRupiah(cat.bulananTotal)}</strong></div>
                  <div class="flex justify-between"><span>Keperluan Modal:</span><strong>${formatRupiah(cat.modalTotal)}</strong></div>
                  <div class="flex justify-between"><span>Pengembangan Koperasi:</span><strong>${formatRupiah(cat.pengembanganTotal)}</strong></div>
                </div>
              </div>

              <div class="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-1.5">
                <div class="text-[11px] font-extrabold text-blue-900">3. Sisa SHU Bersih Siap Dibagikan</div>
                <div class="text-lg font-extrabold ${rt.sisaShuBersihTersedia < 0 ? 'text-merah-700' : 'text-blue-950'}">${formatRupiah(poolBersih)}</div>
                <div class="pt-1.5 border-t border-blue-200/80 space-y-1 text-[11px] text-blue-900">
                  <div class="flex justify-between"><span>Porsi Jasa Modal Anda:</span><strong>${formatRupiah(estShu.jasaModal)}</strong></div>
                  <div class="flex justify-between"><span>Porsi Jasa Usaha Anda:</span><strong>${formatRupiah(estShu.jasaUsaha)}</strong></div>
                  <div class="flex justify-between font-extrabold pt-0.5 text-slate-900"><span>Total Hak SHU Anda:</span><span>${formatRupiah(estShu.totalShu)}</span></div>
                </div>
              </div>
            </div>

            <!-- 2. Rincian Rumus Hak SHU Anggota & Alokasi Pos RAT -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div class="lg:col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div class="font-extrabold text-slate-900 text-xs">Alokasi SHU Bersih Sesuai Ketetapan RAT (${formatRupiah(poolBersih)})</div>
                <div class="space-y-2">
                  ${alokasiPos.map((pos) => `
                    <div class="space-y-1">
                      <div class="flex justify-between text-[11px]">
                        <span class="font-semibold text-slate-700">${escapeHtml(pos.label)} (${pos.pct}%)</span>
                        <strong class="text-slate-900">${formatRupiah(pos.nom)}</strong>
                      </div>
                      <div class="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div class="h-full ${pos.color}" style="width: ${Math.min(100, pos.pct)}%"></div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>

              <div class="lg:col-span-6 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div class="font-extrabold text-slate-900 text-xs">Transparansi Perhitungan Bagian SHU Anda</div>
                <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-1 text-[11px]">
                  <div class="font-bold text-slate-800">A. Jasa Modal (${estShu.pModalPct}% dari SHU Bersih = ${formatRupiah(estShu.danaJasaModal)})</div>
                  <div class="text-slate-600">Simpanan Anda: <strong>${formatRupiah(estShu.memberSimpanan)}</strong> dari total simpanan seluruh anggota aktif <strong>${formatRupiah(estShu.totalSimpananAll)}</strong> (${estShu.porsiModalPersen.toFixed(2)}%)</div>
                  <div class="text-emerald-700 font-extrabold">Perolehan Jasa Modal Anda: ${formatRupiah(estShu.jasaModal)}</div>
                </div>
                <div class="p-3 rounded-xl bg-white border border-slate-200 space-y-1 text-[11px]">
                  <div class="font-bold text-slate-800">B. Jasa Usaha / Belanja (${estShu.pUsahaPct}% dari SHU Bersih = ${formatRupiah(estShu.danaJasaUsaha)})</div>
                  <div class="text-slate-600">Belanja Anda: <strong>${formatRupiah(estShu.memberBelanja)}</strong> dari total belanja anggota aktif <strong>${formatRupiah(estShu.totalBelanjaAll)}</strong> (${estShu.porsiUsahaPersen.toFixed(2)}%)</div>
                  <div class="text-emerald-700 font-extrabold">Perolehan Jasa Usaha Anda: ${formatRupiah(estShu.jasaUsaha)}</div>
                </div>
              </div>
            </div>

            <!-- 3. Buku Rincian Penggunaan / Pengeluaran Dana SHU -->
            <div class="space-y-3 pt-1">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div class="font-extrabold text-slate-900 text-sm">Buku Rincian Penggunaan / Pemakaian Dana SHU (${filteredExpenses.length} Item)</div>
                  <div class="text-[11px] text-slate-500">Setiap pengeluaran operasional pengurus yang memotong pos SHU tercatat secara kronologis dan terbuka untuk seluruh anggota.</div>
                </div>
                <div class="flex flex-wrap gap-1">
                  ${['Semua', 'Operasional Harian', 'Operasional Bulanan', 'Keperluan Modal', 'Pengembangan Koperasi'].map((k) => `
                    <button type="button" onclick="anggotaShuExpenseCatFilter = '${k}'; renderApp();"
                      class="px-2.5 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer ${anggotaShuExpenseCatFilter === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                      ${k}
                    </button>
                  `).join('')}
                </div>
              </div>

              <div class="overflow-x-auto rounded-2xl border border-slate-200">
                <table class="w-full text-left border-collapse">
                  <thead>
                    <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                      <th class="py-2.5 px-3">Tanggal &amp; ID</th>
                      <th class="py-2.5 px-3">Kategori Pemakaian</th>
                      <th class="py-2.5 px-3">Uraian Penggunaan Dana</th>
                      <th class="py-2.5 px-3">Dicatat Oleh</th>
                      <th class="py-2.5 px-3 text-right">Nominal Terpakai</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${filteredExpenses.length === 0 ? `
                      <tr><td colspan="5" class="py-6 text-center text-slate-400">Tidak ada catatan penggunaan SHU pada kategori ini.</td></tr>
                    ` : filteredExpenses.map((exp) => `
                      <tr class="hover:bg-slate-50/70">
                        <td class="py-2.5 px-3">
                          <div class="font-mono font-bold text-slate-800">${escapeHtml(exp.waktu || exp.tanggal)}</div>
                          <div class="font-mono text-[10px] text-slate-400">${escapeHtml(exp.id)}</div>
                        </td>
                        <td class="py-2.5 px-3">
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            exp.kategori === 'Keperluan Modal' ? 'bg-blue-100 text-blue-800' :
                            exp.kategori === 'Pengembangan Koperasi' ? 'bg-emerald-100 text-emerald-800' :
                            exp.kategori === 'Operasional Bulanan' ? 'bg-amber-100 text-amber-900' :
                            'bg-slate-200 text-slate-800'
                          }">${escapeHtml(exp.kategori)}</span>
                        </td>
                        <td class="py-2.5 px-3 font-semibold text-slate-900">${escapeHtml(exp.keterangan)}</td>
                        <td class="py-2.5 px-3 text-slate-500">${escapeHtml(exp.petugas || 'Pengurus')}</td>
                        <td class="py-2.5 px-3 text-right font-extrabold text-merah-700">- ${formatRupiah(exp.nominal)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                  <tfoot>
                    <tr class="bg-slate-50 border-t border-slate-200 font-extrabold text-slate-900">
                      <td colspan="4" class="py-2.5 px-3 text-right">Total Penggunaan SHU (${escapeHtml(anggotaShuExpenseCatFilter)}):</td>
                      <td class="py-2.5 px-3 text-right text-merah-700">
                        - ${formatRupiah(filteredExpenses.reduce((sum, x) => sum + Number(x.nominal || 0), 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div class="font-extrabold text-sm text-slate-900">Riwayat Mutasi Simpanan (${(member.mutasiSimpanan || []).length})</div>
              <div class="space-y-2 max-h-72 overflow-y-auto">
                ${(member.mutasiSimpanan || []).map((mut) => `
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-bold text-slate-900">${escapeHtml(mut.catatan)}</div>
                      <div class="text-[10px] text-slate-500">${escapeHtml(mut.tanggal)} &bull; Simpanan ${escapeHtml(mut.jenis)} (${escapeHtml(mut.metode)})</div>
                    </div>
                    <div class="font-extrabold ${mut.tipe === 'tarik' ? 'text-merah-700' : 'text-emerald-700'}">
                      ${mut.tipe === 'tarik' ? '-' : '+'}${formatRupiah(mut.nominal)}
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div class="font-extrabold text-sm text-slate-900">Pinjaman &amp; Jadwal Angsuran (${(member.loans || []).length})</div>
              ${(member.loans || []).length === 0 ? `
                <div class="p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">Anda tidak memiliki pinjaman aktif.</div>
              ` : (member.loans || []).map((loan) => `
                <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div class="font-extrabold text-slate-900">${escapeHtml(loan.id)} &bull; Pokok: ${formatRupiah(loan.pokokPinjaman)} (${loan.tenor} bln)</div>
                  <div class="space-y-1.5">
                    ${(loan.installments || []).map((inst) => {
                      const cls = classifyInstallmentStatus(inst);
                      return `
                        <div class="flex items-center justify-between text-[11px] bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                          <span>Cicilan #${inst.nomor} (JT: ${escapeHtml(inst.jatuhTempo)})</span>
                          <span class="font-bold">${formatRupiah(inst.nominal)}</span>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${cls.code === 'LUNAS' ? 'bg-emerald-100 text-emerald-800' : cls.code === 'MANDET' ? 'bg-merah-100 text-merah-800' : 'bg-slate-100 text-slate-700'}">${escapeHtml(cls.label)}</span>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    function renderApp() {
      const root = document.getElementById('app-root');
      const headerControls = document.getElementById('header-user-controls');
      updateStatusIndicators();

      if (headerControls) {
        if (authSession) {
          headerControls.innerHTML = `
            <span class="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 font-bold">
              ${escapeHtml(authSession.nama)} (${escapeHtml(String(authSession.role || '').toUpperCase())})
            </span>
            <button type="button" onclick="logoutUser()" class="px-3.5 py-1.5 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-bold cursor-pointer">
              Keluar
            </button>
          `;
        } else {
          headerControls.innerHTML = '';
        }
      }

      if (!root) return;
      if (!authSession) {
        document.body.classList.add('login-mode');
        root.innerHTML = renderLoginView();
      } else if (authSession.role === 'pengurus') {
        document.body.classList.remove('login-mode');
        root.innerHTML = renderPengurusPortal();
      } else if (authSession.role === 'manajer') {
        document.body.classList.remove('login-mode');
        root.innerHTML = renderManajerPortal();
      } else if (authSession.role === 'kasir') {
        document.body.classList.remove('login-mode');
        root.innerHTML = renderKasirPosSection();
      } else {
        document.body.classList.remove('login-mode');
        root.innerHTML = renderAnggotaPortal();
      }

      if (window.lucide) lucide.createIcons();
      if (authSession && (
        authSession.role === 'kasir' ||
        (authSession.role === 'manajer' && manajerActiveTab === 'kasir') ||
        (authSession.role === 'pengurus' && pengurusActiveTab === 'kasir')
      )) {
        focusBarcodeScannerInput();
      }
    }

    document.addEventListener('DOMContentLoaded', async () => {
      startSessionIdleWatcher();
      await migrateLegacyPlaintextPasswordsInState();
      renderApp();
      await pullLatestStateFromCloud();
      await migrateLegacyPlaintextPasswordsInState();
      subscribeRealtimeStateChanges();
    });
