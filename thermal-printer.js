/* =========================================================
   MODUL CETAK STRUK THERMAL OTOMATIS & KONTROL SHIFT (v3.1)
   Koperasi Merah Putih Padalarang
   Fitur:
   1. Web Bluetooth (Langsung ke Printer Thermal 58mm/80mm) & RawBT Android
   2. Opsi Cetak Otomatis: Semua | Khusus Non-Anggota | Manual (OFF)
   3. Tombol "Cetak Ulang Struk Terakhir" (1 ketukan)
   4. Pemicu cetak lebih aman (Set ID tercetak, tidak ganda/terlewat)
   5. Indikator status transaksi: Tersimpan di Cloud vs Lokal / Offline
   6. Kunci Tutup Shift jika Offline / masih ada data belum tersinkron ke Cloud
   7. Auto-Logout otomatis & kembali ke halaman Login setelah Tutup Shift selesai
   ========================================================= */
(function () {
  const STORE_MODE = 'kmp_printer_mode_v1';         // 'bt' | 'rawbt' | 'browser'
  const STORE_AUTO_MODE = 'kmp_printer_automode_v2'; // 'non-anggota' | 'all' | 'off'
  const STORE_WIDTH = 'kmp_printer_width_v1';       // '32' (58mm) | '48' (80mm)
  const STORE_PRINTED_IDS = 'kmp_printed_trx_ids_v1';
  const STORE_LAST_TRX = 'kmp_last_trx_obj_v1';

  let btDevice = null;
  let btCharacteristic = null;
  let isShiftClosingGuard = false;

  function getMode() { return localStorage.getItem(STORE_MODE) || 'bt'; }
  function getAutoMode() { return localStorage.getItem(STORE_AUTO_MODE) || 'non-anggota'; } // Default: Khusus Non-Anggota
  function getLineWidth() { return Number(localStorage.getItem(STORE_WIDTH) || 32); }

  function getPrintedIds() {
    try { return new Set(JSON.parse(localStorage.getItem(STORE_PRINTED_IDS) || '[]')); }
    catch (e) { return new Set(); }
  }
  function markPrintedId(id) {
    if (!id) return;
    const s = getPrintedIds();
    s.add(String(id));
    const arr = Array.from(s).slice(-200);
    localStorage.setItem(STORE_PRINTED_IDS, JSON.stringify(arr));
  }
  function saveLastTrx(trx) {
    if (!trx || !trx.id) return;
    try { localStorage.setItem(STORE_LAST_TRX, JSON.stringify(trx)); } catch (e) {}
  }
  function getLastTrx() {
    try {
      const saved = localStorage.getItem(STORE_LAST_TRX);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    if (typeof appState !== 'undefined' && Array.isArray(appState.transactions) && appState.transactions.length > 0) {
      return appState.transactions[0];
    }
    return null;
  }

  function isNonMemberTransaction(trx) {
    if (!trx) return true;
    const memberId = String(trx.memberId || trx.anggotaId || '').trim().toLowerCase();
    const pembeli = String(trx.pembeli || trx.namaPembeli || '').trim().toLowerCase();
    if (!memberId || memberId === 'umum' || memberId === 'non-anggota' || memberId === '-') return true;
    if (pembeli.includes('umum') || pembeli.includes('non anggota') || pembeli.includes('non-anggota')) return true;
    return false;
  }

  function formatRp(n) {
    return 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
  }

  function sanitizeText(str) {
    return String(str || '').replace(/[\x00-\x1F\x7F]/g, ' ').trim();
  }

  function centerText(text, width) {
    const t = sanitizeText(text).slice(0, width);
    const pad = Math.max(0, Math.floor((width - t.length) / 2));
    return ' '.repeat(pad) + t;
  }

  function lrText(left, right, width) {
    const l = sanitizeText(left);
    const r = sanitizeText(right);
    const space = Math.max(1, width - l.length - r.length);
    if (l.length + r.length + 1 > width) {
      return l.slice(0, Math.max(1, width - r.length - 1)) + ' ' + r;
    }
    return l + ' '.repeat(space) + r;
  }

  function buildReceiptText(trx) {
    const w = getLineWidth();
    const sep = '-'.repeat(w);
    const lines = [];
    lines.push(centerText('KOPERASI MERAH PUTIH', w));
    lines.push(centerText('PADALARANG', w));
    lines.push(sep);
    lines.push('No     : ' + sanitizeText(trx.id || '-'));
    lines.push('Waktu  : ' + sanitizeText(trx.tanggal || '-'));
    lines.push('Kasir  : ' + sanitizeText(trx.kasir || '-'));
    lines.push('Pembeli: ' + sanitizeText(trx.pembeli || 'Umum (Non Anggota)'));
    lines.push(sep);

    (trx.items || []).forEach(function (it) {
      const qty = Number(it.qty || 1);
      const harga = Number(it.hargaJual || 0);
      const sub = qty * harga;
      lines.push(sanitizeText(it.nama || 'Item').slice(0, w));
      lines.push(lrText(qty + ' x ' + formatRp(harga), formatRp(sub), w));
    });

    lines.push(sep);
    lines.push(lrText('TOTAL', formatRp(trx.totalBelanja), w));
    lines.push(lrText('BAYAR (' + sanitizeText(trx.metodePembayaran || 'Tunai') + ')', formatRp(trx.bayarNominal || trx.totalBelanja), w));
    lines.push(lrText('KEMBALI', formatRp(trx.kembalian || 0), w));
    lines.push(sep);
    lines.push(centerText('Terima kasih atas kunjungan', w));
    lines.push(centerText('dan belanja Anda!', w));
    lines.push('\n\n\n');
    return lines.join('\n');
  }

  function buildEscPosBytes(text) {
    const encoder = new TextEncoder();
    const body = encoder.encode(text);
    const init = new Uint8Array([0x1b, 0x40]);
    const cut = new Uint8Array([0x1d, 0x56, 0x42, 0x00]);
    const out = new Uint8Array(init.length + body.length + cut.length);
    out.set(init, 0);
    out.set(body, init.length);
    out.set(cut, init.length + body.length);
    return out;
  }

  const BT_SERVICES = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455'
  ];

  async function connectBluetoothPrinter() {
    if (!navigator.bluetooth) {
      if (typeof showToast === 'function') {
        showToast('Browser ini belum mendukung Web Bluetooth. Gunakan Chrome HTTPS atau mode RawBT.', 'warning');
      }
      return false;
    }
    try {
      btDevice = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BT_SERVICES
      });
      const server = await btDevice.gatt.connect();
      let foundChar = null;
      for (const svcUuid of BT_SERVICES) {
        try {
          const svc = await server.getPrimaryService(svcUuid);
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            if (ch.properties.write || ch.properties.writeWithoutResponse) {
              foundChar = ch;
              break;
            }
          }
          if (foundChar) break;
        } catch (e) {}
      }
      if (!foundChar) throw new Error('Karakteristik tulis printer tidak ditemukan. Coba mode RawBT.');
      btCharacteristic = foundChar;
      localStorage.setItem(STORE_MODE, 'bt');
      updateKasirBars();
      if (typeof showToast === 'function') {
        showToast('Printer "' + (btDevice.name || 'Thermal') + '" terhubung!', 'success');
      }
      return true;
    } catch (err) {
      if (typeof showToast === 'function') {
        showToast('Gagal hubungkan Bluetooth: ' + (err.message || err), 'error');
      }
      return false;
    }
  }

  async function printViaBluetooth(trx) {
    if (!btCharacteristic || !btDevice || !btDevice.gatt.connected) {
      const ok = await connectBluetoothPrinter();
      if (!ok) return false;
    }
    try {
      const bytes = buildEscPosBytes(buildReceiptText(trx));
      const chunkSize = 100;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.slice(i, i + chunkSize);
        if (btCharacteristic.writeValueWithoutResponse) {
          await btCharacteristic.writeValueWithoutResponse(chunk);
        } else {
          await btCharacteristic.writeValue(chunk);
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      if (typeof showToast === 'function') showToast('Struk berhasil dicetak ke Printer Bluetooth!', 'success');
      return true;
    } catch (err) {
      if (typeof showToast === 'function') showToast('Gagal cetak Bluetooth: ' + (err.message || err), 'error');
      return false;
    }
  }

  function printViaRawBT(trx) {
    const bytes = buildEscPosBytes(buildReceiptText(trx));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin);
    window.location.href = 'intent:base64,' + b64 + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
    if (typeof showToast === 'function') showToast('Mengirim struk ke RawBT...', 'info');
    return true;
  }

  window.kmpPrintThermalReceipt = async function (trxOrId) {
    let trx = trxOrId;
    if (typeof trxOrId === 'string' && typeof appState !== 'undefined') {
      trx = (appState.transactions || []).find((t) => t.id === trxOrId);
    }
    if (!trx) {
      if (typeof showToast === 'function') showToast('Data transaksi untuk cetak struk tidak ditemukan.', 'error');
      return;
    }
    saveLastTrx(trx);
    const mode = getMode();
    if (mode === 'bt') {
      const ok = await printViaBluetooth(trx);
      if (!ok && /android/i.test(navigator.userAgent)) {
        printViaRawBT(trx);
      }
    } else if (mode === 'rawbt') {
      printViaRawBT(trx);
    } else if (typeof window.__origPrintPosReceipt === 'function') {
      window.__origPrintPosReceipt(trx.id);
    } else {
      window.print();
    }
  };

  window.kmpReprintLastReceipt = function () {
    const last = getLastTrx();
    if (!last) {
      if (typeof showToast === 'function') showToast('Belum ada struk terakhir yang bisa dicetak ulang.', 'warning');
      return;
    }
    window.kmpPrintThermalReceipt(last);
  };

  window.kmpConnectBluetoothPrinter = connectBluetoothPrinter;
  window.kmpSetPrinterMode = function (mode) {
    localStorage.setItem(STORE_MODE, mode);
    updateKasirBars();
  };
  window.kmpSetAutoMode = function (mode) {
    localStorage.setItem(STORE_AUTO_MODE, mode);
    updateKasirBars();
  };
  window.kmpSetPrinterWidth = function (w) {
    localStorage.setItem(STORE_WIDTH, String(w));
    updateKasirBars();
  };
  window.kmpTestPrintThermal = function () {
    window.kmpPrintThermalReceipt({
      id: 'TES-PRINT',
      tanggal: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
      kasir: (typeof authSession !== 'undefined' && authSession?.nama) ? authSession.nama : 'Kasir',
      pembeli: 'TES PRINTER THERMAL',
      items: [{ nama: 'Uji Cetak Struk', qty: 1, hargaJual: 0 }],
      totalBelanja: 0,
      metodePembayaran: 'Tunai',
      bayarNominal: 0,
      kembalian: 0
    });
  };

  /* =========================================================
     STATUS SINKRONISASI CLOUD VS LOKAL & KUNCI TUTUP SHIFT
     ========================================================= */
  function getSyncStatusInfo() {
    const online = navigator.onLine;
    let pendingLocal = false;
    let badgeText = '';
    const badge = document.getElementById('connection-badge');
    if (badge) badgeText = (badge.textContent || '').toLowerCase();

    if (typeof window.__kmpHasPendingLocalSync === 'function') {
      pendingLocal = Boolean(window.__kmpHasPendingLocalSync());
    } else if (badgeText.includes('lokal') || badgeText.includes('pending') || badgeText.includes('offline') || badgeText.includes('belum sinkron')) {
      pendingLocal = !badgeText.includes('cloud') || badgeText.includes('belum');
    }

    // Jika ada antrean lokal di localStorage yang umum dipakai
    try {
      const q = localStorage.getItem('kmp_sync_queue') || localStorage.getItem('kmp_pending_sync');
      if (q && q !== '[]' && q !== '{}') pendingLocal = true;
    } catch (e) {}

    if (!online) {
      return {
        canCloseShift: false,
        cls: 'is-offline',
        label: 'Offline (Tidak Ada Internet)',
        detail: 'Transaksi hanya tersimpan di perangkat lokal. Tutup Shift dikunci sampai online & data tercatat di Cloud.'
      };
    }
    if (pendingLocal) {
      return {
        canCloseShift: false,
        cls: 'is-local-pending',
        label: 'Data Tersimpan di Lokal (Belum di Cloud)',
        detail: 'Menunggu sinkronisasi ke Cloud. Tutup Shift dikunci sementara agar tidak ada data transaksi yang hilang.'
      };
    }
    return {
      canCloseShift: true,
      cls: 'is-cloud-ok',
      label: 'Online &bull; Tersimpan di Cloud',
      detail: 'Semua transaksi sudah aman tercatat. Kasir dapat melakukan Tutup Shift kapan saja.'
    };
  }

  function isKasirScreenActive() {
    if (typeof authSession === 'undefined' || !authSession) return false;
    if (authSession.role === 'kasir') return true;
    if (authSession.role === 'manajer' && typeof manajerActiveTab !== 'undefined' && manajerActiveTab === 'kasir') return true;
    if (authSession.role === 'pengurus' && typeof pengurusActiveTab !== 'undefined' && pengurusActiveTab === 'kasir') return true;
    return false;
  }

  function enforceShiftCloseGuardOnButtons() {
    if (!isKasirScreenActive()) return;
    const status = getSyncStatusInfo();
    const buttons = Array.from(document.querySelectorAll('button'));
    buttons.forEach(function (btn) {
      const txt = (btn.textContent || '').toLowerCase();
      if (txt.includes('tutup shift') || txt.includes('akhiri shift')) {
        if (!status.canCloseShift) {
          btn.classList.add('kmp-shift-locked');
          btn.setAttribute('title', status.detail);
        } else {
          btn.classList.remove('kmp-shift-locked');
          btn.removeAttribute('title');
        }
      }
    });
  }

  // Intercept klik tombol "Tutup Shift" jika sedang offline / masih ada data lokal
  document.addEventListener('click', function (ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
    if (!btn) return;
    const txt = (btn.textContent || '').toLowerCase();
    if (!(txt.includes('tutup shift') || txt.includes('akhiri shift'))) return;

    if (!isKasirScreenActive()) return;
    const status = getSyncStatusInfo();
    if (!status.canCloseShift) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (typeof showToast === 'function') {
        showToast('Tutup Shift ditolak: ' + status.detail, 'error');
      } else {
        alert('Tutup Shift tidak diizinkan saat offline atau ada data lokal yang belum tersinkron ke Cloud.');
      }
      return;
    }

    // Jika diizinkan, tandai bahwa setelah shift selesai ditutup kita lakukan auto-logout
    isShiftClosingGuard = true;
    setTimeout(function () {
      const stillOpen = Array.from(document.querySelectorAll('button')).some(function (b) {
        const t = (b.textContent || '').toLowerCase();
        return t.includes('tutup shift') || t.includes('akhiri shift');
      });
      if (!stillOpen && isShiftClosingGuard) {
        isShiftClosingGuard = false;
        if (typeof showToast === 'function') {
          showToast('Tutup Shift selesai! Akun kasir otomatis keluar...', 'success');
        }
        setTimeout(function () {
          if (typeof logoutUser === 'function') logoutUser();
        }, 1200);
      }
    }, 800);
  }, true);

  function updateKasirBars() {
    const root = document.getElementById('app-root');
    if (!root) return;
    let syncBar = document.getElementById('kmp-sync-banner');
    let printBar = document.getElementById('kmp-printer-bar');

    if (!isKasirScreenActive()) {
      if (syncBar) syncBar.remove();
      if (printBar) printBar.remove();
      return;
    }

    // 1. Bar Status Cloud vs Lokal
    const syncInfo = getSyncStatusInfo();
    if (!syncBar) {
      syncBar = document.createElement('div');
      syncBar.id = 'kmp-sync-banner';
      root.insertBefore(syncBar, root.firstChild);
    }
    syncBar.className = syncInfo.cls;
    syncBar.innerHTML =
      '<div><strong>' + (syncInfo.canCloseShift ? '☁️ ' : '⚠️ ') + syncInfo.label + '</strong>' +
      '<div style="font-size:0.78rem;font-weight:500;opacity:0.9;">' + syncInfo.detail + '</div></div>' +
      '<span style="font-size:0.75rem;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.75);border:1px solid currentColor;">' +
        (syncInfo.canCloseShift ? 'Tutup Shift: DIIZINKAN' : 'Tutup Shift: DIKUNCI') +
      '</span>';

    // 2. Bar Printer Thermal
    if (!printBar) {
      printBar = document.createElement('div');
      printBar.id = 'kmp-printer-bar';
      syncBar.insertAdjacentElement('afterend', printBar);
    }
    const mode = getMode();
    const autoMode = getAutoMode();
    const width = getLineWidth();
    const isConnected = Boolean(btCharacteristic && btDevice && btDevice.gatt.connected);
    printBar.className = isConnected ? 'connected' : '';

    printBar.innerHTML =
      '<div class="flex flex-wrap items-center gap-2 text-xs">' +
        '<span class="font-extrabold text-slate-900">🖨️ Printer Struk:</span>' +
        '<span class="px-2.5 py-1 rounded-full font-bold ' + (isConnected ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900') + '">' +
          (mode === 'bt' ? (isConnected ? 'BT Terhubung' : 'BT Belum Terhubung')
            : mode === 'rawbt' ? 'Mode RawBT' : 'Browser Print') +
        '</span>' +
      '</div>' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<select onchange="kmpSetPrinterMode(this.value)" class="kmp-pbar-btn">' +
          '<option value="bt" ' + (mode === 'bt' ? 'selected' : '') + '>Bluetooth (Web BT)</option>' +
          '<option value="rawbt" ' + (mode === 'rawbt' ? 'selected' : '') + '>RawBT (Android)</option>' +
          '<option value="browser" ' + (mode === 'browser' ? 'selected' : '') + '>Print Browser</option>' +
        '</select>' +
        '<select onchange="kmpSetAutoMode(this.value)" class="kmp-pbar-btn" title="Pengaturan cetak struk otomatis">' +
          '<option value="non-anggota" ' + (autoMode === 'non-anggota' ? 'selected' : '') + '>Auto: Non-Anggota Saja</option>' +
          '<option value="all" ' + (autoMode === 'all' ? 'selected' : '') + '>Auto: Semua Transaksi</option>' +
          '<option value="off" ' + (autoMode === 'off' ? 'selected' : '') + '>Auto: OFF (Manual)</option>' +
        '</select>' +
        '<select onchange="kmpSetPrinterWidth(this.value)" class="kmp-pbar-btn">' +
          '<option value="32" ' + (width === 32 ? 'selected' : '') + '>58mm</option>' +
          '<option value="48" ' + (width === 48 ? 'selected' : '') + '>80mm</option>' +
        '</select>' +
        (mode === 'bt' ? '<button type="button" onclick="kmpConnectBluetoothPrinter()" class="kmp-pbar-btn primary">Hubungkan</button>' : '') +
        '<button type="button" onclick="kmpReprintLastReceipt()" class="kmp-pbar-btn secondary">Cetak Struk Terakhir</button>' +
        '<button type="button" onclick="kmpTestPrintThermal()" class="kmp-pbar-btn">Tes</button>' +
      '</div>';

    enforceShiftCloseGuardOnButtons();
  }

  /* Pemicu cetak yang lebih aman: cek berdasarkan ID yang belum pernah dicetak */
  function safeAutoPrintCheck(explicitTrx) {
    if (!isKasirScreenActive()) return;
    const autoMode = getAutoMode();
    if (autoMode === 'off') return;

    let trx = explicitTrx;
    if (!trx && typeof appState !== 'undefined' && Array.isArray(appState.transactions) && appState.transactions.length > 0) {
      trx = appState.transactions[0];
    }
    if (!trx || !trx.id || trx.status === 'Dibatalkan / Retur') return;

    const printedIds = getPrintedIds();
    if (printedIds.has(String(trx.id))) return;

    if (autoMode === 'non-anggota' && !isNonMemberTransaction(trx)) {
      markPrintedId(trx.id); // tandai agar tidak dicek berulang
      return;
    }

    markPrintedId(trx.id);
    saveLastTrx(trx);
    window.kmpPrintThermalReceipt(trx);
  }

  // API publik untuk dipanggil langsung dari kode checkout POS bila diperlukan
  window.kmpOnTransactionCompleted = function (trx) {
    safeAutoPrintCheck(trx);
  };

  window.addEventListener('online', updateKasirBars);
  window.addEventListener('offline', updateKasirBars);

  window.addEventListener('DOMContentLoaded', function () {
    // Tandai transaksi lama agar tidak tercetak otomatis saat baru membuka halaman
    if (typeof appState !== 'undefined' && Array.isArray(appState.transactions)) {
      appState.transactions.forEach(function (t) { if (t && t.id) markPrintedId(t.id); });
    }

    if (typeof window.printPosReceipt === 'function') {
      window.__origPrintPosReceipt = window.printPosReceipt;
      window.printPosReceipt = function (trxId) {
        return window.kmpPrintThermalReceipt(trxId);
      };
    }

    if (typeof window.renderApp === 'function') {
      const origRender = window.renderApp;
      window.renderApp = function () {
        origRender.apply(this, arguments);
        updateKasirBars();
        safeAutoPrintCheck();
      };
    }
    setTimeout(updateKasirBars, 250);
  });
})();
