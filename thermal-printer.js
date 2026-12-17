/* =========================================================
   MODUL CETAK STRUK THERMAL ESC/POS & KONTROL SHIFT (v4.0)
   Koperasi Merah Putih Padalarang
   ========================================================= */
(function () {
  const STORE_MODE = 'kmp_printer_mode_v1';
  const STORE_AUTO_MODE = 'kmp_printer_automode_v2';
  const STORE_WIDTH = 'kmp_printer_width_v1';
  const STORE_PRINTED_IDS = 'kmp_printed_trx_ids_v1';
  const STORE_LAST_TRX = 'kmp_last_trx_obj_v1';

  let btDevice = null;
  let btCharacteristic = null;
  let isShiftClosingGuard = false;

  function getMode() { return localStorage.getItem(STORE_MODE) || 'bt'; }
  function getAutoMode() { return localStorage.getItem(STORE_AUTO_MODE) || 'non-anggota'; }
  function getLineWidth() { return Number(localStorage.getItem(STORE_WIDTH) || 32); }

  function getPrintedIds() {
    try { return new Set(JSON.parse(localStorage.getItem(STORE_PRINTED_IDS) || '[]')); }
    catch (e) { return new Set(); }
  }
  function markPrintedId(id) {
    if (!id) return;
    const s = getPrintedIds();
    s.add(String(id));
    localStorage.setItem(STORE_PRINTED_IDS, JSON.stringify(Array.from(s).slice(-200)));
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

  function formatRp(n) { return 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID'); }
  function sanitizeText(str) { return String(str || '').replace(/[\x00-\x1F\x7F]/g, ' ').trim(); }
  function centerText(text, width) {
    const t = sanitizeText(text).slice(0, width);
    return ' '.repeat(Math.max(0, Math.floor((width - t.length) / 2))) + t;
  }
  function lrText(left, right, width) {
    const l = sanitizeText(left), r = sanitizeText(right);
    const space = Math.max(1, width - l.length - r.length);
    return (l.length + r.length + 1 > width) ? (l.slice(0, Math.max(1, width - r.length - 1)) + ' ' + r) : (l + ' '.repeat(space) + r);
  }

  function buildReceiptText(trx) {
    const w = getLineWidth(), sep = '-'.repeat(w), lines = [];
    lines.push(centerText('KOPERASI MERAH PUTIH', w));
    lines.push(centerText('PADALARANG', w));
    lines.push(sep);
    lines.push('No     : ' + sanitizeText(trx.id || '-'));
    lines.push('Waktu  : ' + sanitizeText(trx.tanggal || '-'));
    lines.push('Kasir  : ' + sanitizeText(trx.kasir || '-'));
    lines.push('Pembeli: ' + sanitizeText(trx.pembeli || 'Umum (Non Anggota)'));
    lines.push(sep);
    (trx.items || []).forEach(function (it) {
      const qty = Number(it.qty || 1), harga = Number(it.hargaJual || 0);
      lines.push(sanitizeText(it.nama || 'Item').slice(0, w));
      lines.push(lrText(qty + ' x ' + formatRp(harga), formatRp(qty * harga), w));
    });
    lines.push(sep);
    lines.push(lrText('TOTAL', formatRp(trx.totalBelanja), w));
    lines.push(lrText('BAYAR (' + sanitizeText(trx.metodePembayaran || 'Tunai') + ')', formatRp(trx.bayarNominal || trx.totalBelanja), w));
    lines.push(lrText('KEMBALI', formatRp(trx.kembalian || 0), w));
    lines.push(sep);
    lines.push(centerText('Terima kasih atas kunjungan', w));
    lines.push(centerText('dan belanja Anda.', w));
    lines.push('\n\n\n');
    return lines.join('\n');
  }

  function buildEscPosBytes(text) {
    const body = new TextEncoder().encode(text);
    const init = new Uint8Array([0x1b, 0x40]);
    const cut = new Uint8Array([0x1d, 0x56, 0x42, 0x00]);
    const out = new Uint8Array(init.length + body.length + cut.length);
    out.set(init, 0); out.set(body, init.length); out.set(cut, init.length + body.length);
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
      if (typeof showToast === 'function') showToast('Browser belum mendukung Web Bluetooth. Gunakan Chrome HTTPS atau RawBT.', 'warning');
      return false;
    }
    try {
      btDevice = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BT_SERVICES });
      const server = await btDevice.gatt.connect();
      let foundChar = null;
      for (const svcUuid of BT_SERVICES) {
        try {
          const svc = await server.getPrimaryService(svcUuid);
          for (const ch of await svc.getCharacteristics()) {
            if (ch.properties.write || ch.properties.writeWithoutResponse) { foundChar = ch; break; }
          }
          if (foundChar) break;
        } catch (e) {}
      }
      if (!foundChar) throw new Error('Karakteristik tulis printer tidak ditemukan.');
      btCharacteristic = foundChar;
      localStorage.setItem(STORE_MODE, 'bt');
      updateKasirBars();
      if (typeof showToast === 'function') showToast('Printer "' + (btDevice.name || 'Thermal') + '" terhubung.', 'success');
      return true;
    } catch (err) {
      if (typeof showToast === 'function') showToast('Gagal hubungkan Bluetooth: ' + (err.message || err), 'error');
      return false;
    }
  }

  async function printViaBluetooth(trx) {
    if (!btCharacteristic || !btDevice || !btDevice.gatt.connected) {
      if (!(await connectBluetoothPrinter())) return false;
    }
    try {
      const bytes = buildEscPosBytes(buildReceiptText(trx));
      for (let i = 0; i < bytes.length; i += 100) {
        const chunk = bytes.slice(i, i + 100);
        if (btCharacteristic.writeValueWithoutResponse) await btCharacteristic.writeValueWithoutResponse(chunk);
        else await btCharacteristic.writeValue(chunk);
        await new Promise(r => setTimeout(r, 25));
      }
      if (typeof showToast === 'function') showToast('Struk berhasil dicetak ke Printer Bluetooth.', 'success');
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
    window.location.href = 'intent:base64,' + btoa(bin) + '#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;';
    if (typeof showToast === 'function') showToast('Mengirim struk ke RawBT.', 'info');
    return true;
  }

  window.kmpPrintThermalReceipt = async function (trxOrId) {
    let trx = trxOrId;
    if (typeof trxOrId === 'string' && typeof appState !== 'undefined') {
      trx = (appState.transactions || []).find(t => t.id === trxOrId);
    }
    if (!trx) return;
    saveLastTrx(trx);
    const mode = getMode();
    if (mode === 'bt') {
      const ok = await printViaBluetooth(trx);
      if (!ok && /android/i.test(navigator.userAgent)) printViaRawBT(trx);
    } else if (mode === 'rawbt') printViaRawBT(trx);
    else if (typeof window.__origPrintPosReceipt === 'function') window.__origPrintPosReceipt(trx.id);
    else window.print();
  };

  window.kmpReprintLastReceipt = function () {
    const last = getLastTrx();
    if (!last) {
      if (typeof showToast === 'function') showToast('Belum ada struk terakhir.', 'warning');
      return;
    }
    window.kmpPrintThermalReceipt(last);
  };
  window.kmpConnectBluetoothPrinter = connectBluetoothPrinter;
  window.kmpSetPrinterMode = function (m) { localStorage.setItem(STORE_MODE, m); updateKasirBars(); };
  window.kmpSetAutoMode = function (m) { localStorage.setItem(STORE_AUTO_MODE, m); updateKasirBars(); };
  window.kmpSetPrinterWidth = function (w) { localStorage.setItem(STORE_WIDTH, String(w)); updateKasirBars(); };
  window.kmpTestPrintThermal = function () {
    window.kmpPrintThermalReceipt({
      id: 'TES-PRINT',
      tanggal: new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
      kasir: (typeof authSession !== 'undefined' && authSession?.nama) ? authSession.nama : 'Kasir',
      pembeli: 'TES PRINTER THERMAL',
      items: [{ nama: 'Uji Cetak Struk', qty: 1, hargaJual: 0 }],
      totalBelanja: 0, metodePembayaran: 'Tunai', bayarNominal: 0, kembalian: 0
    });
  };

  function getSyncStatusInfo() {
    const online = navigator.onLine;
    let pendingLocal = false;
    const badge = document.getElementById('connection-badge');
    const badgeText = badge ? (badge.textContent || '').toLowerCase() : '';
    if (badgeText.includes('lokal') || badgeText.includes('pending') || badgeText.includes('offline') || badgeText.includes('belum sinkron')) {
      pendingLocal = !badgeText.includes('cloud') || badgeText.includes('belum');
    }
    try {
      const q = localStorage.getItem('kmp_sync_queue') || localStorage.getItem('kmp_pending_sync');
      if (q && q !== '[]' && q !== '{}') pendingLocal = true;
    } catch (e) {}

    if (!online) return { canCloseShift: false, cls: 'is-offline', pillCls: 'err', pill: 'Tutup Shift Dikunci', label: 'Offline (Tidak Ada Koneksi)', detail: 'Transaksi disimpan lokal. Tutup shift baru dapat dilakukan setelah kembali online dan tersinkron.' };
    if (pendingLocal) return { canCloseShift: false, cls: 'is-local-pending', pillCls: 'warn', pill: 'Menunggu Sinkronisasi', label: 'Data Lokal Belum Tercatat di Cloud', detail: 'Tutup shift dikunci sementara agar seluruh transaksi tercatat lengkap di server.' };
    return { canCloseShift: true, cls: 'is-cloud-ok', pillCls: 'ok', pill: 'Siap Tutup Shift', label: 'Online — Tersimpan di Cloud', detail: 'Seluruh transaksi telah tersinkronisasi.' };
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
    document.querySelectorAll('button').forEach(function (btn) {
      const txt = (btn.textContent || '').toLowerCase();
      if (txt.includes('tutup shift') || txt.includes('akhiri shift')) {
        btn.classList.toggle('kmp-shift-locked', !status.canCloseShift);
        if (!status.canCloseShift) btn.setAttribute('title', status.detail);
        else btn.removeAttribute('title');
      }
    });
  }

  document.addEventListener('click', function (ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest('button') : null;
    if (!btn) return;
    const txt = (btn.textContent || '').toLowerCase();
    if (!(txt.includes('tutup shift') || txt.includes('akhiri shift'))) return;
    if (!isKasirScreenActive()) return;
    const status = getSyncStatusInfo();
    if (!status.canCloseShift) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (typeof showToast === 'function') showToast('Tutup Shift ditolak: ' + status.detail, 'error');
      return;
    }
    isShiftClosingGuard = true;
    setTimeout(function () {
      const stillOpen = Array.from(document.querySelectorAll('button')).some(b => {
        const t = (b.textContent || '').toLowerCase();
        return t.includes('tutup shift') || t.includes('akhiri shift');
      });
      if (!stillOpen && isShiftClosingGuard) {
        isShiftClosingGuard = false;
        if (typeof showToast === 'function') showToast('Tutup shift selesai. Mengeluarkan akun kasir.', 'success');
        setTimeout(() => { if (typeof logoutUser === 'function') logoutUser(); }, 1200);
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
    const syncInfo = getSyncStatusInfo();
    if (!syncBar) { syncBar = document.createElement('div'); syncBar.id = 'kmp-sync-banner'; root.insertBefore(syncBar, root.firstChild); }
    syncBar.className = syncInfo.cls;
    syncBar.innerHTML =
      '<div><strong>' + syncInfo.label + '</strong><div style="font-size:0.78rem;color:#64748b;margin-top:1px;">' + syncInfo.detail + '</div></div>' +
      '<span class="kmp-status-pill ' + syncInfo.pillCls + '">' + syncInfo.pill + '</span>';

    if (!printBar) { printBar = document.createElement('div'); printBar.id = 'kmp-printer-bar'; syncBar.insertAdjacentElement('afterend', printBar); }
    const mode = getMode(), autoMode = getAutoMode(), width = getLineWidth();
    const isConnected = Boolean(btCharacteristic && btDevice && btDevice.gatt.connected);
    printBar.className = isConnected ? 'connected' : '';
    printBar.innerHTML =
      '<div class="flex flex-wrap items-center gap-2 text-xs">' +
        '<span style="font-weight:700;color:#0f172a;">Printer Struk</span>' +
        '<span class="kmp-status-pill ' + (isConnected ? 'ok' : '') + '">' +
          (mode === 'bt' ? (isConnected ? 'Bluetooth Terhubung' : 'Bluetooth Siaga') : mode === 'rawbt' ? 'RawBT Android' : 'Browser Print') +
        '</span>' +
      '</div>' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<select onchange="kmpSetPrinterMode(this.value)" class="kmp-pbar-btn">' +
          '<option value="bt" ' + (mode === 'bt' ? 'selected' : '') + '>Web Bluetooth</option>' +
          '<option value="rawbt" ' + (mode === 'rawbt' ? 'selected' : '') + '>RawBT (Android)</option>' +
          '<option value="browser" ' + (mode === 'browser' ? 'selected' : '') + '>Print Browser</option>' +
        '</select>' +
        '<select onchange="kmpSetAutoMode(this.value)" class="kmp-pbar-btn">' +
          '<option value="non-anggota" ' + (autoMode === 'non-anggota' ? 'selected' : '') + '>Auto: Non-Anggota</option>' +
          '<option value="all" ' + (autoMode === 'all' ? 'selected' : '') + '>Auto: Semua</option>' +
          '<option value="off" ' + (autoMode === 'off' ? 'selected' : '') + '>Auto: Manual</option>' +
        '</select>' +
        '<select onchange="kmpSetPrinterWidth(this.value)" class="kmp-pbar-btn">' +
          '<option value="32" ' + (width === 32 ? 'selected' : '') + '>58mm</option>' +
          '<option value="48" ' + (width === 48 ? 'selected' : '') + '>80mm</option>' +
        '</select>' +
        (mode === 'bt' ? '<button type="button" onclick="kmpConnectBluetoothPrinter()" class="kmp-pbar-btn primary">Hubungkan</button>' : '') +
        '<button type="button" onclick="kmpReprintLastReceipt()" class="kmp-pbar-btn secondary">Cetak Ulang Terakhir</button>' +
        '<button type="button" onclick="kmpTestPrintThermal()" class="kmp-pbar-btn">Tes Cetak</button>' +
      '</div>';
    enforceShiftCloseGuardOnButtons();
  }

  function safeAutoPrintCheck(explicitTrx) {
    if (!isKasirScreenActive() || getAutoMode() === 'off') return;
    let trx = explicitTrx || ((typeof appState !== 'undefined' && Array.isArray(appState.transactions) && appState.transactions.length > 0) ? appState.transactions[0] : null);
    if (!trx || !trx.id || trx.status === 'Dibatalkan / Retur') return;
    if (getPrintedIds().has(String(trx.id))) return;
    if (getAutoMode() === 'non-anggota' && !isNonMemberTransaction(trx)) { markPrintedId(trx.id); return; }
    markPrintedId(trx.id); saveLastTrx(trx); window.kmpPrintThermalReceipt(trx);
  }

  window.kmpOnTransactionCompleted = safeAutoPrintCheck;
  window.addEventListener('online', updateKasirBars);
  window.addEventListener('offline', updateKasirBars);
  window.addEventListener('DOMContentLoaded', function () {
    if (typeof appState !== 'undefined' && Array.isArray(appState.transactions)) {
      appState.transactions.forEach(t => { if (t && t.id) markPrintedId(t.id); });
    }
    if (typeof window.printPosReceipt === 'function') {
      window.__origPrintPosReceipt = window.printPosReceipt;
      window.printPosReceipt = window.kmpPrintThermalReceipt;
    }
    if (typeof window.renderApp === 'function') {
      const origRender = window.renderApp;
      window.renderApp = function () { origRender.apply(this, arguments); updateKasirBars(); safeAutoPrintCheck(); };
    }
    setTimeout(updateKasirBars, 250);
  });
})();
