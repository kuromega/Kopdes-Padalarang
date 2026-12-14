    const STORAGE_KEY = 'kmp_app_state_v1';
    const AUTH_SESSION_KEY = 'kmp_auth_session_v1';
    const REG_DRAFT_KEY = 'kmp_registration_draft_v1';
    const SAVE_POINTS_KEY = 'kmp_code_data_savepoints_v1';

    function getCurrentActorName(fallback = 'Pengurus') {
      return authSession?.username || authSession?.nama || fallback;
    }

    /**
     * Generator SVG Data URL ringan untuk dummy KTP & Bukti Transfer
     */
    function escapeXmlAttr(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    }

    function buildSampleDocumentSvgDataUrl(title, lines) {
      const safeTitle = escapeXmlAttr(title);
      const safeLines = Array.isArray(lines) ? lines : [];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
        <rect width="640" height="400" rx="20" fill="#e0f2fe" stroke="#0284c7" stroke-width="4"/>
        <rect x="20" y="20" width="600" height="54" rx="10" fill="#0369a1"/>
        <text x="320" y="54" font-family="sans-serif" font-size="20" font-weight="bold" fill="#ffffff" text-anchor="middle">${safeTitle}</text>
        ${safeLines.map((ln, idx) => `<text x="36" y="${115 + idx * 36}" font-family="monospace" font-size="16" font-weight="bold" fill="#0f172a">${escapeXmlAttr(ln)}</text>`).join('')}
      </svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    function formatLocalDateIso(dateObj = new Date()) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      const d = String(dateObj.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    function escapeJsSingleQuote(str) {
      return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n');
    }

    function addDaysToIso(baseIso, days) {
      const d = new Date(baseIso + 'T00:00:00');
      if (Number.isNaN(d.getTime())) return formatLocalDateIso();
      d.setDate(d.getDate() + Number(days || 0));
      return formatLocalDateIso(d);
    }

    /**
     * Konfigurasi Sinkronisasi Supabase & Realtime (Dengan Deteksi Status & Resolusi Versi)
     */
    const SUPABASE_URL = 'https://qrdfqerisehhrmlvvgxk.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_YlaPGk6JSS19Exz6urdOaA_y9_-pDig';
    const SYNC_ROW_ID = 'main';

    const supabaseClient =
      window.supabase && SUPABASE_URL.startsWith('https://') && !SUPABASE_URL.includes('GANTI_DENGAN')
        ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
        : null;

    let cloudSyncVersion = 0;
    let hasInitialCloudPullCompleted = false;
    let isApplyingRemoteUpdate = false;
    let cloudSyncTimer = null;
    let cloudSyncStatus = supabaseClient ? 'connecting' : 'local-only';
    let cloudLastError = '';

    function toFiniteNumber(val, fallback = 0) {
      if (val === null || val === undefined) return fallback;
      if (typeof val === 'string' && val.trim() === '') return fallback;
      const n = Number(val);
      return Number.isFinite(n) ? n : fallback;
    }

    function createEmptyDeletedIds() {
      return {
        members: {},
        products: {},
        pendingRegistrations: {},
        stockMovements: {},
        kasirSessions: {},
        transactions: {},
        operationalExpenses: {},
        fraudManualFlags: {}
      };
    }

    function recordTombstone(collectionKey, id) {
      if (!id) return;
      if (!appState.meta) appState.meta = {};
      if (!appState.meta.deletedIds || typeof appState.meta.deletedIds !== 'object') {
        appState.meta.deletedIds = createEmptyDeletedIds();
      }
      if (!appState.meta.deletedIds[collectionKey] || typeof appState.meta.deletedIds[collectionKey] !== 'object') {
        appState.meta.deletedIds[collectionKey] = {};
      }
      appState.meta.deletedIds[collectionKey][String(id)] = Date.now();
    }

    function toCleanString(val, fallback = '') {
      if (val === null || val === undefined) return fallback;
      return String(val);
    }

    function normalizeMemberRecord(m, idx = 0) {
      const src = (m && typeof m === 'object') ? m : {};
      const id = toCleanString(src.id).trim() || `mem-norm-${Date.now()}-${idx}`;
      const nomorAnggota = toCleanString(src.nomorAnggota).trim() || `KMP-${String(idx + 1).padStart(4, '0')}`;
      const mutasi = Array.isArray(src.mutasiSimpanan)
        ? src.mutasiSimpanan.filter((x) => x && typeof x === 'object').map((mut, mIdx) => ({
            id: toCleanString(mut.id).trim() || `MUT-${id}-${mIdx}`,
            tanggal: toCleanString(mut.tanggal, formatLocalDateIso()),
            jenis: ['Pokok', 'Wajib', 'Sukarela'].includes(mut.jenis) ? mut.jenis : 'Wajib',
            tipe: mut.tipe === 'tarik' ? 'tarik' : 'tambah',
            nominal: Math.max(0, toFiniteNumber(mut.nominal, 0)),
            metode: toCleanString(mut.metode, 'Tunai'),
            catatan: toCleanString(mut.catatan, ''),
            petugas: toCleanString(mut.petugas, 'Sistem')
          }))
        : [];

      const loans = Array.isArray(src.loans)
        ? src.loans.filter((l) => l && typeof l === 'object').map((loan, lIdx) => {
            const tenor = Math.max(1, Math.round(toFiniteNumber(loan.tenor, 1)));
            const installments = Array.isArray(loan.installments)
              ? loan.installments.filter((inst) => inst && typeof inst === 'object').map((inst, iIdx) => ({
                  nomor: Math.max(1, Math.round(toFiniteNumber(inst.nomor, iIdx + 1))),
                  jatuhTempo: toCleanString(inst.jatuhTempo, formatLocalDateIso()),
                  nominal: Math.max(0, toFiniteNumber(inst.nominal, 0)),
                  status: inst.status === 'Lunas' ? 'Lunas' : 'Belum Bayar',
                  tanggalBayar: inst.tanggalBayar ? toCleanString(inst.tanggalBayar) : null,
                  metodeBayar: inst.metodeBayar ? toCleanString(inst.metodeBayar) : null
                }))
              : [];
            return {
              id: toCleanString(loan.id).trim() || `PINJ-${id}-${lIdx}`,
              tanggalCair: toCleanString(loan.tanggalCair, formatLocalDateIso()),
              pokokPinjaman: Math.max(0, toFiniteNumber(loan.pokokPinjaman, 0)),
              tenor,
              bungaPersen: Math.max(0, toFiniteNumber(loan.bungaPersen, 1.5)),
              skemaBunga: loan.skemaBunga === 'Menurun' ? 'Menurun' : 'Flat',
              installments
            };
          })
        : [];

      const normalized = {
        ...src,
        id,
        nomorAnggota,
        nik: sanitizeNikInput(src.nik || ''),
        namaLengkap: toCleanString(src.namaLengkap, 'Anggota Tanpa Nama').trim() || 'Anggota Tanpa Nama',
        tempatLahir: toCleanString(src.tempatLahir, ''),
        tanggalLahir: toCleanString(src.tanggalLahir, ''),
        jenisKelamin: src.jenisKelamin === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
        alamat: toCleanString(src.alamat, ''),
        noHp: toCleanString(src.noHp, ''),
        tanggalBergabung: toCleanString(src.tanggalBergabung, formatLocalDateIso()),
        statusKeanggotaan: src.statusKeanggotaan === 'Aktif' ? 'Aktif' : 'Keluar / Non-Aktif',
        tanggalKeluar: src.tanggalKeluar ? toCleanString(src.tanggalKeluar) : null,
        alasanKeluar: src.alasanKeluar ? toCleanString(src.alasanKeluar) : null,
        email: toCleanString(src.email, ''),
        passwordHash: toCleanString(src.passwordHash, ''),
        passwordResetHistory: Array.isArray(src.passwordResetHistory) ? src.passwordResetHistory : [],
        saldoPokok: Math.max(0, toFiniteNumber(src.saldoPokok, 0)),
        saldoWajib: Math.max(0, toFiniteNumber(src.saldoWajib, 0)),
        saldoSukarela: Math.max(0, toFiniteNumber(src.saldoSukarela, 0)),
        totalBelanjaSejakAwal: Math.max(0, toFiniteNumber(src.totalBelanjaSejakAwal, 0)),
        belanjaPeriodeShuIni: Math.max(0, toFiniteNumber(src.belanjaPeriodeShuIni, 0)),
        mutasiSimpanan: mutasi,
        loans
      };
      if (src.password && !normalized.passwordHash) {
        normalized.password = toCleanString(src.password);
      }
      return normalized;
    }

    function normalizeProductRecord(p, idx = 0) {
      const src = (p && typeof p === 'object') ? p : {};
      const id = toCleanString(src.id).trim() || `PRD-NORM-${idx}`;
      return {
        ...src,
        id,
        barcode: toCleanString(src.barcode).trim() || `8990000${String(idx + 1).padStart(4, '0')}`,
        nama: toCleanString(src.nama, 'Produk Tanpa Nama').trim() || 'Produk Tanpa Nama',
        hpp: Math.max(0, toFiniteNumber(src.hpp, 0)),
        hargaJual: Math.max(0, toFiniteNumber(src.hargaJual, 0)),
        stok: Math.max(0, Math.round(toFiniteNumber(src.stok, 0))),
        batasStokMinimum: Math.max(0, Math.round(toFiniteNumber(src.batasStokMinimum, 5)))
      };
    }

    function normalizeAndValidateAppState(rawState, fallbackBase = null) {
      const defaults = fallbackBase && typeof fallbackBase === 'object' ? fallbackBase : createInitialData();
      if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
        return { valid: false, state: defaults, warnings: ['Payload state kosong atau bukan objek JSON valid.'] };
      }

      const warnings = [];
      const activeYear = Math.max(2020, Math.round(toFiniteNumber(rawState?.meta?.tahunBukuAktif, defaults.meta.tahunBukuAktif || 2026)));
      const meta = {
        ...defaults.meta,
        ...(rawState.meta && typeof rawState.meta === 'object' ? rawState.meta : {}),
        deletedIds: mergeDeletedMaps(rawState?.meta?.deletedIds, {}),
        lastSavedAt: toCleanString(rawState?.meta?.lastSavedAt) || new Date().toISOString(),
        lastBackupAt: rawState?.meta?.lastBackupAt ? toCleanString(rawState.meta.lastBackupAt) : null,
        tahunBukuAktif: activeYear,
        tanggalTutupBuku: toCleanString(rawState?.meta?.tanggalTutupBuku) || `${activeYear}-12-31`,
        rekeningKoperasi: toCleanString(rawState?.meta?.rekeningKoperasi) || defaults.meta.rekeningKoperasi
      };

      const rawShuPct = rawState?.ratSettings?.persentaseShu || {};
      const defShuPct = defaults.ratSettings.persentaseShu;
      let jasaModal = Math.max(0, toFiniteNumber(rawShuPct.jasaModal, defShuPct.jasaModal));
      let jasaUsaha = Math.max(0, toFiniteNumber(rawShuPct.jasaUsaha, defShuPct.jasaUsaha));
      let danaCadangan = Math.max(0, toFiniteNumber(rawShuPct.danaCadangan, defShuPct.danaCadangan));
      let pengurus = Math.max(0, toFiniteNumber(rawShuPct.pengurus, defShuPct.pengurus));
      let sosialPendidikan = Math.max(0, toFiniteNumber(rawShuPct.sosialPendidikan, defShuPct.sosialPendidikan));
      const sumPct = jasaModal + jasaUsaha + danaCadangan + pengurus + sosialPendidikan;
      if (Math.round(sumPct) !== 100) {
        warnings.push(`Persentase pembagian SHU cloud tidak berjumlah 100% (${sumPct}%), dinormalisasi ke konfigurasi aman.`);
        jasaModal = defShuPct.jasaModal;
        jasaUsaha = defShuPct.jasaUsaha;
        danaCadangan = defShuPct.danaCadangan;
        pengurus = defShuPct.pengurus;
        sosialPendidikan = defShuPct.sosialPendidikan;
      }

      const ratSettings = {
        ...defaults.ratSettings,
        ...(rawState.ratSettings && typeof rawState.ratSettings === 'object' ? rawState.ratSettings : {}),
        persentaseShu: { jasaModal, jasaUsaha, danaCadangan, pengurus, sosialPendidikan },
        simpananPokokDefault: Math.max(0, toFiniteNumber(rawState?.ratSettings?.simpananPokokDefault, defaults.ratSettings.simpananPokokDefault)),
        simpananWajibDefault: Math.max(0, toFiniteNumber(rawState?.ratSettings?.simpananWajibDefault, defaults.ratSettings.simpananWajibDefault)),
        bungaPinjamanPersen: Math.max(0, toFiniteNumber(rawState?.ratSettings?.bungaPinjamanPersen, defaults.ratSettings.bungaPinjamanPersen)),
        skemaBunga: rawState?.ratSettings?.skemaBunga === 'Menurun' ? 'Menurun' : 'Flat',
        toleransiHariMandet: Math.max(0, Math.round(toFiniteNumber(rawState?.ratSettings?.toleransiHariMandet, defaults.ratSettings.toleransiHariMandet))),
        totalShuKoperasiTahunIni: Math.max(0, toFiniteNumber(rawState?.ratSettings?.totalShuKoperasiTahunIni, defaults.ratSettings.totalShuKoperasiTahunIni))
      };

      const hasValidMembersArray = Array.isArray(rawState.members);
      if (!hasValidMembersArray) {
        warnings.push('Array members tidak valid pada payload, menggunakan daftar anggota lokal/default.');
      }
      const members = hasValidMembersArray
        ? rawState.members.filter((m) => m && typeof m === 'object').map((m, idx) => normalizeMemberRecord(m, idx))
        : defaults.members.map((m, idx) => normalizeMemberRecord(m, idx));

      const hasValidProductsArray = Array.isArray(rawState.products);
      if (!hasValidProductsArray) {
        warnings.push('Array products tidak valid pada payload, menggunakan katalog lokal/default.');
      }
      const products = hasValidProductsArray
        ? rawState.products.filter((p) => p && typeof p === 'object').map((p, idx) => normalizeProductRecord(p, idx))
        : defaults.products.map((p, idx) => normalizeProductRecord(p, idx));

      const pendingRegistrations = Array.isArray(rawState.pendingRegistrations)
        ? rawState.pendingRegistrations.filter((r) => r && typeof r === 'object').map((r, idx) => ({
            ...r,
            id: toCleanString(r.id).trim() || `REG-NORM-${idx}`,
            submittedAt: toCleanString(r.submittedAt, new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ')),
            status: toCleanString(r.status, 'Menunggu Persetujuan'),
            nik: sanitizeNikInput(r.nik || ''),
            namaLengkap: toCleanString(r.namaLengkap, 'Calon Anggota'),
            tempatLahir: toCleanString(r.tempatLahir, ''),
            tanggalLahir: toCleanString(r.tanggalLahir, ''),
            jenisKelamin: r.jenisKelamin === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
            alamat: toCleanString(r.alamat, ''),
            noHp: toCleanString(r.noHp, ''),
            email: toCleanString(r.email, ''),
            passwordHash: toCleanString(r.passwordHash, ''),
            simpananPokokNominal: Math.max(0, toFiniteNumber(r.simpananPokokNominal, ratSettings.simpananPokokDefault)),
            metodePembayaran: toCleanString(r.metodePembayaran, 'Tunai')
          }))
        : [];

      const stockMovements = Array.isArray(rawState.stockMovements)
        ? rawState.stockMovements.filter((s) => s && typeof s === 'object').map((s, idx) => ({
            ...s,
            id: toCleanString(s.id).trim() || `STK-NORM-${idx}`,
            tanggal: toCleanString(s.tanggal, ''),
            barcode: toCleanString(s.barcode, ''),
            namaProduk: toCleanString(s.namaProduk, ''),
            tipe: toCleanString(s.tipe, 'Mutasi Stok'),
            qtyDelta: toFiniteNumber(s.qtyDelta, 0),
            stokAkhir: Math.max(0, toFiniteNumber(s.stokAkhir, 0)),
            catatan: toCleanString(s.catatan, ''),
            petugas: toCleanString(s.petugas, 'Sistem')
          }))
        : [];

      const kasirSessions = Array.isArray(rawState.kasirSessions)
        ? rawState.kasirSessions.filter((s) => s && typeof s === 'object').map((s, idx) => ({
            ...s,
            id: toCleanString(s.id).trim() || `SHF-NORM-${idx}`,
            namaKasir: toCleanString(s.namaKasir, 'Kasir'),
            shift: toCleanString(s.shift, 'Shift 1'),
            waktuMulai: toCleanString(s.waktuMulai, ''),
            waktuSelesai: s.waktuSelesai ? toCleanString(s.waktuSelesai) : null,
            modalAwal: Math.max(0, toFiniteNumber(s.modalAwal, 0)),
            jumlahTransaksi: Math.max(0, Math.round(toFiniteNumber(s.jumlahTransaksi, 0))),
            totalOmsetTransaksi: Math.max(0, toFiniteNumber(s.totalOmsetTransaksi, 0)),
            omsetTunaiSistem: Math.max(0, toFiniteNumber(s.omsetTunaiSistem, 0)),
            omsetNonTunaiSistem: Math.max(0, toFiniteNumber(s.omsetNonTunaiSistem, 0)),
            estimasiLabaKotor: Math.max(0, toFiniteNumber(s.estimasiLabaKotor, 0)),
            uangFisikAktual: s.uangFisikAktual !== null && s.uangFisikAktual !== undefined ? toFiniteNumber(s.uangFisikAktual, 0) : null,
            selisihOmset: s.selisihOmset !== null && s.selisihOmset !== undefined ? toFiniteNumber(s.selisihOmset, 0) : null,
            catatanTutup: toCleanString(s.catatanTutup, ''),
            status: s.status === 'Sudah Tutup Shift' ? 'Sudah Tutup Shift' : 'Belum Tutup Shift'
          }))
        : [];

      const transactions = Array.isArray(rawState.transactions)
        ? rawState.transactions.filter((t) => t && typeof t === 'object').map((t, idx) => ({
            ...t,
            id: toCleanString(t.id).trim() || `TRX-NORM-${idx}`,
            tanggal: toCleanString(t.tanggal, ''),
            shiftId: toCleanString(t.shiftId, ''),
            kasir: toCleanString(t.kasir, 'Kasir'),
            tipePembeli: t.tipePembeli === 'ANGGOTA' ? 'ANGGOTA' : 'NON_ANGGOTA',
            memberId: t.memberId ? toCleanString(t.memberId) : null,
            pembeli: toCleanString(t.pembeli, 'Pembeli Umum'),
            items: Array.isArray(t.items)
              ? t.items.filter((it) => it && typeof it === 'object').map((it, iIdx) => ({
                  productId: toCleanString(it.productId, `PRD-${iIdx}`),
                  barcode: toCleanString(it.barcode, ''),
                  nama: toCleanString(it.nama, 'Item'),
                  hpp: Math.max(0, toFiniteNumber(it.hpp, 0)),
                  hargaJual: Math.max(0, toFiniteNumber(it.hargaJual, 0)),
                  qty: Math.max(1, Math.round(toFiniteNumber(it.qty, 1)))
                }))
              : [],
            totalBelanja: Math.max(0, toFiniteNumber(t.totalBelanja, 0)),
            totalHpp: Math.max(0, toFiniteNumber(t.totalHpp, 0)),
            labaKotor: Math.max(0, toFiniteNumber(t.labaKotor, 0)),
            metodePembayaran: toCleanString(t.metodePembayaran, 'Tunai'),
            bayarNominal: Math.max(0, toFiniteNumber(t.bayarNominal, 0)),
            kembalian: Math.max(0, toFiniteNumber(t.kembalian, 0)),
            status: t.status === 'Dibatalkan / Retur' ? 'Dibatalkan / Retur' : 'Selesai',
            tahunBuku: Math.max(2020, Math.round(toFiniteNumber(t.tahunBuku, activeYear)))
          }))
        : [];

      const operationalExpenses = Array.isArray(rawState.operationalExpenses)
        ? rawState.operationalExpenses.filter((e) => e && typeof e === 'object').map((e, idx) => ({
            ...e,
            id: toCleanString(e.id).trim() || `OPR-NORM-${idx}`,
            tanggal: toCleanString(e.tanggal, formatLocalDateIso()),
            waktu: toCleanString(e.waktu || e.tanggal, ''),
            kategori: toCleanString(e.kategori, 'Operasional Harian'),
            keterangan: toCleanString(e.keterangan, ''),
            nominal: Math.max(0, toFiniteNumber(e.nominal, 0)),
            petugas: toCleanString(e.petugas, 'Pengurus')
          }))
        : [];

      const normalizedState = {
        meta,
        shuDisbursements: (rawState.shuDisbursements && typeof rawState.shuDisbursements === 'object' && !Array.isArray(rawState.shuDisbursements))
          ? rawState.shuDisbursements
          : {},
        tutupBukuArchives: Array.isArray(rawState.tutupBukuArchives) ? rawState.tutupBukuArchives : [],
        pendingRegistrations,
        ratSettings,
        members,
        products,
        stockMovements,
        kasirSessions,
        transactions,
        operationalExpenses,
        fraudReviewStatuses: (rawState.fraudReviewStatuses && typeof rawState.fraudReviewStatuses === 'object' && !Array.isArray(rawState.fraudReviewStatuses))
          ? rawState.fraudReviewStatuses
          : {},
        fraudManualFlags: Array.isArray(rawState.fraudManualFlags) ? rawState.fraudManualFlags : [],
        treasuryAudits: Array.isArray(rawState.treasuryAudits) ? rawState.treasuryAudits : []
      };

      const del = meta.deletedIds || createEmptyDeletedIds();
      normalizedState.members = normalizedState.members.filter((x) => !del.members[String(x.id)]);
      normalizedState.products = normalizedState.products.filter((x) => !del.products[String(x.id)]);
      normalizedState.pendingRegistrations = normalizedState.pendingRegistrations.filter((x) => !del.pendingRegistrations[String(x.id)]);
      normalizedState.stockMovements = normalizedState.stockMovements.filter((x) => !del.stockMovements[String(x.id)]);
      normalizedState.kasirSessions = normalizedState.kasirSessions.filter((x) => !del.kasirSessions[String(x.id)]);
      normalizedState.transactions = normalizedState.transactions.filter((x) => !del.transactions[String(x.id)]);
      normalizedState.operationalExpenses = normalizedState.operationalExpenses.filter((x) => !del.operationalExpenses[String(x.id)]);
      normalizedState.fraudManualFlags = normalizedState.fraudManualFlags.filter((x) => !del.fraudManualFlags[String(x.id)]);

      const isCriticallyValid = hasValidMembersArray && hasValidProductsArray;
      return { valid: isCriticallyValid, state: normalizedState, warnings };
    }

    function mergeDeletedMaps(localDel = {}, remoteDel = {}) {
      const merged = createEmptyDeletedIds();
      for (const key of Object.keys(merged)) {
        const lMap = (localDel && typeof localDel[key] === 'object') ? localDel[key] : {};
        const rMap = (remoteDel && typeof remoteDel[key] === 'object') ? remoteDel[key] : {};
        const allIds = new Set([...Object.keys(lMap), ...Object.keys(rMap)]);
        for (const id of allIds) {
          merged[key][id] = Math.max(Number(lMap[id] || 0), Number(rMap[id] || 0));
        }
      }
      return merged;
    }

    function mergeCollectionById(localArr = [], remoteArr = [], priority = 'remote', deletedMap = {}) {
      const map = new Map();
      const first = priority === 'local' ? remoteArr : localArr;
      const second = priority === 'local' ? localArr : remoteArr;

      for (const item of (first || [])) {
        if (item && item.id && !deletedMap[String(item.id)]) map.set(item.id, item);
      }
      for (const item of (second || [])) {
        if (item && item.id && !deletedMap[String(item.id)]) {
          const prev = map.get(item.id);
          map.set(item.id, prev ? { ...prev, ...item } : item);
        }
      }
      return Array.from(map.values());
    }

    function mergeAppStates(localState, remoteState) {
      if (!remoteState || typeof remoteState !== 'object') return localState;
      if (!localState || typeof localState !== 'object') return remoteState;

      const localSaved = Date.parse(localState?.meta?.lastSavedAt || 0) || 0;
      const remoteSaved = Date.parse(remoteState?.meta?.lastSavedAt || 0) || 0;
      const localNewer = localSaved >= remoteSaved;
      const deletedIds = mergeDeletedMaps(localState?.meta?.deletedIds, remoteState?.meta?.deletedIds);

      const mergedRaw = {
        ...remoteState,
        ...(localNewer ? localState : {}),
        meta: {
          ...(remoteState.meta || {}),
          ...(localState.meta || {}),
          deletedIds,
          lastSavedAt: new Date(Math.max(localSaved, remoteSaved, Date.now())).toISOString()
        },
        ratSettings: localNewer
          ? { ...(remoteState.ratSettings || {}), ...(localState.ratSettings || {}) }
          : { ...(localState.ratSettings || {}), ...(remoteState.ratSettings || {}) },
        members: mergeCollectionById(localState.members, remoteState.members, 'local', deletedIds.members),
        products: mergeCollectionById(localState.products, remoteState.products, 'local', deletedIds.products),
        pendingRegistrations: mergeCollectionById(localState.pendingRegistrations, remoteState.pendingRegistrations, 'local', deletedIds.pendingRegistrations),
        stockMovements: mergeCollectionById(localState.stockMovements, remoteState.stockMovements, 'local', deletedIds.stockMovements),
        kasirSessions: mergeCollectionById(localState.kasirSessions, remoteState.kasirSessions, 'local', deletedIds.kasirSessions),
        transactions: mergeCollectionById(localState.transactions, remoteState.transactions, 'local', deletedIds.transactions),
        operationalExpenses: mergeCollectionById(localState.operationalExpenses, remoteState.operationalExpenses, 'local', deletedIds.operationalExpenses),
        fraudManualFlags: mergeCollectionById(localState.fraudManualFlags, remoteState.fraudManualFlags, 'local', deletedIds.fraudManualFlags),
        treasuryAudits: Array.isArray(localState.treasuryAudits) && localState.treasuryAudits.length
          ? localState.treasuryAudits
          : (remoteState.treasuryAudits || []),
        shuDisbursements: {
          ...(remoteState.shuDisbursements || {}),
          ...(localState.shuDisbursements || {})
        },
        fraudReviewStatuses: {
          ...(remoteState.fraudReviewStatuses || {}),
          ...(localState.fraudReviewStatuses || {})
        }
      };

      for (const delMemberId of Object.keys(deletedIds.members || {})) {
        delete mergedRaw.shuDisbursements[delMemberId];
      }

      return normalizeAndValidateAppState(mergedRaw, localState).state;
    }

    function applyRemoteStateSafely(nextState, nextVersion, toastMessage = '') {
      const validation = normalizeAndValidateAppState(nextState, appState);
      if (!validation.valid) {
        console.warn('Payload cloud ditolak karena gagal validasi skema kritis:', validation.warnings);
        cloudSyncStatus = 'error';
        cloudLastError = 'Skema data cloud tidak valid';
        updateStatusIndicators();
        showToast('Pembaruan cloud ditolak karena struktur data tidak valid.', 'error');
        return;
      }
      if (validation.warnings.length > 0) {
        console.info('Normalisasi skema cloud diterapkan:', validation.warnings);
      }

      clearTimeout(cloudSyncTimer);
      cloudSyncTimer = null;
      isApplyingRemoteUpdate = true;
      try {
        const activeEl = document.activeElement;
        const activeId = activeEl?.id || '';
        const selStart = typeof activeEl?.selectionStart === 'number' ? activeEl.selectionStart : null;
        const selEnd = typeof activeEl?.selectionEnd === 'number' ? activeEl.selectionEnd : null;
        const prevWindowScrollY = window.scrollY;

        appState = validation.state;
        cloudSyncVersion = Number(nextVersion || cloudSyncVersion || 1);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
        renderApp();

        if (activeId) {
          const restoredEl = document.getElementById(activeId);
          if (restoredEl && document.activeElement !== restoredEl) {
            restoredEl.focus({ preventScroll: true });
            if (selStart !== null && selEnd !== null && typeof restoredEl.setSelectionRange === 'function') {
              try { restoredEl.setSelectionRange(selStart, selEnd); } catch (_) {}
            }
          }
        }
        window.scrollTo({ top: prevWindowScrollY, behavior: 'instant' });

        if (toastMessage) {
          showToast(toastMessage, 'info');
        }
      } finally {
        isApplyingRemoteUpdate = false;
      }
    }

    async function pullLatestStateFromCloud(showNotification = false) {
      if (!supabaseClient) return;
      try {
        const { data, error } = await supabaseClient
          .from('kmp_sync_state')
          .select('state_data, version, updated_at, updated_by')
          .eq('id', SYNC_ROW_ID)
          .maybeSingle();

        if (error) {
          cloudSyncStatus = 'error';
          cloudLastError = error.message;
          updateStatusIndicators();
          console.error('Supabase Pull Error:', error);
          showToast(`Gagal sinkron Cloud: ${error.message}`, 'error');
          return;
        }

        cloudSyncStatus = 'synced';
        cloudLastError = '';

        if (data && data.state_data && Object.keys(data.state_data).length > 0) {
          const remoteCheck = normalizeAndValidateAppState(data.state_data, appState);
          if (!remoteCheck.valid) {
            cloudSyncStatus = 'error';
            cloudLastError = 'Skema data cloud rusak';
            updateStatusIndicators();
            showToast('Data cloud dilewati karena skema tidak valid.', 'error');
            return;
          }
          const remoteVersion = Number(data.version || 1);
          if (!hasInitialCloudPullCompleted || remoteVersion > cloudSyncVersion) {
            const nextState = cloudSyncTimer ? mergeAppStates(appState, remoteCheck.state) : remoteCheck.state;
            applyRemoteStateSafely(
              nextState,
              remoteVersion,
              showNotification ? `Data terbaru dari cloud dimuat (v${remoteVersion}).` : ''
            );
          }
        } else if (!hasInitialCloudPullCompleted) {
          hasInitialCloudPullCompleted = true;
          await pushStateToCloudNow();
        }

        hasInitialCloudPullCompleted = true;
        updateStatusIndicators();
      } catch (err) {
        cloudSyncStatus = 'error';
        cloudLastError = err.message || 'Koneksi gagal';
        updateStatusIndicators();
      }
    }

    async function pushStateToCloudNow(maxRetries = 3) {
      if (!supabaseClient || isApplyingRemoteUpdate) return;
      if (!hasInitialCloudPullCompleted) {
        await pullLatestStateFromCloud(false);
      }

      const actor = authSession?.nama || authSession?.username || 'Sistem';

      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const { data: latestRow, error: readErr } = await supabaseClient
            .from('kmp_sync_state')
            .select('state_data, version')
            .eq('id', SYNC_ROW_ID)
            .maybeSingle();

          if (readErr) throw readErr;

          const serverVersion = Number(latestRow?.version || 0);
          const localValidated = normalizeAndValidateAppState(appState, createInitialData());
          let payloadState = localValidated.state;

          if (latestRow?.state_data && serverVersion > cloudSyncVersion) {
            const remoteValidated = normalizeAndValidateAppState(latestRow.state_data, payloadState);
            if (remoteValidated.valid) {
              payloadState = mergeAppStates(payloadState, remoteValidated.state);
            }
          }

          const finalValidated = normalizeAndValidateAppState(payloadState, createInitialData());
          if (!finalValidated.valid) {
            throw new Error('Validasi skema gagal sebelum mengirim ke cloud.');
          }
          payloadState = finalValidated.state;
          appState = payloadState;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));

          const nextVersion = Math.max(cloudSyncVersion, serverVersion) + 1;

          // Bersihkan token OTP yang sudah kedaluwarsa sebelum dikirim ke cloud
          (payloadState.members || []).forEach((m) => {
            if (m.resetToken && Date.now() > Number(m.resetToken.expiresAt || 0)) {
              delete m.resetToken;
            }
          });

          const { data: pushRes, error: writeErr } = await supabaseClient.rpc('push_kmp_sync_state', {
            p_session_token: authSession?.staffToken || '',
            p_state_data: payloadState,
            p_next_version: nextVersion,
            p_updated_by: actor
          });

          if (writeErr) {
            const msg = String(writeErr.message || '');
            if (msg.includes('push_kmp_sync_state') || msg.includes('schema cache')) {
              const { error: fallbackErr } = await supabaseClient
                .from('kmp_sync_state')
                .upsert({
                  id: SYNC_ROW_ID,
                  state_data: payloadState,
                  version: nextVersion,
                  updated_at: new Date().toISOString(),
                  updated_by: actor
                }, { onConflict: 'id' });

              if (fallbackErr) throw fallbackErr;
              cloudSyncVersion = nextVersion;
              cloudSyncStatus = 'synced';
              cloudLastError = '';
              updateStatusIndicators();
              return;
            }
            throw writeErr;
          }
          if (pushRes && pushRes.ok === false) {
            if (authSession && authSession.role !== 'anggota') {
              logoutUser(pushRes.message || 'Sesi staf kedaluwarsa. Silakan login ulang.');
            }
            throw new Error(pushRes.message || 'Ditolak oleh server.');
          }

          cloudSyncVersion = nextVersion;
          cloudSyncStatus = 'synced';
          cloudLastError = '';
          updateStatusIndicators();
          return;
        } catch (err) {
          if (attempt === maxRetries) {
            cloudSyncStatus = 'error';
            cloudLastError = err.message || 'Gagal kirim ke cloud';
            updateStatusIndicators();
            showToast(`Gagal menyimpan ke Cloud: ${cloudLastError}`, 'error');
          } else {
            await new Promise((r) => setTimeout(r, 120 * attempt));
          }
        }
      }
    }

    function scheduleCloudSync() {
      if (!supabaseClient || isApplyingRemoteUpdate) return;
      clearTimeout(cloudSyncTimer);
      cloudSyncTimer = setTimeout(() => {
        cloudSyncTimer = null;
        pushStateToCloudNow();
      }, 350);
    }

    function subscribeRealtimeStateChanges() {
      if (!supabaseClient) return;
      supabaseClient
        .channel('kmp-realtime-sync')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'kmp_sync_state',
            filter: `id=eq.${SYNC_ROW_ID}`
          },
          (payload) => {
            const row = payload.new;
            if (!row || !row.state_data) return;
            const incomingVersion = Number(row.version || 0);
            if (incomingVersion > cloudSyncVersion) {
              const incomingCheck = normalizeAndValidateAppState(row.state_data, appState);
              if (!incomingCheck.valid) {
                console.warn('Pembaruan realtime diabaikan karena skema tidak valid:', incomingCheck.warnings);
                return;
              }
              const merged = cloudSyncTimer ? mergeAppStates(appState, incomingCheck.state) : incomingCheck.state;
              applyRemoteStateSafely(
                merged,
                incomingVersion,
                `Data diperbarui real-time oleh ${row.updated_by || 'perangkat lain'} (v${incomingVersion}).`
              );
            }
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            cloudSyncStatus = 'synced';
            updateStatusIndicators();
          }
        });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        pullLatestStateFromCloud(false);
      }
    });

    /**
     * Inisialisasi Data Dummy Realistis
     */
    function createInitialData() {
      const todayStr = formatLocalDateIso();
      const dueSoonStr = addDaysToIso(todayStr, 2);
      const inToleranceStr = addDaysToIso(todayStr, -1);
      const mandetDueStr = addDaysToIso(todayStr, -12);

      return {
        meta: {
          lastSavedAt: new Date().toISOString(),
          lastBackupAt: null,
          tahunBukuAktif: 2026,
          tanggalTutupBuku: '2026-12-31',
          rekeningKoperasi: 'Bank BRI 0134-01-004829-53-9 a.n. Koperasi Merah Putih Padalarang'
        },
        shuDisbursements: {},
        tutupBukuArchives: [],
        pendingRegistrations: [
          {
            id: 'REG-2026-001',
            submittedAt: '2026-11-25 09:40',
            status: 'Menunggu Persetujuan',
            isResubmission: false,
            previousRejectionReason: '',
            resubmissionHistory: [],
            nik: '3217061405950004',
            namaLengkap: 'Rina Marlina',
            tempatLahir: 'Bandung Barat',
            tanggalLahir: '1995-05-14',
            jenisKelamin: 'Perempuan',
            alamat: 'Kp. Cipeundeuy RT 02/RW 06, Padalarang',
            noHp: '081322449901',
            email: 'rina.marlina@email.com',
            passwordHash: 'pbkdf2_sha256$100000$EZxOBe8BZtLvQKwE/x+J2g==$0jvXFmGmEFkjR4tJLhgixFWzrgYwBUvf+o278/d/4dA=',
            simpananPokokNominal: 100000,
            metodePembayaran: 'Non-Tunai (Transfer)',
            transferConfirmedLocked: true,
            transferConfirmedAt: '2026-11-25 09:39',
            fotoKtpUrl: buildSampleDocumentSvgDataUrl('REPUBLIK INDONESIA - KTP ELEKTRONIK', [
              'NIK           : 3217061405950004',
              'Nama          : RINA MARLINA',
              'Tempat/Tgl Lhr: BANDUNG BARAT, 14-05-1995',
              'Jenis Kelamin : PEREMPUAN',
              'Alamat        : KP. CIPEUNDEUY RT 02/RW 06'
            ]),
            fotoKtpMeta: 'Terkompresi (118 KB)',
            buktiTransferUrl: buildSampleDocumentSvgDataUrl('BUKTI TRANSFER SIMPANAN POKOK', [
              'Status   : TRANSAKSI BERHASIL',
              'Tanggal  : 25 Nov 2026 09:35 WIB',
              'Tujuan   : BRI Koperasi Merah Putih Padalarang',
              'Nominal  : Rp 100.000',
              'Ref No.  : TRF-20261125-88412'
            ]),
            buktiTransferMeta: 'Terkompresi (104 KB)'
          },
          {
            id: 'REG-2026-002',
            submittedAt: '2026-11-26 14:15',
            status: 'Menunggu Persetujuan',
            isResubmission: false,
            previousRejectionReason: '',
            resubmissionHistory: [],
            nik: '3217062208890009',
            namaLengkap: 'Dedi Kurniawan',
            tempatLahir: 'Cimahi',
            tanggalLahir: '1989-08-22',
            jenisKelamin: 'Laki-laki',
            alamat: 'Jl. Gedong Lima No. 41, Padalarang',
            noHp: '085795112233',
            email: 'dedi.kurniawan@email.com',
            passwordHash: 'pbkdf2_sha256$100000$qG8U8njveNqKeAuW+nFB4Q==$uA9j6uvaphMtbMXsR8HX1KkDqfOoD0w7S8J1i6DK+9w=',
            simpananPokokNominal: 100000,
            metodePembayaran: 'Tunai',
            transferConfirmedLocked: false,
            transferConfirmedAt: null,
            fotoKtpUrl: buildSampleDocumentSvgDataUrl('REPUBLIK INDONESIA - KTP ELEKTRONIK', [
              'NIK           : 3217062208890009',
              'Nama          : DEDI KURNIAWAN',
              'Tempat/Tgl Lhr: CIMAHI, 22-08-1989',
              'Jenis Kelamin : LAKI-LAKI',
              'Alamat        : JL. GEDONG LIMA NO. 41'
            ]),
            fotoKtpMeta: 'Terkompresi (124 KB)',
            buktiTransferUrl: null,
            buktiTransferMeta: ''
          }
        ],
        ratSettings: {
          persentaseShu: {
            jasaModal: 25,
            jasaUsaha: 35,
            danaCadangan: 20,
            pengurus: 10,
            sosialPendidikan: 10
          },
          simpananPokokDefault: 100000,
          simpananWajibDefault: 50000,
          bungaPinjamanPersen: 1.5,
          skemaBunga: 'Flat',
          toleransiHariMandet: 3,
          totalShuKoperasiTahunIni: 12000000
        },
        members: [
          {
            id: 'mem-001',
            nomorAnggota: 'KMP-0001',
            nik: '3217061204880001',
            namaLengkap: 'Ahmad Fauzi',
            tempatLahir: 'Bandung',
            tanggalLahir: '1988-04-12',
            jenisKelamin: 'Laki-laki',
            alamat: 'Jl. Raya Padalarang No. 18, Bandung Barat',
            noHp: '081234567801',
            tanggalBergabung: '2024-01-15',
            statusKeanggotaan: 'Aktif',
            tanggalKeluar: null,
            alasanKeluar: null,
            email: 'ahmad.fauzi@email.com',
            passwordHash: 'pbkdf2_sha256$100000$jLWo254YGdK5YIfpyOfpOg==$0SQSkGE6dc7q34oilxc5QobAAQBvofhSn/hZG3kQQGU=',
            passwordResetHistory: [],
            saldoPokok: 100000,
            saldoWajib: 1200000,
            saldoSukarela: 850000,
            totalBelanjaSejakAwal: 6450000,
            belanjaPeriodeShuIni: 2350000,
            mutasiSimpanan: [
              { id: 'MUT-001', tanggal: '2024-01-15', jenis: 'Pokok', tipe: 'tambah', nominal: 100000, metode: 'Tunai', catatan: 'Simpanan Pokok Awal', petugas: 'KopdesPadalarang' },
              { id: 'MUT-002', tanggal: '2026-10-05', jenis: 'Wajib', tipe: 'tambah', nominal: 50000, metode: 'Non-Tunai (Transfer)', catatan: 'Simpanan Wajib Oktober', petugas: 'KopdesPadalarang' },
              { id: 'MUT-003', tanggal: '2026-11-02', jenis: 'Sukarela', tipe: 'tambah', nominal: 350000, metode: 'Tunai', catatan: 'Tabungan Sukarela', petugas: 'KopdesPadalarang' }
            ],
            loans: [
              {
                id: 'PINJ-2026-01',
                tanggalCair: '2026-09-01',
                pokokPinjaman: 3000000,
                tenor: 6,
                bungaPersen: 1.5,
                skemaBunga: 'Flat',
                installments: [
                  { nomor: 1, jatuhTempo: '2026-10-01', nominal: 545000, status: 'Lunas', tanggalBayar: '2026-09-29', metodeBayar: 'Tunai' },
                  { nomor: 2, jatuhTempo: '2026-11-01', nominal: 545000, status: 'Lunas', tanggalBayar: '2026-10-30', metodeBayar: 'Non-Tunai' },
                  { nomor: 3, jatuhTempo: dueSoonStr, nominal: 545000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null },
                  { nomor: 4, jatuhTempo: addDaysToIso(todayStr, 32), nominal: 545000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null },
                  { nomor: 5, jatuhTempo: addDaysToIso(todayStr, 62), nominal: 545000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null },
                  { nomor: 6, jatuhTempo: addDaysToIso(todayStr, 92), nominal: 545000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null }
                ]
              }
            ]
          },
          {
            id: 'mem-002',
            nomorAnggota: 'KMP-0002',
            nik: '3217065509910002',
            namaLengkap: 'Siti Aminah',
            tempatLahir: 'Cimahi',
            tanggalLahir: '1991-09-15',
            jenisKelamin: 'Perempuan',
            alamat: 'Kp. Sukamaju RT 03/RW 04, Padalarang',
            noHp: '081234567802',
            tanggalBergabung: '2024-03-10',
            statusKeanggotaan: 'Aktif',
            tanggalKeluar: null,
            alasanKeluar: null,
            email: 'siti.aminah@email.com',
            passwordHash: 'pbkdf2_sha256$100000$c2+5Z6l4RfnU6vT6+sV7zw==$OUCfcoSlaZKYUoYH9AGUPUA9qY1WhjotgNLCgPxlwJc=',
            passwordResetHistory: [],
            saldoPokok: 100000,
            saldoWajib: 1050000,
            saldoSukarela: 400000,
            totalBelanjaSejakAwal: 4800000,
            belanjaPeriodeShuIni: 1900000,
            mutasiSimpanan: [
              { id: 'MUT-101', tanggal: '2024-03-10', jenis: 'Pokok', tipe: 'tambah', nominal: 100000, metode: 'Tunai', catatan: 'Simpanan Pokok Awal', petugas: 'KopdesPadalarang' },
              { id: 'MUT-102', tanggal: '2026-10-10', jenis: 'Wajib', tipe: 'tambah', nominal: 50000, metode: 'Tunai', catatan: 'Simpanan Wajib Bulanan', petugas: 'KopdesPadalarang' }
            ],
            loans: [
              {
                id: 'PINJ-2026-02',
                tanggalCair: '2026-08-15',
                pokokPinjaman: 2400000,
                tenor: 4,
                bungaPersen: 1.5,
                skemaBunga: 'Flat',
                installments: [
                  { nomor: 1, jatuhTempo: '2026-09-15', nominal: 636000, status: 'Lunas', tanggalBayar: '2026-09-14', metodeBayar: 'Tunai' },
                  { nomor: 2, jatuhTempo: mandetDueStr, nominal: 636000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null },
                  { nomor: 3, jatuhTempo: inToleranceStr, nominal: 636000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null },
                  { nomor: 4, jatuhTempo: addDaysToIso(todayStr, 25), nominal: 636000, status: 'Belum Bayar', tanggalBayar: null, metodeBayar: null }
                ]
              }
            ]
          },
          {
            id: 'mem-003',
            nomorAnggota: 'KMP-0003',
            nik: '3217060807820003',
            namaLengkap: 'Budi Santoso',
            tempatLahir: 'Garut',
            tanggalLahir: '1982-07-08',
            jenisKelamin: 'Laki-laki',
            alamat: 'Perum Bumi Parahyangan Blok C-12, Padalarang',
            noHp: '081234567803',
            tanggalBergabung: '2023-06-20',
            statusKeanggotaan: 'Keluar / Non-Aktif',
            tanggalKeluar: '2026-05-15',
            alasanKeluar: 'Pindah domisili keluar kota',
            email: 'budi.santoso@email.com',
            passwordHash: 'pbkdf2_sha256$100000$5SwK8L4FW4JayvZLrzVKow==$Vb9CpgqbGHlOjkRSVXhtgp4kJrM/9qPX2gTx0CT3H0c=',
            passwordResetHistory: [],
            saldoPokok: 100000,
            saldoWajib: 900000,
            saldoSukarela: 0,
            totalBelanjaSejakAwal: 3150000,
            belanjaPeriodeShuIni: 450000,
            mutasiSimpanan: [
              { id: 'MUT-201', tanggal: '2023-06-20', jenis: 'Pokok', tipe: 'tambah', nominal: 100000, metode: 'Tunai', catatan: 'Simpanan Pokok', petugas: 'KopdesPadalarang' }
            ],
            loans: []
          }
        ],
        products: [
          { id: 'PRD-01', barcode: '8991001001', nama: 'Beras Premium Merah Putih 5kg', hpp: 64000, hargaJual: 72000, stok: 24, batasStokMinimum: 8 },
          { id: 'PRD-02', barcode: '8991001002', nama: 'Minyak Goreng Sawit 2L', hpp: 31000, hargaJual: 35500, stok: 5, batasStokMinimum: 6 },
          { id: 'PRD-03', barcode: '8991001003', nama: 'Gula Pasir Putih 1kg', hpp: 15000, hargaJual: 17500, stok: 18, batasStokMinimum: 10 },
          { id: 'PRD-04', barcode: '8991001004', nama: 'Telur Ayam Negeri 1kg', hpp: 25000, hargaJual: 28500, stok: 4, batasStokMinimum: 5 },
          { id: 'PRD-05', barcode: '8991001005', nama: 'Kopi Bubuk Robusta 250g', hpp: 18000, hargaJual: 22000, stok: 15, batasStokMinimum: 5 }
        ],
        stockMovements: [
          { id: 'STK-INIT-1', tanggal: todayStr + ' 08:00', barcode: '8991001001', namaProduk: 'Beras Premium Merah Putih 5kg', tipe: 'Restok / Stok Masuk', qtyDelta: 24, stokAkhir: 24, catatan: 'Stok awal pembukaan toko', petugas: 'Sistem' }
        ],
        kasirSessions: [],
        transactions: [],
        operationalExpenses: [
          {
            id: 'OPR-2026-001',
            tanggal: todayStr,
            waktu: todayStr + ' 09:15',
            kategori: 'Operasional Harian',
            keterangan: 'Plastik kemasan, kertas struk thermal & galon air toko',
            nominal: 85000,
            petugas: 'KopdesPadalarang'
          },
          {
            id: 'OPR-2026-002',
            tanggal: todayStr,
            waktu: todayStr + ' 10:30',
            kategori: 'Operasional Bulanan',
            keterangan: 'Token listrik & paket internet kasir koperasi',
            nominal: 250000,
            petugas: 'KopdesPadalarang'
          },
          {
            id: 'OPR-2026-003',
            tanggal: todayStr,
            waktu: todayStr + ' 11:15',
            kategori: 'Keperluan Modal',
            keterangan: 'Penambahan modal barang dagangan pokok sembako gerai',
            nominal: 1500000,
            petugas: 'KopdesPadalarang'
          },
          {
            id: 'OPR-2026-004',
            tanggal: todayStr,
            waktu: todayStr + ' 13:00',
            kategori: 'Pengembangan Koperasi',
            keterangan: 'Pengadaan rak display tambahan & pelatihan pengurus/anggota',
            nominal: 950000,
            petugas: 'KopdesPadalarang'
          }
        ],
        fraudReviewStatuses: {},
        fraudManualFlags: [],
        treasuryAudits: []
      };
    }

    function loadAppState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return createInitialData();
        const parsed = JSON.parse(raw);
        const validated = normalizeAndValidateAppState(parsed, createInitialData());
        return validated.valid ? validated.state : createInitialData();
      } catch (e) {
        return createInitialData();
      }
    }

    let appState = loadAppState();

    function saveAppState() {
      appState.meta.lastSavedAt = new Date().toISOString();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
      } catch (e) {
        console.warn('Gagal menyimpan state:', e);
      }
      updateStatusIndicators();
      scheduleCloudSync();
    }

    const IDLE_TIMEOUT_STAFF_MS = 30 * 60 * 1000;  // 30 menit untuk Kasir, Manajer, Pengurus
    const IDLE_TIMEOUT_MEMBER_MS = 60 * 60 * 1000; // 60 menit untuk Anggota
    let idleCheckInterval = null;

    function loadAuthSession() {
      try {
        localStorage.removeItem(AUTH_SESSION_KEY);
        const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.role) return null;

        const maxIdle = parsed.role === 'anggota' ? IDLE_TIMEOUT_MEMBER_MS : IDLE_TIMEOUT_STAFF_MS;
        if (parsed.lastActivityAt && (Date.now() - Number(parsed.lastActivityAt)) > maxIdle) {
          sessionStorage.removeItem(AUTH_SESSION_KEY);
          return null;
        }
        return parsed;
      } catch (e) {
        return null;
      }
    }

    let authSession = loadAuthSession();

    function saveAuthSession() {
      try {
        localStorage.removeItem(AUTH_SESSION_KEY);
        if (authSession) {
          authSession.lastActivityAt = Date.now();
          sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(authSession));
        } else {
          sessionStorage.removeItem(AUTH_SESSION_KEY);
        }
      } catch (e) {}
    }

    function touchAuthActivity() {
      if (!authSession) return;
      const now = Date.now();
      if (!authSession.lastActivityAt || (now - Number(authSession.lastActivityAt)) > 15000) {
        authSession.lastActivityAt = now;
        try {
          sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(authSession));
        } catch (e) {}
      }
    }

    function startSessionIdleWatcher() {
      ['click', 'keydown', 'mousemove', 'touchstart'].forEach((evt) => {
        window.addEventListener(evt, touchAuthActivity, { passive: true });
      });

      clearInterval(idleCheckInterval);
      idleCheckInterval = setInterval(() => {
        if (!authSession) return;
        const maxIdle = authSession.role === 'anggota' ? IDLE_TIMEOUT_MEMBER_MS : IDLE_TIMEOUT_STAFF_MS;
        if (authSession.lastActivityAt && (Date.now() - Number(authSession.lastActivityAt)) > maxIdle) {
          logoutUser('Sesi berakhir otomatis karena tidak ada aktivitas (demi keamanan).');
        }
      }, 30000);
    }

    let pengurusActiveTab = 'anggota';
    let manajerActiveTab = 'kasir';
    let manajerOutgoingDateFilter = '';
    let memberSearchQuery = '';
    let memberStatusFilter = 'Semua';
    let accountSearchQuery = '';
    let accountStatusFilter = 'Semua';
    let fraudSeverityFilter = 'Semua';
    let fraudReviewFilter = 'Semua';
    let memberSelfPasswordMode = false;
    let loanSearchQuery = '';
    let loanStatusFilter = 'Semua';
    let expandedLoanMembers = {};
    let qaChecklistDone = {};

    let posCart = [];
    let posBuyerMode = 'NON_ANGGOTA';
    let posSelectedBuyerId = '';
    let posProductSearchQuery = '';
    let posBarcodeInput = '';
    let posLastScannedInfo = '';
    let posAutoFocusBarcode = true;
    let posMemberSearchQuery = '';
    let posPaymentMethod = 'Tunai';
    let posCashReceived = '';
    let showCashNumpad = true;
    let lastReceiptData = null;
    let productFilterLowStockOnly = false;
    let shiftHistoryFilterDate = '';
    let shiftHistoryFilterShift = 'Semua';
    let shiftHistoryFilterKasir = '';

    try {
      qaChecklistDone = JSON.parse(localStorage.getItem('kmp_qa_checklist_v1') || '{}');
    } catch (e) {}

    function toggleQaChecklistItem(idx) {
      qaChecklistDone[idx] = !qaChecklistDone[idx];
      try {
        localStorage.setItem('kmp_qa_checklist_v1', JSON.stringify(qaChecklistDone));
      } catch (e) {}
      renderApp();
    }

    function resetQaChecklist() {
      qaChecklistDone = {};
      try {
        localStorage.removeItem('kmp_qa_checklist_v1');
      } catch (e) {}
      showToast('Progres checklist pengujian berhasil di-reset.', 'info');
      renderApp();
    }

    let authViewMode = 'login';
    let currentPendingRegistrationId = null;

    function createEmptyRegistrationDraft() {
      return {
        nik: '',
        namaLengkap: '',
        tempatLahir: '',
        tanggalLahir: '',
        jenisKelamin: 'Laki-laki',
        alamat: '',
        noHp: '',
        email: '',
        metodePembayaran: 'Non-Tunai (Transfer)',
        transferConfirmedLocked: false
      };
    }

    function loadRegistrationDraft() {
      const base = createEmptyRegistrationDraft();
      try {
        localStorage.removeItem(REG_DRAFT_KEY);
        const raw = sessionStorage.getItem(REG_DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            ...base,
            nik: sanitizeNikInput(parsed.nik || ''),
            namaLengkap: String(parsed.namaLengkap || ''),
            tempatLahir: String(parsed.tempatLahir || ''),
            tanggalLahir: String(parsed.tanggalLahir || ''),
            jenisKelamin: parsed.jenisKelamin === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
            alamat: String(parsed.alamat || ''),
            noHp: String(parsed.noHp || ''),
            email: String(parsed.email || ''),
            metodePembayaran: parsed.metodePembayaran || 'Non-Tunai (Transfer)',
            transferConfirmedLocked: Boolean(parsed.transferConfirmedLocked)
          };
        }
      } catch (e) {}
      return base;
    }

    let registrationDraft = loadRegistrationDraft();

    function saveRegistrationDraft() {
      try {
        localStorage.removeItem(REG_DRAFT_KEY);
        const { password, ...safeDraft } = registrationDraft;
        sessionStorage.setItem(REG_DRAFT_KEY, JSON.stringify(safeDraft));
      } catch (e) {}
    }

    function captureRegistrationInputsToDraft() {
      const nikEl = document.getElementById('reg-nik');
      const namaEl = document.getElementById('reg-nama');
      const tempatEl = document.getElementById('reg-tempat');
      const tglEl = document.getElementById('reg-tgl-lahir');
      const jkEl = document.getElementById('reg-jk');
      const hpEl = document.getElementById('reg-hp');
      const emailEl = document.getElementById('reg-email');
      const alamatEl = document.getElementById('reg-alamat');

      if (nikEl) registrationDraft.nik = sanitizeNikInput(nikEl.value);
      if (namaEl) registrationDraft.namaLengkap = namaEl.value;
      if (tempatEl) registrationDraft.tempatLahir = tempatEl.value;
      if (tglEl) registrationDraft.tanggalLahir = tglEl.value;
      if (jkEl) registrationDraft.jenisKelamin = jkEl.value;
      if (hpEl) registrationDraft.noHp = hpEl.value;
      if (emailEl) registrationDraft.email = emailEl.value;
      if (alamatEl) registrationDraft.alamat = alamatEl.value;

      saveRegistrationDraft();
    }

    function updateRegDraftField(field, value) {
      if (field === 'password') return;
      if (field === 'nik') {
        registrationDraft.nik = sanitizeNikInput(value);
      } else if (field in registrationDraft) {
        registrationDraft[field] = value;
      }
      saveRegistrationDraft();
    }

    function clearRegistrationDraft() {
      registrationDraft = createEmptyRegistrationDraft();
      try {
        sessionStorage.removeItem(REG_DRAFT_KEY);
        localStorage.removeItem(REG_DRAFT_KEY);
      } catch (e) {}
    }

    function selectRegPaymentMethod(method) {
      captureRegistrationInputsToDraft();
      registrationDraft.metodePembayaran = method;
      if (method === 'Tunai') {
        registrationDraft.transferConfirmedLocked = false;
      }
      saveRegistrationDraft();
      renderApp();
    }

    function escapeHtml(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function togglePasswordVisibility(inputId, btnEl) {
      const input = document.getElementById(inputId);
      if (!input) return;
      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';

      if (btnEl) {
        btnEl.setAttribute('aria-label', isHidden ? 'Sembunyikan sandi' : 'Tampilkan sandi');
        btnEl.setAttribute('title', isHidden ? 'Sembunyikan sandi' : 'Tampilkan sandi');
        btnEl.innerHTML = `<i data-lucide="${isHidden ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>`;
        if (window.lucide) lucide.createIcons();
      }
    }

    function renderPasswordInput({
      id,
      placeholder = '',
      required = false,
      minlength = null,
      value = '',
      autocomplete = '',
      inputmode = '',
      oninput = '',
      extraClasses = ''
    }) {
      return `
        <div class="relative flex items-center">
          <input
            type="password"
            id="${escapeHtml(id)}"
            ${required ? 'required' : ''}
            ${minlength ? `minlength="${minlength}"` : ''}
            ${value !== '' ? `value="${escapeHtml(value)}"` : ''}
            ${autocomplete ? `autocomplete="${escapeHtml(autocomplete)}"` : ''}
            ${inputmode ? `inputmode="${escapeHtml(inputmode)}"` : ''}
            ${oninput ? `oninput="${oninput}"` : ''}
            placeholder="${escapeHtml(placeholder)}"
            class="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 ${extraClasses}"
          />
          <button
            type="button"
            onclick="togglePasswordVisibility('${escapeHtml(id)}', this)"
            aria-label="Tampilkan sandi"
            title="Tampilkan sandi"
            class="absolute right-2.5 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <i data-lucide="eye" class="w-4 h-4"></i>
          </button>
        </div>
      `;
    }

    /**
     * Keamanan Password Anggota: Hashing PBKDF2-SHA256 + Salt & Token OTP Sementara
     */
    const PBKDF2_ITERATIONS = 100000;

    function bufferToBase64(buf) {
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      return btoa(bin);
    }

    function base64ToBytes(b64) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    }

    function timingSafeEqualStr(a, b) {
      const sa = String(a ?? '');
      const sb = String(b ?? '');
      if (sa.length !== sb.length) return false;
      let diff = 0;
      for (let i = 0; i < sa.length; i++) {
        diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
      }
      return diff === 0;
    }

    async function hashMemberPassword(plainPassword, existingSaltB64 = null) {
      const plain = String(plainPassword ?? '');
      if (!window.crypto || !window.crypto.subtle) {
        throw new Error('Browser tidak mendukung Web Crypto API untuk hashing password.');
      }
      const saltBytes = existingSaltB64
        ? base64ToBytes(existingSaltB64)
        : window.crypto.getRandomValues(new Uint8Array(16));
      const enc = new TextEncoder();
      const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        enc.encode(plain),
        { name: 'PBKDF2' },
        false,
        ['deriveBits']
      );
      const derivedBits = await window.crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: saltBytes,
          iterations: PBKDF2_ITERATIONS,
          hash: 'SHA-256'
        },
        keyMaterial,
        256
      );
      const saltB64 = bufferToBase64(saltBytes);
      const hashB64 = bufferToBase64(derivedBits);
      return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${saltB64}$${hashB64}`;
    }

    async function verifyMemberPassword(plainPassword, storedHashOrLegacy) {
      const stored = String(storedHashOrLegacy ?? '');
      if (!stored) return { valid: false, needsMigration: false };
      if (stored.startsWith('pbkdf2_sha256$')) {
        const parts = stored.split('$');
        if (parts.length !== 4) return { valid: false, needsMigration: false };
        const iterations = Number(parts[1] || PBKDF2_ITERATIONS);
        const saltBytes = base64ToBytes(parts[2]);
        const expectedHashB64 = parts[3];
        const enc = new TextEncoder();
        const keyMaterial = await window.crypto.subtle.importKey(
          'raw',
          enc.encode(String(plainPassword ?? '')),
          { name: 'PBKDF2' },
          false,
          ['deriveBits']
        );
        const derivedBits = await window.crypto.subtle.deriveBits(
          {
            name: 'PBKDF2',
            salt: saltBytes,
            iterations,
            hash: 'SHA-256'
          },
          keyMaterial,
          256
        );
        const actualHashB64 = bufferToBase64(derivedBits);
        return {
          valid: timingSafeEqualStr(actualHashB64, expectedHashB64),
          needsMigration: iterations < PBKDF2_ITERATIONS
        };
      }
      // Migrasi otomatis bila masih ada data lama berbentuk plaintext
      const matchLegacy = timingSafeEqualStr(String(plainPassword ?? ''), stored);
      return { valid: matchLegacy, needsMigration: matchLegacy };
    }

    async function migrateLegacyPlaintextPasswordsInState() {
      if (!appState || !window.crypto || !window.crypto.subtle) return;
      let changed = false;

      for (const m of (appState.members || [])) {
        if (m.password && !String(m.password).startsWith('pbkdf2_sha256$')) {
          m.passwordHash = await hashMemberPassword(m.password);
          delete m.password;
          changed = true;
        } else if (m.password && String(m.password).startsWith('pbkdf2_sha256$')) {
          m.passwordHash = m.password;
          delete m.password;
          changed = true;
        }
      }

      for (const r of (appState.pendingRegistrations || [])) {
        if (r.password && !String(r.password).startsWith('pbkdf2_sha256$')) {
          r.passwordHash = await hashMemberPassword(r.password);
          delete r.password;
          changed = true;
        } else if (r.password && String(r.password).startsWith('pbkdf2_sha256$')) {
          r.passwordHash = r.password;
          delete r.password;
          changed = true;
        }
      }

      if (changed) {
        saveAppState();
      }
    }

    function generateOtpResetToken() {
      const arr = new Uint32Array(1);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
      } else {
        arr[0] = Math.floor(Math.random() * 900000) + 100000;
      }
      const otp = String(100000 + (arr[0] % 900000));
      const expiresAt = Date.now() + 15 * 60 * 1000; // Berlaku 15 menit
      return { otp, expiresAt };
    }

    function getActiveResetTokenInfo(member) {
      const tok = member?.resetToken;
      if (!tok || !tok.otpHash || !tok.expiresAt) return null;
      if (Date.now() > Number(tok.expiresAt)) return null;
      return tok;
    }


    function formatRupiah(amount) {
      const num = Math.round(Number(amount || 0));
      const sign = num < 0 ? '-' : '';
      return `${sign}Rp ${Math.abs(num).toLocaleString('id-ID')}`;
    }

    function formatThousandsDots(val) {
      const digits = String(val ?? '').replace(/\D/g, '');
      if (!digits) return '';
      return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    }

    function sanitizeNikInput(val) {
      return String(val ?? '').replace(/\D/g, '').slice(0, 16);
    }

    function normalizeWaPhone(phone) {
      const digits = String(phone || '').replace(/\D/g, '');
      if (!digits) return '6281200000000';
      if (digits.startsWith('0')) return '62' + digits.slice(1);
      if (digits.startsWith('62')) return digits;
      return '62' + digits;
    }

    function copyPlainText(text, label = 'Teks') {
      try {
        const ta = document.createElement('textarea');
        ta.value = String(text ?? '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        showToast(`${label} berhasil disalin ke clipboard.`, 'success');
      } catch (e) {
        showToast(`Gagal menyalin ${label}.`, 'error');
      }
    }

    function showToast(message, type = 'info') {
      const container = document.getElementById('toast-container');
      if (!container) return;
      const colorMap = {
        success: 'bg-emerald-800 text-white border-emerald-700',
        error: 'bg-merah-800 text-white border-merah-700',
        warning: 'bg-amber-600 text-white border-amber-500',
        info: 'bg-slate-900 text-white border-slate-800'
      };
      const el = document.createElement('div');
      el.className = `pointer-events-auto px-4 py-3 rounded-2xl border shadow-xl text-xs font-bold transition-all ${colorMap[type] || colorMap.info}`;
      el.textContent = message;
      container.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 250);
      }, 3600);
    }

    let currentModalClosable = true;

    function openModal(innerHtml, options = {}) {
      const backdrop = document.getElementById('modal-backdrop');
      const box = document.getElementById('modal-box');
      if (!backdrop || !box) return;
      currentModalClosable = options.closable !== false;
      box.className = `bg-white rounded-3xl shadow-2xl border border-slate-200 w-full ${options.maxWidth || 'max-w-xl'} max-h-[90vh] overflow-y-auto overflow-x-hidden my-auto`;
      box.innerHTML = innerHtml;
      backdrop.classList.remove('hidden');
      backdrop.classList.add('flex');
      if (window.lucide) lucide.createIcons();
      if (authSession && (
        authSession.role === 'kasir' ||
        (authSession.role === 'manajer' && manajerActiveTab === 'kasir') ||
        (authSession.role === 'pengurus' && pengurusActiveTab === 'kasir')
      )) {
        focusBarcodeScannerInput();
      }
    }

    function closeModal(force = false) {
      if (!force && !currentModalClosable) return;
      const backdrop = document.getElementById('modal-backdrop');
      const box = document.getElementById('modal-box');
      if (!backdrop || !box) return;
      backdrop.classList.add('hidden');
      backdrop.classList.remove('flex');
      box.innerHTML = '';
      if (typeof focusBarcodeScannerInput === 'function') {
        focusBarcodeScannerInput();
      }
    }

    function updateStatusIndicators() {
      const badge = document.getElementById('connection-badge');
      const syncInfo = document.getElementById('storage-sync-info');
      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (badge) {
        if (!isOnline) {
          badge.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold bg-amber-50 text-amber-800 border border-amber-200';
          badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span> Offline Mode &bull; Tersimpan Lokal';
        } else if (cloudSyncStatus === 'error') {
          badge.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold bg-merah-50 text-merah-800 border border-merah-200';
          badge.title = cloudLastError;
          badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-merah-600"></span> Cloud Error (${escapeHtml(cloudLastError || 'Cek Tabel/RLS')})`;
        } else if (cloudSyncStatus === 'synced') {
          badge.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold bg-emerald-50 text-emerald-800 border border-emerald-200';
          badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span> Online &bull; Cloud Aktif (v${cloudSyncVersion})`;
        } else {
          badge.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold bg-blue-50 text-blue-800 border border-blue-200';
          badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-blue-500"></span> Menghubungkan Cloud...';
        }
      }
      if (syncInfo && appState?.meta?.lastSavedAt) {
        const dt = new Date(appState.meta.lastSavedAt);
        syncInfo.textContent = `Sinkron terakhir: ${dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
      }
    }

    window.addEventListener('online', updateStatusIndicators);
    window.addEventListener('offline', updateStatusIndicators);

    let loginRoleTab = 'anggota';

    function logoutUser(reasonMsg = '') {
      authSession = null;
      saveAuthSession();
      authViewMode = 'login';
      closeModal(true);
      if (reasonMsg) {
        showToast(reasonMsg, 'warning');
      }
      renderApp();
    }

    async function handleAnggotaLogin(e) {
      e.preventDefault();
      const identifier = document.getElementById('login-anggota-id').value.trim();
      const password = document.getElementById('login-anggota-pass').value;
      const member = appState.members.find(
        (m) => m.nik === identifier || m.nomorAnggota.toLowerCase() === identifier.toLowerCase() || m.email.toLowerCase() === identifier.toLowerCase()
      );
      if (!member) {
        const pending = (appState.pendingRegistrations || []).find(
          (r) => r.nik === identifier || r.email.toLowerCase() === identifier.toLowerCase()
        );
        if (pending) {
          currentPendingRegistrationId = pending.id;
          authViewMode = 'pending-status';
          showToast('Pendaftaran Anda ditemukan dan sedang dalam proses verifikasi Pengurus.', 'info');
          renderApp();
          return;
        }
        showToast('NIK / Nomor Anggota / Email atau Kata Sandi salah.', 'error');
        return;
      }

      const storedCredential = member.passwordHash || member.password || '';
      const check = await verifyMemberPassword(password, storedCredential);
      if (!check.valid) {
        showToast('NIK / Nomor Anggota / Email atau Kata Sandi salah.', 'error');
        return;
      }

      if (check.needsMigration || member.password) {
        member.passwordHash = await hashMemberPassword(password);
        delete member.password;
        saveAppState();
      }

      authSession = {
        role: 'anggota',
        memberId: member.id,
        nama: member.namaLengkap,
        username: member.nomorAnggota
      };
      saveAuthSession();
      showToast(`Selamat datang, ${member.namaLengkap}!`, 'success');
      renderApp();
    }

    async function handleMemberOtpResetSubmit(e) {
      e.preventDefault();
      const identifier = document.getElementById('otp-reset-id').value.trim();
      const otpInput = document.getElementById('otp-reset-code').value.trim();
      const newPass = document.getElementById('otp-reset-newpass').value;
      const confirmPass = document.getElementById('otp-reset-confirmpass').value;

      if (newPass.length < 8) {
        showToast('Kata sandi baru minimal 8 karakter.', 'error');
        return;
      }
      if (newPass !== confirmPass) {
        showToast('Konfirmasi kata sandi baru tidak cocok.', 'error');
        return;
      }

      const member = appState.members.find(
        (m) => m.nik === identifier || m.nomorAnggota.toLowerCase() === identifier.toLowerCase() || m.email.toLowerCase() === identifier.toLowerCase()
      );
      if (!member || !member.resetToken) {
        showToast('Kode OTP tidak ditemukan atau tidak valid untuk akun ini.', 'error');
        return;
      }
      if (Date.now() > Number(member.resetToken.expiresAt || 0)) {
        delete member.resetToken;
        saveAppState();
        showToast('Kode OTP sudah kedaluwarsa. Minta Pengurus menerbitkan OTP baru.', 'error');
        return;
      }

      const otpCheck = await verifyMemberPassword(otpInput, member.resetToken.otpHash);
      if (!otpCheck.valid) {
        member.resetToken.attempts = Number(member.resetToken.attempts || 0) + 1;
        if (member.resetToken.attempts >= 5) {
          delete member.resetToken;
          saveAppState();
          showToast('Terlalu banyak percobaan OTP salah. Token dibatalkan demi keamanan.', 'error');
          return;
        }
        saveAppState();
        showToast(`Kode OTP salah (Sisa percobaan: ${5 - member.resetToken.attempts}x).`, 'error');
        return;
      }

      member.passwordHash = await hashMemberPassword(newPass);
      delete member.password;
      delete member.resetToken;
      if (!Array.isArray(member.passwordResetHistory)) member.passwordResetHistory = [];
      member.passwordResetHistory.unshift({
        waktu: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
        petugas: 'Mandiri via OTP Anggota'
      });

      saveAppState();
      authViewMode = 'login';
      showToast('Kata sandi berhasil diperbarui! Silakan login dengan kata sandi baru Anda.', 'success');
      renderApp();
    }

    async function verifyStaffViaServer(role, username, secret) {
      if (!supabaseClient) {
        showToast('Koneksi server Supabase belum aktif.', 'error');
        return null;
      }
      const { data, error } = await supabaseClient.rpc('verify_staff_login', {
        p_role: role,
        p_username: username,
        p_secret: secret
      });
      if (error) {
        showToast(`Gagal verifikasi server: ${error.message}`, 'error');
        return null;
      }
      if (!data || !data.ok) {
        showToast(data?.message || 'Kredensial tidak valid.', 'error');
        return null;
      }
      return data;
    }

    async function handleKasirLogin(e) {
      e.preventDefault();
      const pin = document.getElementById('login-kasir-pin').value.trim();
      const namaKasir = document.getElementById('login-kasir-name').value.trim() || 'Kasir Bertugas';
      const res = await verifyStaffViaServer('kasir', 'KasirPOS', pin);
      if (!res) return;

      authSession = {
        role: 'kasir',
        nama: namaKasir,
        username: res.username || 'KasirPOS',
        staffToken: res.session_token || ''
      };
      saveAuthSession();
      showToast(`Login Kasir berhasil (${namaKasir}).`, 'success');
      renderApp();
      if (!getActiveKasirSession()) {
        openStartKasirShiftModal();
      }
    }

    async function handleManajerLogin(e) {
      e.preventDefault();
      const user = document.getElementById('login-manajer-user').value.trim();
      const pass = document.getElementById('login-manajer-pass').value;
      const res = await verifyStaffViaServer('manajer', user, pass);
      if (!res) return;

      authSession = {
        role: 'manajer',
        username: res.username,
        nama: res.nama,
        staffToken: res.session_token || ''
      };
      saveAuthSession();
      showToast('Login Manajer Gerai berhasil.', 'success');
      renderApp();
    }

    async function handlePengurusLogin(e) {
      e.preventDefault();
      const user = document.getElementById('login-pengurus-user').value.trim();
      const pass = document.getElementById('login-pengurus-pass').value;
      const res = await verifyStaffViaServer('pengurus', user, pass);
      if (!res) return;

      authSession = {
        role: 'pengurus',
        username: res.username,
        nama: res.nama,
        staffToken: res.session_token || ''
      };
      saveAuthSession();
      showToast('Login Pengurus Koperasi berhasil.', 'success');
      renderApp();
    }

    async function handleUpdateStaffSecret(e) {
      e.preventDefault();
      const targetRole = document.getElementById('staff-sec-role').value;
      const newUsername = document.getElementById('staff-sec-username').value.trim();
      const currentSecret = document.getElementById('staff-sec-current').value;
      const newSecret = document.getElementById('staff-sec-new').value;

      if (!supabaseClient) {
        showToast('Koneksi Supabase belum aktif.', 'error');
        return;
      }
      if (!newSecret || newSecret.length < 4) {
        showToast('Kata sandi / PIN baru minimal 4 karakter.', 'error');
        return;
      }

      const { data, error } = await supabaseClient.rpc('update_staff_credential', {
        p_pengurus_username: authSession?.username || '',
        p_pengurus_secret: currentSecret,
        p_target_role: targetRole,
        p_new_username: newUsername,
        p_new_secret: newSecret
      });

      if (error) {
        showToast(`Gagal memperbarui kredensial: ${error.message}`, 'error');
        return;
      }
      if (!data || !data.ok) {
        showToast(data?.message || 'Gagal memperbarui kredensial.', 'error');
        return;
      }

      if (targetRole === 'pengurus' && newUsername && authSession?.role === 'pengurus') {
        authSession.username = newUsername;
        saveAuthSession();
      }
      document.getElementById('staff-sec-current').value = '';
      document.getElementById('staff-sec-new').value = '';
      showToast(`Kredensial peran ${targetRole.toUpperCase()} berhasil diperbarui di server!`, 'success');
    }

    async function handleSelfRegistrationSubmit(e) {
      e.preventDefault();
      captureRegistrationInputsToDraft();
      const nik = sanitizeNikInput(registrationDraft.nik);
      const namaLengkap = String(registrationDraft.namaLengkap || '').trim();
      const tempatLahir = String(registrationDraft.tempatLahir || '').trim();
      const tanggalLahir = String(registrationDraft.tanggalLahir || '').trim();
      const jenisKelamin = registrationDraft.jenisKelamin || 'Laki-laki';
      const alamat = String(registrationDraft.alamat || '').trim();
      const noHp = String(registrationDraft.noHp || '').trim();
      const email = String(registrationDraft.email || '').trim();
      const passwordInputEl = document.getElementById('reg-password');
      const password = String(passwordInputEl?.value || '');

      if (nik.length !== 16) {
        showToast('NIK wajib tepat 16 digit angka.', 'error');
        return;
      }
      if (password.length < 8) {
        showToast('Kata sandi minimal 8 karakter demi keamanan akun.', 'error');
        return;
      }
      if (appState.members.some((m) => m.nik === nik)) {
        showToast('NIK ini sudah terdaftar sebagai anggota aktif/non-aktif.', 'error');
        return;
      }

      const passwordHash = await hashMemberPassword(password);
      if (passwordInputEl) passwordInputEl.value = '';
      const newId = 'REG-' + Date.now();
      const record = {
        id: newId,
        submittedAt: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
        status: 'Menunggu Persetujuan',
        isResubmission: false,
        previousRejectionReason: '',
        resubmissionHistory: [],
        nik,
        namaLengkap,
        tempatLahir,
        tanggalLahir,
        jenisKelamin,
        alamat,
        noHp,
        email,
        passwordHash,
        simpananPokokNominal: Number(appState.ratSettings.simpananPokokDefault || 100000),
        metodePembayaran: registrationDraft.metodePembayaran || 'Tunai',
        transferConfirmedLocked: registrationDraft.metodePembayaran === 'Non-Tunai (Transfer)',
        transferConfirmedAt: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
        fotoKtpUrl: buildSampleDocumentSvgDataUrl('KTP PENDAFTAR BARU', [
          `NIK   : ${nik}`,
          `Nama  : ${namaLengkap.toUpperCase()}`,
          `Alamat: ${alamat.toUpperCase()}`
        ]),
        fotoKtpMeta: 'Terverifikasi Sistem',
        buktiTransferUrl: null,
        buktiTransferMeta: ''
      };

      appState.pendingRegistrations.unshift(record);
      saveAppState();
      clearRegistrationDraft();
      currentPendingRegistrationId = newId;
      authViewMode = 'pending-status';
      showToast('Pendaftaran anggota berhasil dikirim ke Pengurus!', 'success');
      renderApp();
    }

    function renderLoginView() {
      if (authViewMode === 'register') {
        const draft = registrationDraft || createEmptyRegistrationDraft();
        return `
          <div class="max-w-2xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5 text-xs">
            <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 class="text-lg font-extrabold text-slate-900">Pendaftaran Anggota Baru Mandiri</h2>
                <p class="text-slate-500">Isi identitas sesuai e-KTP untuk diajukan verifikasi ke Pengurus Koperasi.</p>
              </div>
              <button type="button" onclick="authViewMode = 'login'; renderApp();" class="px-3.5 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                Kembali Login
              </button>
            </div>

            <form onsubmit="handleSelfRegistrationSubmit(event)" class="space-y-3.5">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-bold mb-1">NIK (16 Digit) *</label>
                  <input type="text" id="reg-nik" maxlength="16" required value="${escapeHtml(draft.nik)}" oninput="updateRegDraftField('nik', this.value); this.value = registrationDraft.nik;" placeholder="16 digit NIK e-KTP" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Nama Lengkap *</label>
                  <input type="text" id="reg-nama" required value="${escapeHtml(draft.namaLengkap)}" oninput="updateRegDraftField('namaLengkap', this.value)" placeholder="Nama sesuai KTP" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Tempat Lahir *</label>
                  <input type="text" id="reg-tempat" required value="${escapeHtml(draft.tempatLahir)}" oninput="updateRegDraftField('tempatLahir', this.value)" placeholder="Kota/Kabupaten" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Tanggal Lahir *</label>
                  <input type="date" id="reg-tgl-lahir" required value="${escapeHtml(draft.tanggalLahir)}" oninput="updateRegDraftField('tanggalLahir', this.value)" onchange="updateRegDraftField('tanggalLahir', this.value)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Jenis Kelamin *</label>
                  <select id="reg-jk" onchange="updateRegDraftField('jenisKelamin', this.value)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white">
                    <option value="Laki-laki" ${draft.jenisKelamin === 'Laki-laki' ? 'selected' : ''}>Laki-laki</option>
                    <option value="Perempuan" ${draft.jenisKelamin === 'Perempuan' ? 'selected' : ''}>Perempuan</option>
                  </select>
                </div>
                <div>
                  <label class="block font-bold mb-1">Nomor HP / WhatsApp *</label>
                  <input type="tel" id="reg-hp" required value="${escapeHtml(draft.noHp)}" oninput="updateRegDraftField('noHp', this.value)" placeholder="08xxxxxxxxxx" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Email Aktif *</label>
                  <input type="email" id="reg-email" required value="${escapeHtml(draft.email)}" oninput="updateRegDraftField('email', this.value)" placeholder="nama@email.com" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
                </div>
                <div>
                  <label class="block font-bold mb-1">Buat Kata Sandi Akun (Terenkripsi) *</label>
                  ${renderPasswordInput({ id: 'reg-password', minlength: 8, required: true, autocomplete: 'new-password', placeholder: 'Minimal 8 karakter' })}
                </div>
              </div>
              <div>
                <label class="block font-bold mb-1">Alamat Domisili Lengkap *</label>
                <textarea id="reg-alamat" rows="2" required oninput="updateRegDraftField('alamat', this.value)" placeholder="Jalan, RT/RW, Desa/Kelurahan, Kecamatan" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300">${escapeHtml(draft.alamat)}</textarea>
              </div>
              <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div class="font-bold text-slate-800">Metode Setoran Simpanan Pokok (${formatRupiah(appState.ratSettings.simpananPokokDefault)}):</div>
                <div class="flex flex-wrap gap-2">
                  <button type="button" onclick="selectRegPaymentMethod('Tunai')" class="px-3.5 py-2 rounded-xl border font-bold cursor-pointer ${draft.metodePembayaran === 'Tunai' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">Tunai di Gerai</button>
                  <button type="button" onclick="selectRegPaymentMethod('Non-Tunai (Transfer)')" class="px-3.5 py-2 rounded-xl border font-bold cursor-pointer ${draft.metodePembayaran !== 'Tunai' ? 'bg-merah-700 text-white border-merah-700' : 'bg-white text-slate-700 border-slate-300'}">Non-Tunai (Transfer)</button>
                </div>
                ${draft.metodePembayaran !== 'Tunai' ? `
                  <div class="text-[11px] text-slate-600 pt-1">
                    Rekening tujuan: <strong>${escapeHtml(appState.meta.rekeningKoperasi)}</strong>
                  </div>
                ` : ''}
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold text-sm cursor-pointer">
                Kirim Pengajuan Keanggotaan
              </button>
            </form>
          </div>
        `;
      }

      if (authViewMode === 'otp-reset') {
        return `
          <div class="max-w-md mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5 text-xs">
            <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 class="text-base font-extrabold text-slate-900">Aktivasi / Reset Kata Sandi via OTP</h2>
                <p class="text-slate-500">Masukkan 6 digit kode OTP sekali pakai dari Pengurus untuk membuat sandi baru.</p>
              </div>
              <button type="button" onclick="authViewMode = 'login'; renderApp();" class="px-3 py-1.5 rounded-xl border border-slate-300 font-bold cursor-pointer">
                Batal
              </button>
            </div>
            <form onsubmit="handleMemberOtpResetSubmit(event)" class="space-y-3.5">
              <div>
                <label class="block font-bold text-slate-700 mb-1">NIK / Nomor Anggota / Email *</label>
                <input type="text" id="otp-reset-id" required placeholder="Contoh: KMP-0001 atau NIK" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Kode OTP 6 Digit *</label>
                <input type="text" id="otp-reset-code" inputmode="numeric" maxlength="6" required placeholder="6 digit kode OTP" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-base font-extrabold tracking-widest" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Kata Sandi Baru (Minimal 8 Karakter) *</label>
                ${renderPasswordInput({ id: 'otp-reset-newpass', minlength: 8, required: true, placeholder: 'Masukkan kata sandi baru' })}
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Konfirmasi Kata Sandi Baru *</label>
                ${renderPasswordInput({ id: 'otp-reset-confirmpass', minlength: 8, required: true, placeholder: 'Ulangi kata sandi baru' })}
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold text-sm cursor-pointer">
                Verifikasi OTP &amp; Simpan Sandi Baru
              </button>
            </form>
          </div>
        `;
      }

      if (authViewMode === 'pending-status') {
        const reg = (appState.pendingRegistrations || []).find((r) => r.id === currentPendingRegistrationId);
        return `
          <div class="max-w-lg mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 text-center space-y-4 text-xs">
            <div class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto font-extrabold text-lg">!</div>
            <h2 class="text-lg font-extrabold text-slate-900">Status Pengajuan Keanggotaan</h2>
            ${reg ? `
              <p class="text-slate-600">Pengajuan atas nama <strong>${escapeHtml(reg.namaLengkap)}</strong> (NIK: <span class="font-mono">${escapeHtml(reg.nik)}</span>) berstatus: <strong>${escapeHtml(reg.status)}</strong>.</p>
            ` : `<p class="text-slate-600">Data pengajuan Anda telah tercatat dan menunggu verifikasi Pengurus.</p>`}
            <button type="button" onclick="authViewMode = 'login'; renderApp();" class="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">
              Kembali ke Halaman Login
            </button>
          </div>
        `;
      }

      return `
        <div class="login-shell text-xs">
          <aside class="login-brand">
            <img src="./assets/kmp-logo.svg" alt="Logo Koperasi Merah Putih" class="login-brand-logo" />
            <div class="login-brand-copy relative z-10">
              <p class="text-[10px] font-bold tracking-[0.18em] text-red-100 mb-2">KOPERASI DIGITAL</p>
              <h2 class="text-xl font-extrabold leading-snug">Melayani anggota,<br/>menguatkan desa.</h2>
              <p class="mt-3 max-w-[210px] text-xs leading-5 text-red-50/80">Layanan kasir, simpanan, pinjaman, dan pembukuan dalam satu sistem.</p>
            </div>
          </aside>
          <section class="login-form">
          <div>
            <p class="text-[11px] font-bold uppercase tracking-[0.12em] text-merah-700">Portal Resmi</p>
            <h1 class="mt-1 text-2xl font-extrabold text-slate-950">Masuk ke akun Anda</h1>
            <p class="mt-1.5 text-sm text-slate-500">Koperasi Merah Putih Padalarang</p>
          </div>

          <div class="login-role-tabs">
            ${[
              { id: 'anggota', label: 'Anggota' },
              { id: 'kasir', label: 'Kasir' },
              { id: 'manajer', label: 'Manajer' },
              { id: 'pengurus', label: 'Pengurus' }
            ].map((t) => `
              <button type="button" onclick="loginRoleTab = '${t.id}'; renderApp();"
                class="py-2.5 font-extrabold text-center cursor-pointer transition-all ${loginRoleTab === t.id ? 'bg-white text-merah-700 shadow-sm border border-slate-200' : 'text-slate-500 hover:text-slate-900'}">
                ${t.label}
              </button>
            `).join('')}
            </section>
          </div>

          ${loginRoleTab === 'anggota' ? `
            <form onsubmit="handleAnggotaLogin(event)" class="space-y-3.5">
              <div>
                <label class="block font-bold text-slate-700 mb-1">NIK / Nomor Anggota / Email</label>
                <input type="text" id="login-anggota-id" required autocomplete="off" placeholder="Masukkan NIK, No. Anggota, atau Email" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
              </div>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="font-bold text-slate-700">Kata Sandi</label>
                  <button type="button" onclick="authViewMode = 'otp-reset'; renderApp();" class="text-[11px] font-bold text-merah-700 hover:underline cursor-pointer">
                    Punya Kode OTP / Lupa Sandi?
                  </button>
                </div>
                ${renderPasswordInput({ id: 'login-anggota-pass', required: true, autocomplete: 'new-password', placeholder: 'Masukkan kata sandi' })}
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold text-sm cursor-pointer">
                Masuk Portal Anggota
              </button>
              <div class="pt-2 border-t border-slate-100 text-center">
                <span class="text-slate-500">Belum menjadi anggota?</span>
                <button type="button" onclick="authViewMode = 'register'; renderApp();" class="text-merah-700 font-extrabold underline ml-1 cursor-pointer">
                  Daftar Anggota Baru
                </button>
              </div>
            </form>
          ` : ''}

          ${loginRoleTab === 'kasir' ? `
            <form onsubmit="handleKasirLogin(event)" class="space-y-3.5">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Nama Petugas Kasir</label>
                <input type="text" id="login-kasir-name" required autocomplete="off" placeholder="Masukkan nama kasir bertugas" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">PIN Akses Kasir</label>
                ${renderPasswordInput({ id: 'login-kasir-pin', inputmode: 'numeric', required: true, autocomplete: 'new-password', placeholder: 'Masukkan PIN Kasir', extraClasses: 'font-mono' })}
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm cursor-pointer">
                Masuk Terminal Kasir
              </button>
            </form>
          ` : ''}

          ${loginRoleTab === 'manajer' ? `
            <form onsubmit="handleManajerLogin(event)" class="space-y-3.5">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Username Manajer Gerai</label>
                <input type="text" id="login-manajer-user" required autocomplete="off" placeholder="Masukkan username manajer" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Kata Sandi</label>
                ${renderPasswordInput({ id: 'login-manajer-pass', required: true, autocomplete: 'new-password', placeholder: 'Masukkan kata sandi manajer' })}
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm cursor-pointer">
                Masuk Portal Manajer Gerai
              </button>
            </form>
          ` : ''}

          ${loginRoleTab === 'pengurus' ? `
            <form onsubmit="handlePengurusLogin(event)" class="space-y-3.5">
              <div>
                <label class="block font-bold text-slate-700 mb-1">Username Pengurus</label>
                <input type="text" id="login-pengurus-user" required autocomplete="off" placeholder="Masukkan username pengurus" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Kata Sandi</label>
                ${renderPasswordInput({ id: 'login-pengurus-pass', required: true, autocomplete: 'new-password', placeholder: 'Masukkan kata sandi pengurus' })}
              </div>
              <button type="submit" class="w-full py-3 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold text-sm cursor-pointer">
                Masuk Portal Pengurus
              </button>
            </form>
          ` : ''}
        </div>
      `;
    }

