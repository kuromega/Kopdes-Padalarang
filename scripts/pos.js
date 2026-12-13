    function focusBarcodeScannerInput() {
      if (!posAutoFocusBarcode) return;
      requestAnimationFrame(() => {
        const el = document.getElementById('pos-barcode-input');
        const activeTag = document.activeElement?.tagName;
        if (el && (activeTag === 'BODY' || activeTag === 'BUTTON')) {
          el.focus();
        }
      });
    }

    function getPosCartTotal() {
      return posCart.reduce((sum, item) => sum + Number(item.hargaJual || 0) * Number(item.qty || 0), 0);
    }

    function getPosFilteredProducts() {
      const q = posProductSearchQuery.trim().toLowerCase();
      return (appState.products || []).filter((p) => {
        if (!q) return true;
        return (
          String(p.nama || '').toLowerCase().includes(q) ||
          String(p.barcode || '').toLowerCase().includes(q)
        );
      });
    }

    function getPosFilteredMembers() {
      const q = posMemberSearchQuery.trim().toLowerCase();
      return (appState.members || []).filter((m) => {
        if (!q) return true;
        return (
          String(m.namaLengkap || '').toLowerCase().includes(q) ||
          String(m.nomorAnggota || '').toLowerCase().includes(q) ||
          String(m.nik || '').includes(q)
        );
      });
    }

    function syncCartAndSummaryDom() {
      const cartListEl = document.getElementById('pos-cart-items-list');
      const cartCountEl = document.getElementById('pos-cart-count');
      const totalCart = getPosCartTotal();
      const cleanCashNum = Number(String(posCashReceived || '').replace(/\D/g, '') || 0);
      const kembalianPreview = posPaymentMethod === 'Tunai' ? Math.max(0, cleanCashNum - totalCart) : 0;

      if (cartCountEl) {
        const totalQty = posCart.reduce((sum, it) => sum + Number(it.qty || 0), 0);
        cartCountEl.textContent = `${totalQty} item`;
      }

      if (cartListEl) {
        if (posCart.length === 0) {
          cartListEl.innerHTML = `<div class="p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">Scan barcode atau klik barang di katalog untuk menambahkan ke keranjang.</div>`;
        } else {
          cartListEl.innerHTML = posCart.map((item) => `
            <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-slate-900 truncate">${escapeHtml(item.nama)}</div>
                <div class="text-[11px] text-slate-500">
                  <span class="font-mono text-[10px] text-slate-400 mr-1">[${escapeHtml(item.barcode)}]</span>
                  ${formatRupiah(item.hargaJual)} &times; ${item.qty} = <strong class="text-slate-800">${formatRupiah(item.hargaJual * item.qty)}</strong>
                </div>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" onclick="updatePosCartQty('${item.productId}', -1)" class="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer">-</button>
                <span class="px-1.5 font-extrabold min-w-[20px] text-center">${item.qty}</span>
                <button type="button" onclick="updatePosCartQty('${item.productId}', 1)" class="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer">+</button>
                <button type="button" onclick="removePosCartItem('${item.productId}')" title="Hapus item" class="w-7 h-7 rounded-lg bg-merah-50 border border-merah-200 text-merah-700 hover:bg-merah-100 font-bold cursor-pointer">&times;</button>
              </div>
            </div>
          `).join('');
        }
      }

      const totalDisplayEl = document.getElementById('pos-total-display');
      const nonTunaiDisplayEl = document.getElementById('pos-nontunai-display');
      const kembalianDisplayEl = document.getElementById('pos-kembalian-display');
      const cashInputEl = document.getElementById('pos-cash-received-input');

      if (totalDisplayEl) totalDisplayEl.textContent = formatRupiah(totalCart);
      if (nonTunaiDisplayEl) nonTunaiDisplayEl.textContent = formatRupiah(totalCart);
      if (kembalianDisplayEl) kembalianDisplayEl.textContent = formatRupiah(kembalianPreview);
      if (cashInputEl && cashInputEl.value !== posCashReceived) {
        cashInputEl.value = posCashReceived;
      }
    }

    function updateProductCatalogDom() {
      const gridEl = document.getElementById('pos-product-grid');
      const countEl = document.getElementById('pos-product-count');
      if (!gridEl) return;
      const list = getPosFilteredProducts();

      if (countEl) {
        countEl.textContent = `${list.length} barang`;
      }

      if (list.length === 0) {
        gridEl.innerHTML = `<div class="col-span-full p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">Barang tidak ditemukan untuk kata kunci "${escapeHtml(posProductSearchQuery)}".</div>`;
        return;
      }

      gridEl.innerHTML = list.map((p) => {
        const outOfStock = Number(p.stok || 0) <= 0;
        const isLow = Number(p.stok || 0) <= Number(p.batasStokMinimum || 5);
        return `
          <button type="button" ${outOfStock ? 'disabled' : ''} onclick="addProductToPosCart('${p.id}')"
            class="p-3 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${outOfStock ? 'bg-slate-50 border-slate-200 opacity-50 cursor-not-allowed' : 'bg-white border-slate-200 hover:border-merah-600 hover:shadow-2xs cursor-pointer'}">
            <div>
              <div class="font-extrabold text-slate-900 leading-snug">${escapeHtml(p.nama)}</div>
              <div class="font-mono text-[10px] text-slate-500 mt-0.5">Barcode: ${escapeHtml(p.barcode)}</div>
            </div>
            <div class="flex items-center justify-between pt-1">
              <span class="font-extrabold text-merah-700">${formatRupiah(p.hargaJual)}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isLow ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}">
                Stok: ${Number(p.stok || 0)}
              </span>
            </div>
          </button>
        `;
      }).join('');
    }

    function handlePosProductSearchInput(val) {
      posProductSearchQuery = val;
      updateProductCatalogDom();
    }

    function clearPosProductSearch() {
      posProductSearchQuery = '';
      const inputEl = document.getElementById('pos-product-search-input');
      if (inputEl) {
        inputEl.value = '';
        inputEl.focus();
      }
      updateProductCatalogDom();
    }

    function handlePosMemberSearchInput(val) {
      posMemberSearchQuery = val;
      const selectEl = document.getElementById('pos-buyer-member-select');
      if (!selectEl) return;
      const members = getPosFilteredMembers();
      if (posSelectedBuyerId && !members.some((m) => m.id === posSelectedBuyerId)) {
        posSelectedBuyerId = '';
      }
      selectEl.innerHTML = `
        <option value="">-- Pilih Anggota (${members.length} ditemukan) --</option>
        ${members.map((m) => `<option value="${m.id}" ${posSelectedBuyerId === m.id ? 'selected' : ''}>${escapeHtml(m.namaLengkap)} (${escapeHtml(m.nomorAnggota)})</option>`).join('')}
      `;
      if (members.length === 1 && !posSelectedBuyerId) {
        posSelectedBuyerId = members[0].id;
        selectEl.value = members[0].id;
      }
    }

    let posBarcodeAutoTimer = null;

    function handleBarcodeAutoInput(val) {
      posBarcodeInput = val;
      clearTimeout(posBarcodeAutoTimer);
      const rawCode = String(val || '').trim();
      if (!rawCode) return;

      // 1. Jika kode persis cocok dengan salah satu barcode produk di katalog, langsung input otomatis tanpa tunggu klik
      const exactMatch = (appState.products || []).find(
        (p) => String(p.barcode || '').trim().toLowerCase() === rawCode.toLowerCase()
      );
      if (exactMatch) {
        handleBarcodeScanSubmit();
        return;
      }

      // 2. Fallback untuk scanner USB/Bluetooth yang mengetik cepat tanpa mengirim tombol Enter
      posBarcodeAutoTimer = setTimeout(() => {
        const latestEl = document.getElementById('pos-barcode-input');
        const latestCode = String(latestEl ? latestEl.value : posBarcodeInput).trim();
        if (latestCode.length >= 4) {
          handleBarcodeScanSubmit();
        }
      }, 220);
    }

    function handleBarcodeScanSubmit(e) {
      if (e) e.preventDefault();
      clearTimeout(posBarcodeAutoTimer);
      const inputEl = document.getElementById('pos-barcode-input');
      const rawCode = String(inputEl ? inputEl.value : posBarcodeInput).trim();
      if (!rawCode) return;

      const matched = (appState.products || []).find(
        (p) => String(p.barcode || '').trim().toLowerCase() === rawCode.toLowerCase()
      );

      posBarcodeInput = '';
      if (inputEl) {
        inputEl.value = '';
        inputEl.focus();
      }

      if (!matched) {
        posLastScannedInfo = `Barcode "${rawCode}" tidak ditemukan di katalog.`;
        const statusEl = document.getElementById('pos-barcode-feedback');
        if (statusEl) {
          statusEl.className = 'text-[11px] font-bold text-merah-700';
          statusEl.textContent = posLastScannedInfo;
        }
        showToast(`Barcode "${rawCode}" tidak terdaftar.`, 'error');
        return;
      }

      const added = addProductToPosCart(matched.id, { silentRender: true });
      if (added) {
        posLastScannedInfo = `Terpindai: ${matched.nama} (${formatRupiah(matched.hargaJual)})`;
        const statusEl = document.getElementById('pos-barcode-feedback');
        if (statusEl) {
          statusEl.className = 'text-[11px] font-bold text-emerald-700';
          statusEl.textContent = posLastScannedInfo;
        }
        syncCartAndSummaryDom();
        showToast(`+1 ${matched.nama}`, 'success');
      }
    }

    function addProductToPosCart(productId, opts = {}) {
      const prod = (appState.products || []).find((p) => p.id === productId);
      if (!prod) return false;
      if (Number(prod.stok || 0) <= 0) {
        showToast(`Stok "${prod.nama}" sedang kosong (0).`, 'error');
        return false;
      }
      const existing = posCart.find((item) => item.productId === prod.id);
      const currentQty = existing ? existing.qty : 0;
      if (currentQty + 1 > Number(prod.stok || 0)) {
        showToast(`Jumlah melebihi sisa stok "${prod.nama}" (${prod.stok} unit).`, 'warning');
        return false;
      }
      if (existing) {
        existing.qty += 1;
      } else {
        posCart.push({
          productId: prod.id,
          barcode: prod.barcode,
          nama: prod.nama,
          hpp: Number(prod.hpp || 0),
          hargaJual: Number(prod.hargaJual || 0),
          qty: 1
        });
      }
      if (!opts.silentRender) {
        syncCartAndSummaryDom();
        focusBarcodeScannerInput();
      }
      return true;
    }

    function updatePosCartQty(productId, delta) {
      const idx = posCart.findIndex((item) => item.productId === productId);
      if (idx === -1) return;
      const prod = (appState.products || []).find((p) => p.id === productId);
      const nextQty = posCart[idx].qty + Number(delta || 0);
      if (nextQty <= 0) {
        posCart.splice(idx, 1);
      } else if (prod && nextQty > Number(prod.stok || 0)) {
        showToast(`Maksimal stok tersedia untuk "${prod.nama}" adalah ${prod.stok} unit.`, 'warning');
        return;
      } else {
        posCart[idx].qty = nextQty;
      }
      syncCartAndSummaryDom();
      focusBarcodeScannerInput();
    }

    function removePosCartItem(productId) {
      posCart = posCart.filter((item) => item.productId !== productId);
      syncCartAndSummaryDom();
      focusBarcodeScannerInput();
    }

    function clearPosCart() {
      posCart = [];
      posCashReceived = '';
      posLastScannedInfo = '';
      const statusEl = document.getElementById('pos-barcode-feedback');
      if (statusEl) statusEl.textContent = '';
      syncCartAndSummaryDom();
      focusBarcodeScannerInput();
    }

    function handleCashInputFormatted(val) {
      posCashReceived = formatThousandsDots(val);
      syncCartAndSummaryDom();
    }

    function numpadPressKey(key) {
      const rawDigits = String(posCashReceived || '').replace(/\D/g, '');
      if (key === 'CLEAR') {
        posCashReceived = '';
      } else if (key === 'BACKSPACE') {
        posCashReceived = formatThousandsDots(rawDigits.slice(0, -1));
      } else if (key === 'PAS') {
        const total = getPosCartTotal();
        posCashReceived = total > 0 ? formatThousandsDots(String(total)) : '';
      } else if (String(key).startsWith('ADD:')) {
        const addVal = Number(String(key).split(':')[1] || 0);
        const nextTotal = Number(rawDigits || 0) + addVal;
        posCashReceived = nextTotal > 0 ? formatThousandsDots(String(nextTotal)) : '';
      } else {
        const nextDigits = (rawDigits + String(key)).slice(0, 12);
        posCashReceived = formatThousandsDots(nextDigits);
      }
      syncCartAndSummaryDom();
    }

    function processPosCheckout(e) {
      e.preventDefault();
      const activeShift = getActiveKasirSession();
      if (!activeShift) {
        showToast('Buka sesi shift kasir terlebih dahulu sebelum memproses transaksi!', 'error');
        openStartKasirShiftModal();
        return;
      }
      if (posCart.length === 0) {
        showToast('Keranjang belanja masih kosong.', 'error');
        focusBarcodeScannerInput();
        return;
      }

      for (const item of posCart) {
        const prod = (appState.products || []).find((p) => p.id === item.productId);
        if (!prod || Number(prod.stok || 0) < item.qty) {
          showToast(`Stok tidak mencukupi untuk "${item.nama}".`, 'error');
          return;
        }
      }

      let buyerLabel = 'Pembeli Umum / Non-Anggota';
      let buyerMember = null;
      if (posBuyerMode === 'ANGGOTA') {
        buyerMember = (appState.members || []).find((m) => m.id === posSelectedBuyerId);
        if (!buyerMember) {
          showToast('Pilih data anggota pembeli terlebih dahulu.', 'error');
          return;
        }
        buyerLabel = `${buyerMember.namaLengkap} (${buyerMember.nomorAnggota})`;
      }

      const totalBelanja = getPosCartTotal();
      const totalHpp = posCart.reduce((sum, item) => sum + Number(item.hpp || 0) * Number(item.qty || 0), 0);
      const labaKotor = Math.max(0, totalBelanja - totalHpp);

      const cleanCash = Number(String(posCashReceived || '').replace(/\D/g, '') || 0);
      const bayarNominal = posPaymentMethod === 'Tunai' ? cleanCash : totalBelanja;
      if (posPaymentMethod === 'Tunai' && bayarNominal < totalBelanja) {
        showToast('Nominal uang tunai diterima kurang dari total belanja.', 'error');
        return;
      }
      const kembalian = posPaymentMethod === 'Tunai' ? Math.max(0, bayarNominal - totalBelanja) : 0;

      const nowStr = new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' ');
      const trxId = 'TRX-' + Date.now();

      posCart.forEach((item) => {
        const prod = (appState.products || []).find((p) => p.id === item.productId);
        if (!prod) return;
        prod.stok = Number(prod.stok || 0) - Number(item.qty || 0);
        appState.stockMovements.unshift({
          id: 'STK-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          tanggal: nowStr,
          barcode: prod.barcode,
          namaProduk: prod.nama,
          tipe: 'Penjualan Kasir (POS)',
          qtyDelta: -Number(item.qty || 0),
          stokAkhir: prod.stok,
          catatan: `${trxId} • ${buyerLabel}`,
          petugas: activeShift.namaKasir
        });
      });

      if (buyerMember) {
        buyerMember.totalBelanjaSejakAwal = Number(buyerMember.totalBelanjaSejakAwal || 0) + totalBelanja;
        buyerMember.belanjaPeriodeShuIni = Number(buyerMember.belanjaPeriodeShuIni || 0) + totalBelanja;
      }

      activeShift.jumlahTransaksi = Number(activeShift.jumlahTransaksi || 0) + 1;
      activeShift.totalOmsetTransaksi = Number(activeShift.totalOmsetTransaksi || 0) + totalBelanja;
      activeShift.estimasiLabaKotor = Number(activeShift.estimasiLabaKotor || 0) + labaKotor;
      if (posPaymentMethod === 'Tunai') {
        activeShift.omsetTunaiSistem = Number(activeShift.omsetTunaiSistem || 0) + totalBelanja;
      } else {
        activeShift.omsetNonTunaiSistem = Number(activeShift.omsetNonTunaiSistem || 0) + totalBelanja;
      }

      const memberSnapshot = buyerMember ? buildMemberReceiptSummary(buyerMember.id) : null;

      const trxRecord = {
        id: trxId,
        tanggal: nowStr,
        shiftId: activeShift.id,
        kasir: activeShift.namaKasir,
        tipePembeli: posBuyerMode,
        memberId: buyerMember ? buyerMember.id : null,
        pembeli: buyerLabel,
        items: posCart.map((x) => ({ ...x })),
        totalBelanja,
        totalHpp,
        labaKotor,
        metodePembayaran: posPaymentMethod,
        bayarNominal,
        kembalian,
        status: 'Selesai',
        tahunBuku: Number(appState.meta?.tahunBukuAktif || 2026),
        memberTotalBelanjaPeriodeIni: memberSnapshot ? memberSnapshot.totalBelanjaPeriodeIni : null,
        memberTotalBelanjaSelamaAnggota: memberSnapshot ? memberSnapshot.totalBelanjaSelamaAnggota : null,
        memberTotalSimpanan: memberSnapshot ? memberSnapshot.totalSimpanan : null,
        memberEstimasiShu: memberSnapshot ? memberSnapshot.estimasiShu : null,
        memberJasaModal: memberSnapshot ? memberSnapshot.jasaModal : null,
        memberJasaUsaha: memberSnapshot ? memberSnapshot.jasaUsaha : null
      };

      appState.transactions.unshift(trxRecord);
      lastReceiptData = trxRecord;
      posCart = [];
      posCashReceived = '';
      posLastScannedInfo = `Transaksi ${trxId} selesai (${formatRupiah(totalBelanja)})`;

      saveAppState();
      renderApp();

      if (trxRecord.tipePembeli === 'ANGGOTA' && trxRecord.memberId) {
        showToast(`Transaksi ${trxId} selesai! Membuka WhatsApp otomatis untuk kirim struk anggota...`, 'success');
        sendMemberReceiptWhatsApp(trxRecord.id);
      } else {
        showToast(`Transaksi ${trxId} selesai! Mencetak struk pembayaran otomatis...`, 'success');
        printPosReceipt(trxRecord.id);
      }
      focusBarcodeScannerInput();
    }

    function buildMemberReceiptSummary(memberId, trxSnapshot = null) {
      const m = (appState.members || []).find((x) => x.id === memberId);
      if (!m) return null;
      const totalSimpanan = Number(m.saldoPokok || 0) + Number(m.saldoWajib || 0) + Number(m.saldoSukarela || 0);
      const est = calculateMemberEstimatedShu(m);
      return {
        member: m,
        totalBelanjaPeriodeIni: Number(trxSnapshot?.memberTotalBelanjaPeriodeIni ?? m.belanjaPeriodeShuIni ?? 0),
        totalBelanjaSelamaAnggota: Number(trxSnapshot?.memberTotalBelanjaSelamaAnggota ?? m.totalBelanjaSejakAwal ?? 0),
        totalSimpanan: Number(trxSnapshot?.memberTotalSimpanan ?? totalSimpanan),
        estimasiShu: Number(trxSnapshot?.memberEstimasiShu ?? est.totalShu ?? 0),
        jasaModal: Number(trxSnapshot?.memberJasaModal ?? est.jasaModal ?? 0),
        jasaUsaha: Number(trxSnapshot?.memberJasaUsaha ?? est.jasaUsaha ?? 0),
        tahunBuku: Number(trxSnapshot?.tahunBuku ?? appState.meta?.tahunBukuAktif ?? 2026)
      };
    }

    function buildMemberWhatsAppReceiptText(trx) {
      const info = buildMemberReceiptSummary(trx.memberId, trx);
      const itemLines = (trx.items || []).map(
        (it) => `• ${it.nama} (${it.qty} x ${formatRupiah(it.hargaJual)}) = ${formatRupiah(it.qty * it.hargaJual)}`
      ).join('\n');

      const lines = [
        `*STRUK BELANJA KOPERASI MERAH PUTIH PADALARANG*`,
        `No. Struk : ${trx.id}`,
        `Tanggal   : ${trx.tanggal}`,
        `Kasir     : ${trx.kasir}`,
        `Anggota   : ${trx.pembeli}`,
        `--------------------------------`,
        itemLines,
        `--------------------------------`,
        `*Total Belanja : ${formatRupiah(trx.totalBelanja)}*`,
        `Metode Bayar  : ${trx.metodePembayaran}`,
        `Bayar         : ${formatRupiah(trx.bayarNominal)}`,
        `Kembalian     : ${formatRupiah(trx.kembalian)}`
      ];

      if (info) {
        lines.push(
          `--------------------------------`,
          `*RINGKASAN AKUN & SHU (TAHUN BUKU ${info.tahunBuku})*`,
          `• Belanja Periode Buku ${info.tahunBuku} : ${formatRupiah(info.totalBelanjaPeriodeIni)} *(reset tiap tutup buku)*`,
          `• Total Belanja Selama Jadi Anggota : ${formatRupiah(info.totalBelanjaSelamaAnggota)}`,
          `• Total Simpanan (Pokok+Wajib+Sukarela) : ${formatRupiah(info.totalSimpanan)}`,
          `• Estimasi SHU Sementara : *${formatRupiah(info.estimasiShu)}* (Jasa Modal: ${formatRupiah(info.jasaModal)} + Jasa Usaha: ${formatRupiah(info.jasaUsaha)})`
        );
      }

      lines.push(`--------------------------------`, `Terima kasih telah berbelanja di Koperasi Merah Putih Padalarang.`);
      return lines.join('\n');
    }

    function sendMemberReceiptWhatsApp(trxId) {
      const trx = (appState.transactions || []).find((t) => t.id === trxId) || lastReceiptData;
      if (!trx || !trx.memberId) {
        showToast('Struk anggota tidak ditemukan.', 'error');
        return;
      }
      const m = (appState.members || []).find((x) => x.id === trx.memberId);
      if (!m) {
        showToast('Data nomor WhatsApp anggota tidak ditemukan.', 'error');
        return;
      }
      const waPhone = normalizeWaPhone(m.noHp);
      const waText = encodeURIComponent(buildMemberWhatsAppReceiptText(trx));
      const waUrl = `https://wa.me/${waPhone}?text=${waText}`;
      const win = window.open(waUrl, '_blank', 'noopener');
      if (!win) {
        showToast('Izinkan pop-up browser agar WhatsApp struk terbuka otomatis.', 'warning');
      }
    }

    function printPosReceipt(trxId) {
      const trx = (appState.transactions || []).find((t) => t.id === trxId) || lastReceiptData;
      if (!trx) {
        showToast('Data struk transaksi tidak ditemukan.', 'error');
        return;
      }
      const memberInfo = trx.memberId ? buildMemberReceiptSummary(trx.memberId, trx) : null;
      const win = window.open('', '_blank', 'width=420,height=720');
      if (!win) {
        showToast('Izinkan pop-up browser untuk mencetak struk.', 'warning');
        return;
      }
      win.document.write(`
        <html><head><title>Struk ${escapeHtml(trx.id)}</title>
        <style>body{font-family:monospace;padding:16px;font-size:12px;color:#0f172a}hr{border:none;border-top:1px dashed #64748b;margin:8px 0}.row{display:flex;justify-content:space-between;gap:8px;margin:4px 0}.box{border:1px dashed #64748b;padding:8px;margin-top:8px}</style></head>
        <body>
          <div style="text-align:center;font-weight:bold;font-size:14px">KOPERASI MERAH PUTIH PADALARANG</div>
          <div style="text-align:center;font-size:11px">Struk Pembayaran Kasir POS</div>
          <hr/>
          <div>No: ${escapeHtml(trx.id)}</div>
          <div>Tanggal: ${escapeHtml(trx.tanggal)}</div>
          <div>Kasir: ${escapeHtml(trx.kasir)}</div>
          <div>Pembeli: ${escapeHtml(trx.pembeli)}</div>
          <hr/>
          ${(trx.items || []).map((it) => `
            <div>${escapeHtml(it.nama)}</div>
            <div class="row"><span>${it.qty} x ${formatRupiah(it.hargaJual)}</span><strong>${formatRupiah(it.qty * it.hargaJual)}</strong></div>
          `).join('')}
          <hr/>
          <div class="row"><strong>TOTAL</strong><strong>${formatRupiah(trx.totalBelanja)}</strong></div>
          <div class="row"><span>Metode</span><span>${escapeHtml(trx.metodePembayaran)}</span></div>
          <div class="row"><span>Bayar</span><span>${formatRupiah(trx.bayarNominal)}</span></div>
          <div class="row"><span>Kembali</span><span>${formatRupiah(trx.kembalian)}</span></div>
          ${memberInfo ? `
            <div class="box">
              <div style="font-weight:bold;margin-bottom:4px">RINGKASAN ANGGOTA (TAHUN BUKU ${memberInfo.tahunBuku})</div>
              <div class="row"><span>Belanja Periode ${memberInfo.tahunBuku}*:</span><strong>${formatRupiah(memberInfo.totalBelanjaPeriodeIni)}</strong></div>
              <div class="row"><span>Total Belanja Sejak Anggota:</span><strong>${formatRupiah(memberInfo.totalBelanjaSelamaAnggota)}</strong></div>
              <div class="row"><span>Total Simpanan Anggota:</span><strong>${formatRupiah(memberInfo.totalSimpanan)}</strong></div>
              <div class="row"><span>Estimasi SHU Sementara:</span><strong>${formatRupiah(memberInfo.estimasiShu)}</strong></div>
              <div style="font-size:10px;margin-top:4px">*Belanja periode & SHU tahunan di-reset otomatis saat tutup buku tahunan setelah pembagian SHU.</div>
            </div>
          ` : ''}
          <hr/>
          <div style="text-align:center;margin-top:10px">Terima kasih telah berbelanja di Koperasi Merah Putih Padalarang</div>
          <script>window.print();<\/script>
        </body></html>
      `);
      win.document.close();
    }

    function renderKasirNumpad() {
      const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0', '000'];
      const quickCash = [10000, 20000, 50000, 100000];
      return `
        <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="font-extrabold text-[11px] text-slate-700">Keypad Kasir (Pemisah Titik Ribuan)</span>
            <button type="button" onclick="numpadPressKey('PAS')" class="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] cursor-pointer">
              Uang Pas
            </button>
          </div>

          <div class="grid grid-cols-4 gap-1.5">
            ${quickCash.map((nom) => `
              <button type="button" onclick="numpadPressKey('ADD:${nom}')" class="py-1.5 rounded-lg bg-white border border-slate-300 hover:border-merah-600 font-extrabold text-[10px] text-slate-800 cursor-pointer">
                +${formatThousandsDots(nom)}
              </button>
            `).join('')}
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            ${keys.map((k) => `
              <button type="button" onclick="numpadPressKey('${k}')" class="py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 active:scale-[0.98] font-extrabold text-sm font-mono text-slate-900 cursor-pointer">
                ${k}
              </button>
            `).join('')}
          </div>

          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" onclick="numpadPressKey('BACKSPACE')" class="py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-extrabold text-xs cursor-pointer">
              &larr; Hapus 1 Digit
            </button>
            <button type="button" onclick="numpadPressKey('CLEAR')" class="py-2 rounded-xl bg-merah-100 hover:bg-merah-200 text-merah-900 font-extrabold text-xs cursor-pointer">
              Bersihkan (C)
            </button>
          </div>
        </div>
      `;
    }

    function renderKasirPosSection() {
      const activeShift = getActiveKasirSession();
      const totalCart = getPosCartTotal();
      const totalQty = posCart.reduce((sum, it) => sum + Number(it.qty || 0), 0);
      const cleanCashNum = Number(String(posCashReceived || '').replace(/\D/g, '') || 0);
      const kembalianPreview = posPaymentMethod === 'Tunai' ? Math.max(0, cleanCashNum - totalCart) : 0;
      const filteredProducts = getPosFilteredProducts();

      return `
        <div class="space-y-4 text-xs">
          <!-- Bar Shift & Barcode Scanner -->
          <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="font-extrabold text-sm text-slate-900">Terminal Kasir (POS), Barcode Scanner &amp; Manajemen Shift</div>
                ${activeShift
                  ? `<div class="text-emerald-700 font-bold mt-0.5">Shift Aktif: ${escapeHtml(activeShift.shift)} &bull; Kasir: ${escapeHtml(activeShift.namaKasir)} &bull; Modal Awal: ${formatRupiah(activeShift.modalAwal)}</div>`
                  : `<div class="text-merah-700 font-bold mt-0.5">Belum ada shift kasir aktif. Buka shift terlebih dahulu sebelum transaksi.</div>`}
              </div>
              <div class="flex flex-wrap gap-2">
                ${!activeShift ? `
                  <button type="button" onclick="openStartKasirShiftModal()" class="px-4 py-2 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-bold cursor-pointer">
                    Buka Shift Kasir
                  </button>
                ` : `
                  <button type="button" onclick="attemptSwitchShiftWarning()" class="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 font-bold cursor-pointer">
                    Ganti Shift
                  </button>
                  <button type="button" onclick="openTutupShiftModal('${activeShift.id}')" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer">
                    Tutup Shift
                  </button>
                `}
              </div>
            </div>

            <form onsubmit="handleBarcodeScanSubmit(event)" class="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100">
              <div class="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-xl border-2 border-merah-600/70 bg-merah-50/30 focus-within:border-merah-700 focus-within:bg-white">
                <i data-lucide="scan-barcode" class="w-4 h-4 text-merah-700 shrink-0"></i>
                <input
                  type="text"
                  id="pos-barcode-input"
                  value="${escapeHtml(posBarcodeInput)}"
                  oninput="handleBarcodeAutoInput(this.value);"
                  onkeydown="if(event.key === 'Enter'){ event.preventDefault(); handleBarcodeScanSubmit(event); }"
                  placeholder="Scan barcode (otomatis masuk keranjang tanpa klik)..."
                  autocomplete="off"
                  class="w-full bg-transparent font-mono font-bold text-slate-900 focus:outline-none"
                />
              </div>
              <button type="submit" class="px-4 py-2.5 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold cursor-pointer shrink-0">
                Tambah Barcode
              </button>
              <label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer shrink-0">
                <input type="checkbox" ${posAutoFocusBarcode ? 'checked' : ''} onchange="posAutoFocusBarcode = this.checked; if(this.checked) focusBarcodeScannerInput();" class="rounded" />
                Auto-Fokus Scan
              </label>
            </form>
            <div id="pos-barcode-feedback" class="text-[11px] font-bold text-slate-500 min-h-[16px]">${escapeHtml(posLastScannedInfo)}</div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <!-- Katalog & Pencarian Cepat -->
            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
              <div class="flex items-center justify-between gap-2">
                <div class="font-extrabold text-slate-900 text-sm">Katalog Barang Gerai</div>
                <span id="pos-product-count" class="text-[11px] text-slate-500">${filteredProducts.length} barang</span>
              </div>

              <div class="flex items-center gap-2">
                <input
                  type="text"
                  id="pos-product-search-input"
                  value="${escapeHtml(posProductSearchQuery)}"
                  oninput="handlePosProductSearchInput(this.value)"
                  placeholder="Cari nama barang atau barcode..."
                  class="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 focus:border-slate-900 focus:outline-none"
                />
                <button type="button" onclick="clearPosProductSearch()" class="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 font-bold cursor-pointer">
                  Reset
                </button>
              </div>

              <div id="pos-product-grid" class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[540px] overflow-y-auto pr-0.5">
                ${filteredProducts.length === 0
                  ? `<div class="col-span-full p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">Barang tidak ditemukan.</div>`
                  : filteredProducts.map((p) => {
                    const outOfStock = Number(p.stok || 0) <= 0;
                    const isLow = Number(p.stok || 0) <= Number(p.batasStokMinimum || 5);
                    return `
                      <button type="button" ${outOfStock ? 'disabled' : ''} onclick="addProductToPosCart('${p.id}')"
                        class="p-3 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${outOfStock ? 'bg-slate-50 border-slate-200 opacity-50 cursor-not-allowed' : 'bg-white border-slate-200 hover:border-merah-600 cursor-pointer'}">
                        <div>
                          <div class="font-extrabold text-slate-900 leading-snug">${escapeHtml(p.nama)}</div>
                          <div class="font-mono text-[10px] text-slate-500 mt-0.5">Barcode: ${escapeHtml(p.barcode)}</div>
                        </div>
                        <div class="flex items-center justify-between pt-1">
                          <span class="font-extrabold text-merah-700">${formatRupiah(p.hargaJual)}</span>
                          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isLow ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}">
                            Stok: ${Number(p.stok || 0)}
                          </span>
                        </div>
                      </button>
                    `;
                  }).join('')}
              </div>
            </div>

            <!-- Keranjang, Pembayaran & Keypad Kasir -->
            <div class="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
              <div class="flex items-center justify-between">
                <div class="font-extrabold text-slate-900 text-sm">
                  Keranjang Transaksi (<span id="pos-cart-count">${totalQty} item</span>)
                </div>
                <button type="button" onclick="clearPosCart()" class="text-[11px] text-merah-700 font-bold underline cursor-pointer">
                  Kosongkan Keranjang
                </button>
              </div>

              <div id="pos-cart-items-list" class="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                ${posCart.length === 0
                  ? `<div class="p-6 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl">Scan barcode atau klik barang di katalog untuk menambahkan ke keranjang.</div>`
                  : posCart.map((item) => `
                    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="font-bold text-slate-900 truncate">${escapeHtml(item.nama)}</div>
                        <div class="text-[11px] text-slate-500">
                          <span class="font-mono text-[10px] text-slate-400 mr-1">[${escapeHtml(item.barcode)}]</span>
                          ${formatRupiah(item.hargaJual)} &times; ${item.qty} = <strong class="text-slate-800">${formatRupiah(item.hargaJual * item.qty)}</strong>
                        </div>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <button type="button" onclick="updatePosCartQty('${item.productId}', -1)" class="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer">-</button>
                        <span class="px-1.5 font-extrabold min-w-[20px] text-center">${item.qty}</span>
                        <button type="button" onclick="updatePosCartQty('${item.productId}', 1)" class="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold cursor-pointer">+</button>
                        <button type="button" onclick="removePosCartItem('${item.productId}')" title="Hapus item" class="w-7 h-7 rounded-lg bg-merah-50 border border-merah-200 text-merah-700 hover:bg-merah-100 font-bold cursor-pointer">&times;</button>
                      </div>
                    </div>
                  `).join('')}
              </div>

              <form onsubmit="processPosCheckout(event)" class="space-y-3 pt-2 border-t border-slate-100">
                <div>
                  <label class="block font-bold mb-1">Jenis Pembeli</label>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" onclick="posBuyerMode = 'NON_ANGGOTA'; renderApp();" class="py-2 rounded-xl border font-bold cursor-pointer ${posBuyerMode === 'NON_ANGGOTA' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}">Umum / Non-Anggota</button>
                    <button type="button" onclick="posBuyerMode = 'ANGGOTA'; renderApp();" class="py-2 rounded-xl border font-bold cursor-pointer ${posBuyerMode === 'ANGGOTA' ? 'bg-merah-700 text-white border-merah-700' : 'bg-white text-slate-700 border-slate-300'}">Anggota (Catat SHU)</button>
                  </div>
                </div>

                ${posBuyerMode === 'ANGGOTA' ? `
                  <div class="space-y-1.5">
                    <input
                      type="text"
                      value="${escapeHtml(posMemberSearchQuery)}"
                      oninput="handlePosMemberSearchInput(this.value)"
                      placeholder="Ketik nama, NIK, atau no. anggota..."
                      class="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                    <select id="pos-buyer-member-select" onchange="posSelectedBuyerId = this.value;" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold">
                      <option value="">-- Pilih Anggota --</option>
                      ${getPosFilteredMembers().map((m) => `<option value="${m.id}" ${posSelectedBuyerId === m.id ? 'selected' : ''}>${escapeHtml(m.namaLengkap)} (${escapeHtml(m.nomorAnggota)})</option>`).join('')}
                    </select>
                  </div>
                ` : ''}

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                  <div>
                    <label class="block font-bold mb-1">Metode Bayar</label>
                    <select onchange="posPaymentMethod = this.value; renderApp();" class="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold">
                      <option value="Tunai" ${posPaymentMethod === 'Tunai' ? 'selected' : ''}>Tunai</option>
                      <option value="QRIS / Transfer" ${posPaymentMethod !== 'Tunai' ? 'selected' : ''}>QRIS / Transfer</option>
                    </select>
                  </div>

                  ${posPaymentMethod === 'Tunai' ? `
                    <div>
                      <div class="flex items-center justify-between mb-1">
                        <label class="font-bold">Uang Diterima Pelanggan (Rp)</label>
                        <button type="button" onclick="showCashNumpad = !showCashNumpad; renderApp();" class="text-[10px] font-bold text-slate-600 underline cursor-pointer">
                          ${showCashNumpad ? 'Sembunyikan Keypad' : 'Tampilkan Keypad'}
                        </button>
                      </div>
                      <input
                        type="text"
                        id="pos-cash-received-input"
                        inputmode="numeric"
                        value="${escapeHtml(posCashReceived)}"
                        oninput="handleCashInputFormatted(this.value)"
                        placeholder="0"
                        class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-extrabold font-mono text-sm text-slate-900"
                      />
                    </div>
                  ` : `
                    <div>
                      <label class="block font-bold mb-1">Nominal Non-Tunai</label>
                      <div id="pos-nontunai-display" class="px-3.5 py-2.5 rounded-xl bg-slate-100 font-extrabold text-slate-800">${formatRupiah(totalCart)}</div>
                    </div>
                  `}
                </div>

                ${posPaymentMethod === 'Tunai' && showCashNumpad ? renderKasirNumpad() : ''}

                <div class="p-3.5 rounded-2xl bg-slate-900 text-white space-y-1">
                  <div class="flex justify-between text-sm font-extrabold">
                    <span>Total Tagihan</span>
                    <span id="pos-total-display">${formatRupiah(totalCart)}</span>
                  </div>
                  ${posPaymentMethod === 'Tunai' ? `
                    <div class="flex justify-between text-xs text-emerald-300 font-bold">
                      <span>Kembalian</span>
                      <span id="pos-kembalian-display">${formatRupiah(kembalianPreview)}</span>
                    </div>
                  ` : ''}
                </div>

                <button type="submit" class="w-full py-3 rounded-xl bg-merah-700 hover:bg-merah-800 text-white font-extrabold text-sm cursor-pointer">
                  Proses Pembayaran &amp; Cetak Struk
                </button>
              </form>

              ${lastReceiptData ? `
                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <span class="font-bold text-emerald-900">Struk terakhir: ${escapeHtml(lastReceiptData.id)} (${lastReceiptData.tipePembeli === 'ANGGOTA' ? 'Anggota' : 'Non-Anggota'})</span>
                  <div class="flex items-center gap-1.5">
                    ${lastReceiptData.memberId ? `
                      <button type="button" onclick="sendMemberReceiptWhatsApp('${lastReceiptData.id}')" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer">Kirim Struk WA</button>
                    ` : ''}
                    <button type="button" onclick="printPosReceipt('${lastReceiptData.id}')" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer">Cetak Struk</button>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    }

