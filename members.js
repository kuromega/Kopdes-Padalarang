    async function openIssueMemberOtpModal(memberId) {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;

      const { otp, expiresAt } = generateOtpResetToken();
      const otpHash = await hashMemberPassword(otp);
      const expTimeStr = new Date(expiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

      m.resetToken = {
        otpHash,
        expiresAt,
        issuedAt: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
        issuedBy: getCurrentActorName('Pengurus'),
        attempts: 0
      };
      if (!Array.isArray(m.passwordResetHistory)) m.passwordResetHistory = [];
      m.passwordResetHistory.unshift({
        waktu: m.resetToken.issuedAt,
        petugas: `${getCurrentActorName('Pengurus')} (Terbitkan OTP)`
      });
      saveAppState();

      const shareMsg = [
        `*KODE OTP RESET SANDI PORTAL ANGGOTA — KOPERASI MERAH PUTIH PADALARANG*`,
        `Nama Anggota : ${m.namaLengkap}`,
        `Nomor Anggota: ${m.nomorAnggota}`,
        `Kode OTP     : *${otp}*`,
        `Berlaku s/d  : ${expTimeStr} WIB (15 menit, sekali pakai)`,
        `Buka halaman Login Anggota -> pilih "Punya Kode OTP / Lupa Sandi?" -> masukkan kode OTP di atas untuk mengatur kata sandi baru Anda sendiri.`
      ].join('\n');
      const waUrl = `https://wa.me/${normalizeWaPhone(m.noHp)}?text=${encodeURIComponent(shareMsg)}`;

      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Token OTP Reset Kata Sandi Anggota</h3>
            <p class="text-xs text-slate-300">${escapeHtml(m.namaLengkap)} (${escapeHtml(m.nomorAnggota)}) &bull; ${escapeHtml(m.email)}</p>
          </div>
          <button onclick="closeModal(true); renderApp();" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-4 text-xs">
          <div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-center space-y-1.5">
            <div class="text-[11px] font-bold text-amber-900">KODE OTP SEKALI PAKAI (BERLAKU 15 MENIT)</div>
            <div class="font-mono text-2xl font-extrabold tracking-[0.25em] text-slate-900 select-all">${otp}</div>
            <div class="text-[11px] text-amber-800">Kedaluwarsa pukul <strong>${expTimeStr} WIB</strong>. Hanya hash token yang disimpan di database.</div>
          </div>

          <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1 text-[11px] text-slate-600">
            <div class="font-bold text-slate-800">Alur Keamanan Zero-Knowledge:</div>
            <p>1. Kata sandi lama anggota terenkripsi satu arah (PBKDF2-SHA256) dan tidak pernah ditampilkan ke siapa pun.</p>
            <p>2. Serahkan kode OTP 6 digit ini ke anggota agar anggota membuat sandi barunya sendiri di halaman login.</p>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onclick="copyPlainText('${escapeJsSingleQuote(otp)}', 'Kode OTP')"
              class="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer inline-flex items-center gap-1.5">
              <i data-lucide="copy" class="w-3.5 h-3.5"></i> Salin OTP
            </button>
            <a href="${waUrl}" target="_blank" rel="noopener"
              class="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
              Kirim OTP via WhatsApp
            </a>
            <button type="button" onclick="closeModal(true); renderApp();"
              class="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
              Selesai
            </button>
          </div>
        </div>
      `, { closable: true, maxWidth: 'max-w-lg' });
    }

    function revokeMemberResetToken(memberId) {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m || !m.resetToken) return;
      delete m.resetToken;
      saveAppState();
      showToast(`Token OTP untuk ${m.namaLengkap} dibatalkan.`, 'info');
      renderApp();
    }

    function buildMemberAccountInfoText(m) {
      return [
        `*INFORMASI AKUN PORTAL ANGGOTA KOPERASI MERAH PUTIH PADALARANG*`,
        `Nama Anggota : ${m.namaLengkap}`,
        `Nomor Anggota: ${m.nomorAnggota}`,
        `NIK          : ${m.nik}`,
        `Email Login  : ${m.email}`,
        `Kata Sandi   : [Terenkripsi & Rahasia — gunakan fitur "Punya Kode OTP / Lupa Sandi?" bila lupa]`
      ].join('\n');
    }

    function refreshPartialSection(containerId, htmlContent) {
      const el = document.getElementById(containerId);
      if (!el) {
        renderApp();
        return;
      }
      const prevScrollTop = el.scrollTop;
      el.innerHTML = htmlContent;
      el.scrollTop = prevScrollTop;
      if (window.lucide) lucide.createIcons();
    }

    function renderPengurusAccountsTableRowsHtml() {
      const q = accountSearchQuery.trim().toLowerCase();
      const filtered = appState.members.filter((m) => {
        const matchStatus = accountStatusFilter === 'Semua' || m.statusKeanggotaan === accountStatusFilter;
        const matchQuery = !q
          || m.namaLengkap.toLowerCase().includes(q)
          || m.nomorAnggota.toLowerCase().includes(q)
          || String(m.nik || '').includes(q)
          || String(m.email || '').toLowerCase().includes(q);
        return matchStatus && matchQuery;
      });

      if (filtered.length === 0) {
        return `<tr><td colspan="5" class="py-8 text-center text-slate-400">Tidak ada akun anggota yang sesuai dengan pencarian.</td></tr>`;
      }

      return filtered.map((m) => {
        const isHashed = String(m.passwordHash || '').startsWith('pbkdf2_sha256$');
        const activeOtp = getActiveResetTokenInfo(m);
        const lastReset = (m.passwordResetHistory || [])[0];
        const waText = encodeURIComponent(buildMemberAccountInfoText(m));
        return `
          <tr class="hover:bg-slate-50/70">
            <td class="py-3 px-3">
              <div class="flex items-center gap-2">
                <span class="font-extrabold text-slate-900">${escapeHtml(m.namaLengkap)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${m.statusKeanggotaan === 'Aktif' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">
                  ${escapeHtml(m.statusKeanggotaan)}
                </span>
              </div>
              <div class="font-mono text-[10px] text-slate-500 mt-0.5">${escapeHtml(m.nomorAnggota)} &bull; NIK: ${escapeHtml(m.nik)}</div>
            </td>
            <td class="py-3 px-3">
              <div class="inline-flex items-center gap-1.5">
                <span class="font-mono font-semibold text-slate-800">${escapeHtml(m.email)}</span>
                <button type="button" onclick="copyPlainText('${escapeJsSingleQuote(m.email)}', 'Email anggota')" title="Salin Email"
                  class="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">
                  <i data-lucide="copy" class="w-3 h-3"></i>
                </button>
              </div>
            </td>
            <td class="py-3 px-3">
              <div class="space-y-1">
                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${isHashed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}">
                  <i data-lucide="lock" class="w-3 h-3"></i>
                  ${isHashed ? 'Terenkripsi PBKDF2 (Terlindungi)' : 'Perlu Migrasi Hash'}
                </span>
                ${activeOtp ? `
                  <div class="flex items-center gap-1.5 text-[10px] text-amber-900 font-bold">
                    <span>OTP Aktif s/d ${new Date(activeOtp.expiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                    <button type="button" onclick="revokeMemberResetToken('${m.id}')" class="text-merah-700 underline cursor-pointer">Cabut</button>
                  </div>
                ` : ''}
              </div>
            </td>
            <td class="py-3 px-3">
              ${lastReset
                ? `<div class="font-semibold text-slate-700">${escapeHtml(lastReset.waktu)}</div><div class="text-[10px] text-slate-500">Oleh ${escapeHtml(lastReset.petugas)} (${m.passwordResetHistory.length}x)</div>`
                : `<span class="text-[11px] text-slate-400">Belum pernah di-reset</span>`}
            </td>
            <td class="py-3 px-3 text-right">
              <div class="inline-flex flex-wrap justify-end gap-1.5">
                <button type="button" onclick="openIssueMemberOtpModal('${m.id}')"
                  class="px-3 py-1.5 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-bold text-[10px] cursor-pointer inline-flex items-center gap-1">
                  <i data-lucide="key-round" class="w-3 h-3"></i> Terbitkan OTP Reset
                </button>
                <a href="https://wa.me/${normalizeWaPhone(m.noHp)}?text=${waText}" target="_blank" rel="noopener"
                  class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-[10px] cursor-pointer inline-flex items-center gap-1">
                  Info ID WA
                </a>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    function updateAccountsPartialDom() {
      refreshPartialSection('pengurus-accounts-tbody', renderPengurusAccountsTableRowsHtml());
      const filterWrap = document.getElementById('pengurus-accounts-filter-btns');
      if (filterWrap) {
        filterWrap.innerHTML = ['Semua', 'Aktif', 'Keluar / Non-Aktif'].map((st) => `
          <button type="button" onclick="accountStatusFilter = '${st}'; updateAccountsPartialDom();"
            class="px-3.5 py-2 rounded-xl font-bold cursor-pointer ${accountStatusFilter === st ? 'bg-merah-700 text-white' : 'bg-slate-100 text-slate-700'}">
            ${st}
          </button>
        `).join('');
      }
    }

    function renderPengurusAkunPasswordSection() {
      const totalResetCount = appState.members.reduce((sum, m) => sum + (m.passwordResetHistory?.length || 0), 0);

      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 class="font-extrabold text-slate-900 text-sm">Keamanan Akun Anggota &amp; Penerbitan Token OTP Reset Sandi</h3>
              <p class="text-slate-500">Kata sandi anggota disimpan terenkripsi (PBKDF2-SHA256) dan tidak dapat dilihat dalam bentuk teks mentah. Gunakan <strong>Terbitkan OTP Reset</strong> jika anggota lupa kata sandi.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold inline-flex items-center gap-1.5">
                <i data-lucide="shield-check" class="w-3.5 h-3.5"></i> Hashing PBKDF2-SHA256 Aktif
              </span>
              <span class="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold">
                Riwayat Reset: ${totalResetCount}x
              </span>
            </div>
          </div>

          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <input type="text" id="pengurus-account-search-input" value="${escapeHtml(accountSearchQuery)}" oninput="accountSearchQuery = this.value; updateAccountsPartialDom();"
              placeholder="Cari anggota berdasarkan Nama, Email, NIK, atau Nomor Anggota..."
              class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300" />
            <div id="pengurus-accounts-filter-btns" class="flex flex-wrap gap-1.5">
              ${['Semua', 'Aktif', 'Keluar / Non-Aktif'].map((st) => `
                <button type="button" onclick="accountStatusFilter = '${st}'; updateAccountsPartialDom();"
                  class="px-3.5 py-2 rounded-xl font-bold cursor-pointer ${accountStatusFilter === st ? 'bg-merah-700 text-white' : 'bg-slate-100 text-slate-700'}">
                  ${st}
                </button>
              `).join('')}
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                  <th class="py-3 px-3">Anggota &amp; ID Login</th>
                  <th class="py-3 px-3">Email Terdaftar</th>
                  <th class="py-3 px-3">Status Keamanan Sandi</th>
                  <th class="py-3 px-3">Riwayat Reset</th>
                  <th class="py-3 px-3 text-right">Aksi Pengurus</th>
                </tr>
              </thead>
              <tbody id="pengurus-accounts-tbody" class="divide-y divide-slate-100">
                ${renderPengurusAccountsTableRowsHtml()}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function openManageMemberModal(memberId) {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      openModal(`
        <div class="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h3 class="font-bold text-base">Kelola Data &amp; Status Anggota</h3>
            <p class="text-xs text-slate-300">${escapeHtml(m.namaLengkap)} (${escapeHtml(m.nomorAnggota)})</p>
          </div>
          <button onclick="closeModal(true)" class="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
        </div>
        <div class="p-6 space-y-5 text-xs">
          <form onsubmit="submitUpdateMemberStatus(event, '${m.id}')" class="space-y-3">
            <div>
              <label class="block font-bold mb-1">Status Keanggotaan</label>
              <select id="edit-member-status" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                <option value="Aktif" ${m.statusKeanggotaan === 'Aktif' ? 'selected' : ''}>Aktif</option>
                <option value="Keluar / Non-Aktif" ${m.statusKeanggotaan !== 'Aktif' ? 'selected' : ''}>Keluar / Non-Aktif</option>
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Alasan Keluar / Catatan Status (Bila Non-Aktif)</label>
              <input type="text" id="edit-member-reason" value="${escapeHtml(m.alasanKeluar || '')}" placeholder="Contoh: Mengundurkan diri / pindah domisili" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
            </div>
            <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div>
                <div class="font-bold text-slate-800">Reset Kata Sandi Berbasis OTP</div>
                <div class="text-[11px] text-slate-500">Pengurus menerbitkan kode OTP 15 menit agar anggota mengatur sandinya sendiri.</div>
              </div>
              <button type="button" onclick="openIssueMemberOtpModal('${m.id}')" class="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold shrink-0 cursor-pointer">
                Terbitkan OTP
              </button>
            </div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer">
              Simpan Perubahan Anggota
            </button>
          </form>

          <div class="p-4 rounded-2xl bg-merah-50 border border-merah-300 space-y-2.5">
            <div class="font-extrabold text-merah-900">Hapus Akun Secara Permanen (Tujuan Percobaan)</div>
            <p class="text-[11px] text-merah-800">Menghapus permanen data anggota ini beserta riwayat simpanan dan pinjamannya agar pendaftaran ulang dapat diuji dari awal.</p>
            <div class="flex gap-2">
              <input type="text" id="confirm-delete-member-word" placeholder="Ketik HAPUS untuk konfirmasi" class="flex-1 px-3 py-2 rounded-xl border border-merah-300 bg-white font-mono uppercase" />
              <button type="button" onclick="permanentDeleteMember('${m.id}')" class="px-4 py-2 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-bold cursor-pointer">
                Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      `, { closable: true, maxWidth: 'max-w-lg' });
    }

    function submitUpdateMemberStatus(e, memberId) {
      e.preventDefault();
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      const status = document.getElementById('edit-member-status').value;
      const reason = document.getElementById('edit-member-reason').value.trim();


      m.statusKeanggotaan = status;
      if (status !== 'Aktif') {
        m.tanggalKeluar = m.tanggalKeluar || formatLocalDateIso();
        m.alasanKeluar = reason || 'Dinonaktifkan oleh Pengurus';
      } else {
        m.tanggalKeluar = null;
        m.alasanKeluar = null;
      }



      saveAppState();
      closeModal(true);
      showToast(`Data anggota ${m.namaLengkap} diperbarui.`, 'success');
      renderApp();
    }

    function permanentDeleteMember(memberId) {
      const m = appState.members.find((x) => x.id === memberId);
      if (!m) return;
      const word = (document.getElementById('confirm-delete-member-word')?.value || '').trim().toUpperCase();
      if (word !== 'HAPUS') {
        showToast('Ketik kata HAPUS dengan benar untuk menghapus akun secara permanen.', 'error');
        return;
      }
      // Simpan nomor tertinggi dulu agar nomor anggota yang dihapus tidak dipakai ulang
      appState.meta.nomorAnggotaTerakhir = getHighestMemberNumber();
      recordTombstone('members', memberId);
      appState.members = appState.members.filter((x) => x.id !== memberId);
      delete appState.shuDisbursements[memberId];
      saveAppState();
      closeModal(true);
      showToast(`Akun ${m.namaLengkap} (${m.nomorAnggota}) dihapus permanen.`, 'warning');
      renderApp();
    }

    function renderMembersTableRowsHtml() {
      const q = memberSearchQuery.trim().toLowerCase();
      const filtered = appState.members.filter((m) => {
        const matchStatus = memberStatusFilter === 'Semua' || m.statusKeanggotaan === memberStatusFilter;
        const matchQ = !q
          || m.namaLengkap.toLowerCase().includes(q)
          || m.nomorAnggota.toLowerCase().includes(q)
          || String(m.nik || '').includes(q);
        return matchStatus && matchQ;
      });

      if (filtered.length === 0) {
        return `<tr><td colspan="6" class="py-8 text-center text-slate-400">Tidak ada data anggota yang cocok.</td></tr>`;
      }

      return filtered.map((m) => {
        const totalSimp = Number(m.saldoPokok || 0) + Number(m.saldoWajib || 0) + Number(m.saldoSukarela || 0);
        const shuSt = evaluateMemberShuStatus(m);
        return `
          <tr class="hover:bg-slate-50/70">
            <td class="py-3 px-3">
              <div class="font-extrabold text-slate-900">${escapeHtml(m.namaLengkap)}</div>
              <div class="font-mono text-[10px] text-slate-500">${escapeHtml(m.nomorAnggota)} &bull; NIK ${escapeHtml(m.nik)}</div>
            </td>
            <td class="py-3 px-3">
              <div class="font-semibold">${escapeHtml(m.noHp)}</div>
              <div class="text-[10px] text-slate-500 max-w-xs truncate">${escapeHtml(m.alamat)}</div>
            </td>
            <td class="py-3 px-3">
              <div class="font-extrabold text-slate-900">${formatRupiah(totalSimp)}</div>
              <div class="text-[10px] text-slate-500">P:${formatRupiah(m.saldoPokok)} | W:${formatRupiah(m.saldoWajib)} | S:${formatRupiah(m.saldoSukarela)}</div>
            </td>
            <td class="py-3 px-3 font-bold text-emerald-700">${formatRupiah(m.belanjaPeriodeShuIni)}</td>
            <td class="py-3 px-3">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${m.statusKeanggotaan === 'Aktif' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">
                ${escapeHtml(m.statusKeanggotaan)}
              </span>
              <div class="text-[10px] mt-0.5 ${shuSt.isDibekukan ? 'text-merah-700 font-bold' : 'text-slate-500'}">SHU: ${escapeHtml(shuSt.statusLabel)}</div>
            </td>
            <td class="py-3 px-3 text-right">
              <button type="button" onclick="openManageMemberModal('${m.id}')" class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-[10px] cursor-pointer">
                Kelola / Hapus
              </button>
            </td>
          </tr>
        `;
      }).join('');
    }

    function updateMembersPartialDom() {
      refreshPartialSection('pengurus-members-tbody', renderMembersTableRowsHtml());
      const filterWrap = document.getElementById('pengurus-members-filter-btns');
      if (filterWrap) {
        filterWrap.innerHTML = ['Semua', 'Aktif', 'Keluar / Non-Aktif'].map((st) => `
          <button type="button" onclick="memberStatusFilter = '${st}'; updateMembersPartialDom();"
            class="px-3.5 py-2 rounded-xl font-bold cursor-pointer ${memberStatusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">
            ${st}
          </button>
        `).join('');
      }
    }

    function renderPengurusMembersSection() {
      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <input type="text" id="pengurus-member-search-input" value="${escapeHtml(memberSearchQuery)}" oninput="memberSearchQuery = this.value; updateMembersPartialDom();"
              placeholder="Cari anggota berdasarkan Nama, NIK, atau Nomor Anggota (KMP-...)..."
              class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300" />
            <div id="pengurus-members-filter-btns" class="flex flex-wrap gap-1.5">
              ${['Semua', 'Aktif', 'Keluar / Non-Aktif'].map((st) => `
                <button type="button" onclick="memberStatusFilter = '${st}'; updateMembersPartialDom();"
                  class="px-3.5 py-2 rounded-xl font-bold cursor-pointer ${memberStatusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">
                  ${st}
                </button>
              `).join('')}
            </div>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 text-slate-500 border-b border-slate-200 text-[10px] uppercase">
                  <th class="py-3 px-3">Anggota &amp; NIK</th>
                  <th class="py-3 px-3">Kontak &amp; Alamat</th>
                  <th class="py-3 px-3">Total Simpanan</th>
                  <th class="py-3 px-3">Belanja Periode Ini</th>
                  <th class="py-3 px-3">Status &amp; SHU</th>
                  <th class="py-3 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody id="pengurus-members-tbody" class="divide-y divide-slate-100">
                ${renderMembersTableRowsHtml()}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    function getHighestMemberNumber() {
      return (appState.members || []).reduce((max, m) => {
        const match = /^KMP-(\d+)$/i.exec(String(m.nomorAnggota || '').trim());
        return match ? Math.max(max, Number(match[1])) : max;
      }, Number(appState.meta?.nomorAnggotaTerakhir || 0));
    }

    function approvePendingRegistration(regId) {
      const idx = (appState.pendingRegistrations || []).findIndex((r) => r.id === regId);
      if (idx === -1) return;
      const reg = appState.pendingRegistrations[idx];
      const nextSeq = getHighestMemberNumber() + 1;
      appState.meta.nomorAnggotaTerakhir = nextSeq;
      const nextNum = String(nextSeq).padStart(4, '0');
      const todayStr = formatLocalDateIso();

      appState.members.push({
        id: 'mem-' + Date.now(),
        nomorAnggota: `KMP-${nextNum}`,
        nik: reg.nik,
        namaLengkap: reg.namaLengkap,
        tempatLahir: reg.tempatLahir,
        tanggalLahir: reg.tanggalLahir,
        jenisKelamin: reg.jenisKelamin,
        alamat: reg.alamat,
        noHp: reg.noHp,
        tanggalBergabung: todayStr,
        statusKeanggotaan: 'Aktif',
        tanggalKeluar: null,
        alasanKeluar: null,
        email: reg.email,
        passwordHash: reg.passwordHash || '',
        passwordResetHistory: [],
        saldoPokok: Number(reg.simpananPokokNominal || 100000),
        saldoWajib: 0,
        saldoSukarela: 0,
        totalBelanjaSejakAwal: 0,
        belanjaPeriodeShuIni: 0,
        mutasiSimpanan: [
          {
            id: 'MUT-REG-' + Date.now(),
            tanggal: todayStr,
            jenis: 'Pokok',
            tipe: 'tambah',
            nominal: Number(reg.simpananPokokNominal || 100000),
            metode: reg.metodePembayaran || 'Tunai',
            catatan: 'Simpanan Pokok Pendaftaran Baru',
            petugas: getCurrentActorName('Pengurus')
          }
        ],
        loans: []
      });

      appState.pendingRegistrations.splice(idx, 1);
      saveAppState();
      showToast(`Pendaftaran ${reg.namaLengkap} disetujui (Nomor Anggota: KMP-${nextNum}).`, 'success');
      renderApp();
    }

    function rejectPendingRegistration(regId) {
      const idx = (appState.pendingRegistrations || []).findIndex((r) => r.id === regId);
      if (idx === -1) return;
      const reg = appState.pendingRegistrations[idx];
      recordTombstone('pendingRegistrations', regId);
      appState.pendingRegistrations.splice(idx, 1);
      saveAppState();
      showToast(`Pengajuan pendaftaran ${reg.namaLengkap} ditolak.`, 'warning');
      renderApp();
    }

    function renderPengurusPersetujuanAnggotaSection() {
      const list = appState.pendingRegistrations || [];
      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
          <div>
            <h3 class="font-extrabold text-slate-900 text-sm">Verifikasi &amp; Persetujuan Calon Anggota Baru (${list.length})</h3>
            <p class="text-slate-500">Periksa kelengkapan data e-KTP dan metode pembayaran simpanan pokok sebelum mengaktifkan keanggotaan.</p>
          </div>
          ${list.length === 0 ? `
            <div class="p-8 text-center text-slate-400 border border-dashed border-slate-200 rounded-2xl">Tidak ada pengajuan pendaftaran baru saat ini.</div>
          ` : `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${list.map((r) => `
                <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="font-extrabold text-sm text-slate-900">${escapeHtml(r.namaLengkap)}</div>
                      <div class="font-mono text-[11px] text-slate-600">NIK: ${escapeHtml(r.nik)}</div>
                      <div class="text-[11px] text-slate-500">${escapeHtml(r.noHp)} &bull; ${escapeHtml(r.email)}</div>
                    </div>
                    <span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">${escapeHtml(r.metodePembayaran)}</span>
                  </div>
                  <div class="text-[11px] text-slate-700">${escapeHtml(r.alamat)}</div>
                  <div class="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <button type="button" onclick="rejectPendingRegistration('${r.id}')" class="px-3.5 py-1.5 rounded-xl bg-merah-50 border border-merah-300 text-merah-800 font-bold cursor-pointer">Tolak</button>
                    <button type="button" onclick="approvePendingRegistration('${r.id}')" class="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer">Setujui &amp; Aktifkan</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      `;
    }

