/*
 * Lapisan keamanan: semua akses data cloud lewat fungsi server yang memeriksa sesi.
 * File ini harus dimuat PALING AKHIR, karena mengganti beberapa fungsi dari file lain.
 */
let kmpPollTimer = null;
let kmpPushing = false;

const kmpIsStaff = () => !!authSession && ['pengurus', 'manajer', 'kasir'].includes(authSession.role);
const kmpToken = () => authSession?.staffToken || authSession?.memberToken || '';

async function kmpRpc(name, args) {
  if (!supabaseClient) throw new Error('Koneksi server belum aktif.');
  const { data, error } = await supabaseClient.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

function kmpSetStatus(status, message = '') {
  cloudSyncStatus = status;
  cloudLastError = message;
  updateStatusIndicators();
}

function kmpSessionExpired() {
  logoutUser('Sesi berakhir. Silakan login ulang.');
}

pullLatestStateFromCloud = async function (showNotification = false) {
  if (!supabaseClient) return;
  const token = kmpToken();
  try {
    if (!authSession) {
      const info = await kmpRpc('kmp_public_info', {});
      if (info && !authSession) {
        if (info.simpananPokokDefault != null) appState.ratSettings.simpananPokokDefault = Number(info.simpananPokokDefault);
        if (info.rekeningKoperasi) appState.meta.rekeningKoperasi = info.rekeningKoperasi;
        if (authViewMode === 'register') renderApp();
      }
      kmpSetStatus('synced');
      return;
    }
    if (!token) return kmpSessionExpired();
    const res = await kmpRpc('kmp_get_state', { p_token: token });
    if (token !== kmpToken()) return;
    if (!res?.ok) return kmpSessionExpired();
    kmpSetStatus('synced');
    const version = Number(res.version || 0);
    if (hasInitialCloudPullCompleted && version <= cloudSyncVersion) return;

    if (kmpIsStaff() && !Array.isArray(res.state?.members)) {
      cloudSyncVersion = version;
      hasInitialCloudPullCompleted = true;
      return pushStateToCloudNow();
    }
    const remote = normalizeAndValidateAppState(res.state, createInitialData());
    if (!remote.valid) return kmpSetStatus('error', 'Skema data cloud tidak valid');
    const hadLocalEdits = hasInitialCloudPullCompleted && kmpIsStaff() && cloudSyncTimer;
    const next = hadLocalEdits ? mergeAppStates(appState, remote.state) : remote.state;
    if (!hasInitialCloudPullCompleted) appState = remote.state;
    applyRemoteStateSafely(next, version, showNotification ? 'Data terbaru dari cloud dimuat.' : '');
    hasInitialCloudPullCompleted = true;
    if (hadLocalEdits) scheduleCloudSync();
    updateStatusIndicators();
  } catch (err) {
    kmpSetStatus('error', err.message || 'Koneksi gagal');
  }
};

pushStateToCloudNow = async function (maxRetries = 4) {
  if (!supabaseClient || isApplyingRemoteUpdate || !kmpIsStaff() || !hasInitialCloudPullCompleted) return;
  if (kmpPushing) return scheduleCloudSync();
  kmpPushing = true;
  const token = kmpToken();
  try {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const res = await kmpRpc('kmp_push_state', { p_token: token, p_state: appState, p_expected_version: cloudSyncVersion });
      if (token !== kmpToken()) return;
      if (res?.ok) {
        cloudSyncVersion = Number(res.version);
        // Hash OTP cukup dikirim sekali, supaya OTP yang sudah dipakai tidak aktif lagi
        (appState.members || []).forEach((m) => { if (m.resetToken) delete m.resetToken.otpHash; });
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appState)); } catch (e) {}
        return kmpSetStatus('synced');
      }
      if (res?.auth === false) return kmpSessionExpired();
      if (!res?.conflict) throw new Error(res?.message || 'Ditolak oleh server.');
      const latest = await kmpRpc('kmp_get_state', { p_token: token });
      if (token !== kmpToken()) return;
      if (!latest?.ok) return kmpSessionExpired();
      if (Array.isArray(latest.state?.members)) appState = mergeAppStates(appState, latest.state);
      cloudSyncVersion = Number(latest.version || 0);
    }
    throw new Error('Data sedang diubah perangkat lain, coba lagi.');
  } catch (err) {
    kmpSetStatus('error', err.message || 'Gagal kirim ke cloud');
    showToast(`Gagal menyimpan ke Cloud: ${cloudLastError}`, 'error');
  } finally {
    kmpPushing = false;
  }
};

subscribeRealtimeStateChanges = function () {
  clearInterval(kmpPollTimer);
  kmpPollTimer = setInterval(() => {
    if (authSession && document.visibilityState === 'visible' && !kmpPushing) pullLatestStateFromCloud(false);
  }, 15000);
};

migrateLegacyPlaintextPasswordsInState = async function () {};

// Login staf: setelah berhasil, baru data diunduh
function kmpWrapStaffLogin(original) {
  return async function (e) {
    await original(e);
    if (kmpIsStaff()) {
      clearTimeout(cloudSyncTimer);
      cloudSyncTimer = null;
      hasInitialCloudPullCompleted = false;
      cloudSyncVersion = 0;
      await pullLatestStateFromCloud();
    }
  };
}
handleKasirLogin = kmpWrapStaffLogin(handleKasirLogin);
handleManajerLogin = kmpWrapStaffLogin(handleManajerLogin);
handlePengurusLogin = kmpWrapStaffLogin(handlePengurusLogin);

logoutUser = function (reasonMsg = '') {
  const token = kmpToken();
  if (token && supabaseClient) {
    const pending = kmpIsStaff() && cloudSyncTimer && hasInitialCloudPullCompleted
      ? kmpRpc('kmp_push_state', { p_token: token, p_state: appState, p_expected_version: cloudSyncVersion })
      : Promise.resolve();
    pending.catch(() => {}).then(() => kmpRpc('kmp_logout', { p_token: token })).catch(() => {});
  }
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = null;
  hasInitialCloudPullCompleted = false;
  cloudSyncVersion = 0;
  authSession = null;
  saveAuthSession();
  // Jangan tinggalkan data koperasi di perangkat setelah keluar
  appState = createInitialData();
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  authViewMode = 'login';
  closeModal(true);
  if (reasonMsg) showToast(reasonMsg, 'warning');
  renderApp();
  pullLatestStateFromCloud();
};

handleAnggotaLogin = async function (e) {
  e.preventDefault();
  const identifier = document.getElementById('login-anggota-id').value.trim();
  const password = document.getElementById('login-anggota-pass').value;
  try {
    const res = await kmpRpc('kmp_member_login', { p_identifier: identifier, p_password: password });
    if (res?.pending) {
      appState.pendingRegistrations = [res.pending];
      currentPendingRegistrationId = res.pending.id;
      authViewMode = 'pending-status';
      renderApp();
      return;
    }
    if (!res?.ok) return showToast(res?.message || 'Login gagal.', 'error');
    authSession = { role: 'anggota', memberId: res.id, nama: res.nama, username: res.nomor, memberToken: res.session_token };
    saveAuthSession();
    hasInitialCloudPullCompleted = false;
    cloudSyncVersion = 0;
    await pullLatestStateFromCloud();
    if (authSession) showToast(`Selamat datang, ${res.nama}!`, 'success');
  } catch (err) {
    showToast(`Gagal terhubung ke server: ${err.message}`, 'error');
  }
};

handleMemberOtpResetSubmit = async function (e) {
  e.preventDefault();
  const identifier = document.getElementById('otp-reset-id').value.trim();
  const otp = document.getElementById('otp-reset-code').value.trim();
  const newPass = document.getElementById('otp-reset-newpass').value;
  if (newPass.length < 8) return showToast('Kata sandi baru minimal 8 karakter.', 'error');
  if (newPass !== document.getElementById('otp-reset-confirmpass').value) return showToast('Konfirmasi kata sandi baru tidak cocok.', 'error');
  try {
    const res = await kmpRpc('kmp_reset_password', { p_identifier: identifier, p_otp: otp, p_new_password: newPass });
    if (!res?.ok) return showToast(res?.message || 'Reset gagal.', 'error');
    authViewMode = 'login';
    renderApp();
    showToast('Kata sandi berhasil diperbarui! Silakan login dengan kata sandi baru Anda.', 'success');
  } catch (err) {
    showToast(`Gagal terhubung ke server: ${err.message}`, 'error');
  }
};

handleSelfRegistrationSubmit = async function (e) {
  e.preventDefault();
  captureRegistrationInputsToDraft();
  const d = registrationDraft;
  const passwordEl = document.getElementById('reg-password');
  const password = String(passwordEl?.value || '');
  const nik = sanitizeNikInput(d.nik);
  if (nik.length !== 16) return showToast('NIK wajib tepat 16 digit angka.', 'error');
  if (password.length < 8) return showToast('Kata sandi minimal 8 karakter demi keamanan akun.', 'error');
  try {
    const res = await kmpRpc('kmp_register', {
      p_data: {
        nik,
        namaLengkap: String(d.namaLengkap || '').trim(),
        tempatLahir: String(d.tempatLahir || '').trim(),
        tanggalLahir: String(d.tanggalLahir || '').trim(),
        jenisKelamin: d.jenisKelamin || 'Laki-laki',
        alamat: String(d.alamat || '').trim(),
        noHp: String(d.noHp || '').trim(),
        email: String(d.email || '').trim(),
        metodePembayaran: d.metodePembayaran || 'Tunai'
      },
      p_password: password
    });
    if (!res?.ok) return showToast(res?.message || 'Pendaftaran gagal.', 'error');
    if (passwordEl) passwordEl.value = '';
    clearRegistrationDraft();
    appState.pendingRegistrations = [res.record];
    currentPendingRegistrationId = res.record.id;
    authViewMode = 'pending-status';
    renderApp();
    showToast('Pendaftaran anggota berhasil dikirim ke Pengurus!', 'success');
  } catch (err) {
    showToast(`Gagal terhubung ke server: ${err.message}`, 'error');
  }
};

submitMemberSelfChangePassword = async function (e) {
  e.preventDefault();
  const oldPwd = document.getElementById('self-pwd-old').value;
  const newPwd = document.getElementById('self-pwd-new').value;
  if (newPwd.length < 8) return showToast('Kata sandi baru minimal 8 karakter.', 'error');
  if (newPwd !== document.getElementById('self-pwd-confirm').value) return showToast('Konfirmasi kata sandi baru tidak cocok.', 'error');
  try {
    const res = await kmpRpc('kmp_change_password', { p_token: kmpToken(), p_old: oldPwd, p_new: newPwd });
    if (res?.auth === false) return kmpSessionExpired();
    if (!res?.ok) return showToast(res?.message || 'Gagal mengubah kata sandi.', 'error');
    authSession.memberToken = res.session_token;
    saveAuthSession();
    closeModal(true);
    showToast('Kata sandi akun Anda berhasil diperbarui.', 'success');
  } catch (err) {
    showToast(`Gagal terhubung ke server: ${err.message}`, 'error');
  }
};
