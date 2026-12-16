(function () {
  const TOKEN_KEY = 'ejurnal_session_token';
  const CFG_OVERRIDE_KEY = 'ejurnal_supabase_override';

  const state = {
    user: null,
    settings: null,
    token: localStorage.getItem(TOKEN_KEY) || '',
    activeTab: null,
    selectedDate: getLocalToday(),
    selectedMonth: getLocalToday().slice(0, 7)
  };

  const PERIOD_TIMES = {
    1: { start: '07:00', end: '07:45' },
    2: { start: '07:45', end: '08:30' },
    3: { start: '08:30', end: '09:15' },
    4: { start: '09:30', end: '10:15' },
    5: { start: '10:15', end: '11:00' },
    6: { start: '11:00', end: '11:45' },
    7: { start: '12:15', end: '13:00' },
    8: { start: '13:00', end: '13:45' },
    9: { start: '13:45', end: '14:30' },
    10: { start: '14:30', end: '15:15' }
  };

  const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const MENU_BY_ROLE = {
    guru: [
      { id: 'guru-dashboard', label: 'Jadwal & Jurnal Hari Ini', sub: 'Isi kehadiran masuk kelas, materi yang diajarkan, dan keterangan pembelajaran' },
      { id: 'guru-schedules', label: 'Jadwal Mengajar Saya', sub: 'Daftar lengkap jadwal mengajar mingguan' },
      { id: 'guru-history', label: 'Riwayat Jurnal Mengajar', sub: 'Lihat riwayat materi dan catatan pemeriksaan Kepala Sekolah' }
    ],
    kepsek: [
      { id: 'kepsek-monitoring', label: 'Pemantauan Guru', sub: 'Pantau guru yang sedang mengajar, sudah, atau belum masuk kelas' },
      { id: 'kepsek-journals', label: 'Jurnal & Periksa Materi', sub: 'Lihat jurnal mengajar setiap guru dan periksa materi' },
      { id: 'kepsek-recap', label: 'Rekap Harian & Bulanan', sub: 'Rekapitulasi kegiatan mengajar harian dan bulanan' }
    ],
    admin: [
      { id: 'admin-reports', label: 'Laporan Monitoring', sub: 'Buat, cetak, dan ekspor laporan monitoring mengajar guru' },
      { id: 'admin-teachers', label: 'Data Guru', sub: 'Kelola daftar data guru aktif' },
      { id: 'admin-subjects-classes', label: 'Mapel & Kelas', sub: 'Kelola mata pelajaran dan rombongan kelas' },
      { id: 'admin-schedules', label: 'Atur Jadwal Mengajar', sub: 'Susun jadwal mengajar guru dan kelas per hari & jam ke' },
      { id: 'admin-users', label: 'Akun Pengguna', sub: 'Kelola akun login Guru, Kepala Sekolah, dan Admin' },
      { id: 'admin-settings', label: 'Pengaturan Sekolah', sub: 'Identitas sekolah, tahun ajaran, dan semester' }
    ]
  };

  function normalizeSupabaseUrl(raw) {
    let u = String(raw || '').replace(/\s+/g, '').replace(/\/+$/, '');
    if (!u) return '';
    const dashMatch = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
    if (dashMatch) {
      u = `https://${dashMatch[1]}.supabase.co`;
    }
    if (!/^https?:\/\//i.test(u)) {
      u = `https://${u}`;
    } else if (/^http:\/\//i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(u)) {
      u = u.replace(/^http:\/\//i, 'https://');
    }
    u = u.replace(/\/rest\/v1.*$/i, '').replace(/\/+$/, '');
    return u;
  }

  function getConfig() {
    const fileCfg = window.EJURNAL_CONFIG || {};
    const fileUrl = normalizeSupabaseUrl(fileCfg.SUPABASE_URL || '');
    const fileKey = String(fileCfg.SUPABASE_ANON_KEY || '').replace(/\s+/g, '');
    const fileConfigured = Boolean(
      fileUrl && fileKey && !fileUrl.includes('YOUR_PROJECT_ID') && !fileKey.includes('YOUR_SUPABASE_ANON_KEY')
    );

    if (fileConfigured) {
      localStorage.removeItem(CFG_OVERRIDE_KEY);
      return { url: fileUrl, key: fileKey, configured: true, hasOverride: false };
    }

    let override = {};
    try {
      override = JSON.parse(localStorage.getItem(CFG_OVERRIDE_KEY) || '{}');
    } catch {
      override = {};
    }
    const url = normalizeSupabaseUrl(override.SUPABASE_URL || '');
    const key = String(override.SUPABASE_ANON_KEY || '').replace(/\s+/g, '');
    const configured = Boolean(
      url && key && !url.includes('YOUR_PROJECT_ID') && !key.includes('YOUR_SUPABASE_ANON_KEY')
    );
    return { url, key, configured, hasOverride: Boolean(override.SUPABASE_URL || override.SUPABASE_ANON_KEY) };
  }

  function getLocalToday() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  async function rpc(fnName, params = {}) {
    const cfg = getConfig();
    if (!cfg.configured) {
      throw new Error('Konfigurasi Supabase (URL & Anon Key) belum diisi di docs/js/config.js.');
    }

    const headers = {
      'Content-Type': 'application/json',
      apikey: cfg.key
    };
    if (cfg.key.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${cfg.key}`;
    }

    let res;
    try {
      res = await fetch(`${cfg.url}/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(params)
      });
    } catch (netErr) {
      if (cfg.hasOverride) {
        const warn = document.getElementById('config-warning');
        if (warn) {
          document.getElementById('cfg-url').value = cfg.url;
          document.getElementById('cfg-key').value = cfg.key;
          warn.classList.remove('hidden');
        }
      }
      throw new Error(
        `Gagal terhubung ke Supabase (${cfg.url}). Periksa: 1) Project URL benar (format https://xxxx.supabase.co), 2) Koneksi internet HP aktif (coba matikan VPN/Private DNS/AdBlock), 3) Proyek Supabase tidak sedang di-pause. [${netErr.message}]`
      );
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const rawMsg = data?.message || data?.hint || `Gagal memanggil layanan (${res.status}).`;
      const cleanMsg = rawMsg.replace(/^(AUTH_REQUIRED|FORBIDDEN):\s*/i, '');
      if (rawMsg.startsWith('AUTH_REQUIRED:') && state.user) {
        state.user = null;
        state.token = '';
        localStorage.removeItem(TOKEN_KEY);
        renderAuthScreen();
      }
      throw new Error(cleanMsg);
    }
    return data;
  }

  function statusBadge(status) {
    if (status === 'hadir') return '<span class="badge badge-success">Hadir / Selesai</span>';
    if (status === 'sedang_mengajar') return '<span class="badge badge-info">Sedang Mengajar</span>';
    if (status === 'tidak_terlaksana') return '<span class="badge badge-danger">Tidak Terlaksana</span>';
    return '<span class="badge badge-warning">Belum Masuk / Belum Diisi</span>';
  }

  function periodBadge(periodNum, isLive = false) {
    return isLive
      ? `<span class="badge badge-live">Jam ke-${periodNum} (Berlangsung)</span>`
      : `<span class="badge badge-muted">Jam ke-${periodNum}</span>`;
  }

  function timeToMinutes(hhmm) {
    const parts = String(hhmm || '').split(':');
    if (parts.length !== 2) return null;
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }

  function getMonitoringTimeContext(schedules, date) {
    const today = getLocalToday();
    const now = new Date();
    const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const nowMins = timeToMinutes(nowHHMM);
    const isToday = date === today;
    const isPast = date < today;
    const isFuture = date > today;

    const activePeriods = new Set();
    if (isToday) {
      for (const s of schedules) {
        const st = timeToMinutes(s.start_time);
        const en = timeToMinutes(s.end_time);
        if (st !== null && en !== null && nowMins >= st && nowMins <= en) {
          activePeriods.add(Number(s.period_number));
        }
      }
      if (activePeriods.size === 0) {
        for (const [p, t] of Object.entries(PERIOD_TIMES)) {
          const st = timeToMinutes(t.start);
          const en = timeToMinutes(t.end);
          if (nowMins >= st && nowMins <= en) {
            activePeriods.add(Number(p));
          }
        }
      }
    }

    return { isToday, isPast, isFuture, nowHHMM, nowMins, activePeriods };
  }

  function isSessionLive(s, timeCtx) {
    if (!timeCtx.isToday) return false;
    const st = timeToMinutes(s.start_time);
    const en = timeToMinutes(s.end_time);
    return st !== null && en !== null && timeCtx.nowMins >= st && timeCtx.nowMins <= en;
  }

  function renderKepsekEntryStatus(s, timeCtx) {
    const live = isSessionLive(s, timeCtx);
    if (s.journal_status === 'hadir' || s.journal_status === 'sedang_mengajar') {
      let checkInInfo = '';
      if (s.check_in_time) {
        const startMins = timeToMinutes(s.start_time);
        const inMins = timeToMinutes(s.check_in_time);
        let punctuality = '';
        if (startMins !== null && inMins !== null) {
          const diff = inMins - startMins;
          punctuality = diff <= 5
            ? '<span class="badge badge-success">Tepat Waktu</span>'
            : `<span class="badge badge-warning">Telat ${diff} mnt</span>`;
        }
        checkInInfo = `
          <span class="badge badge-primary">Masuk Jam ke-${s.period_number} &bull; ${esc(s.check_in_time)}</span>
          ${punctuality}
        `;
      } else {
        checkInInfo = `<small class="subtitle">Masuk di Jam ke-${s.period_number}</small>`;
      }
      return `<div class="status-stack">${statusBadge(s.journal_status)}${checkInInfo}</div>`;
    }

    if (s.journal_status === 'tidak_terlaksana') {
      return `<div class="status-stack">${statusBadge(s.journal_status)}<small class="subtitle">Jam ke-${s.period_number}</small></div>`;
    }

    const startMins = timeToMinutes(s.start_time);
    if (timeCtx.isFuture || (timeCtx.isToday && startMins !== null && timeCtx.nowMins < startMins)) {
      return `<div class="status-stack"><span class="badge badge-muted">Belum Dimulai</span><small class="subtitle">Masuk Jam ke-${s.period_number} (${esc(s.start_time)})</small></div>`;
    }
    if (live) {
      return `<div class="status-stack"><span class="badge badge-warning">Jam ke-${s.period_number} Berlangsung &bull; Belum Masuk</span><small class="subtitle">Seharusnya masuk ${esc(s.start_time)}</small></div>`;
    }
    return `<div class="status-stack"><span class="badge badge-danger">Jam ke-${s.period_number} Lewat &bull; Belum Masuk</span><small class="subtitle">Jadwal ${esc(s.start_time)}-${esc(s.end_time)}</small></div>`;
  }

  function roleLabel(role) {
    if (role === 'admin') return 'Admin / Kurikulum';
    if (role === 'kepsek') return 'Kepala Sekolah';
    return 'Guru';
  }

  // === MODAL ===
  function openModal(title, htmlContent) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = htmlContent;
    document.getElementById('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  }

  // === INIT & AUTH ===
  async function init() {
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
    });

    document.getElementById('btn-save-cfg').addEventListener('click', async () => {
      const rawUrl = document.getElementById('cfg-url').value;
      const url = normalizeSupabaseUrl(rawUrl);
      const key = document.getElementById('cfg-key').value.replace(/\s+/g, '');
      const errBox = document.getElementById('login-error');
      errBox.classList.add('hidden');

      if (!url || !key) {
        showToast('URL dan Anon Key Supabase wajib diisi.', 'error');
        return;
      }
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
        errBox.textContent = `Format Project URL tidak valid (${url}). Gunakan Project URL dari Supabase Settings -> API, contoh: https://abcdefgh.supabase.co`;
        errBox.classList.remove('hidden');
        return;
      }

      document.getElementById('cfg-url').value = url;
      localStorage.setItem(CFG_OVERRIDE_KEY, JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key }));
      document.getElementById('config-warning').classList.add('hidden');
      showToast('Koneksi Supabase tersimpan di browser ini. Silakan login.');
    });

    document.getElementById('btn-logout').addEventListener('click', async () => {
      if (state.token) {
        await rpc('rpc_logout', { p_token: state.token }).catch(() => {});
      }
      state.user = null;
      state.token = '';
      localStorage.removeItem(TOKEN_KEY);
      renderAuthScreen();
      showToast('Anda telah keluar dari E-JURNAL GURU.');
    });

    document.getElementById('btn-change-password').addEventListener('click', openChangePasswordModal);

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;
      const errBox = document.getElementById('login-error');
      errBox.classList.add('hidden');

      try {
        const res = await rpc('rpc_login', { p_username: username, p_password: password });
        state.token = res.token;
        state.user = res.user;
        state.settings = res.settings;
        localStorage.setItem(TOKEN_KEY, state.token);
        onLoggedIn();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    });

    const cfg = getConfig();
    if (!cfg.configured) {
      document.getElementById('config-warning').classList.remove('hidden');
      renderAuthScreen();
      return;
    }

    if (!state.token) {
      renderAuthScreen();
      return;
    }

    try {
      const me = await rpc('rpc_me', { p_token: state.token });
      state.user = me.user;
      state.settings = me.settings;
      onLoggedIn();
    } catch {
      state.token = '';
      localStorage.removeItem(TOKEN_KEY);
      renderAuthScreen();
    }
  }

  function renderAuthScreen() {
    document.getElementById('login-view').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    const cfg = getConfig();
    document.getElementById('config-warning').classList.toggle('hidden', cfg.configured);
  }

  function onLoggedIn() {
    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');

    document.getElementById('user-display-name').textContent = state.user.teacher_name || state.user.full_name;
    document.getElementById('user-role-badge').textContent = roleLabel(state.user.role);
    document.getElementById('user-avatar').textContent = (state.user.full_name || 'U').charAt(0).toUpperCase();

    if (state.settings) {
      document.getElementById('sidebar-school-name').textContent = state.settings.school_name || 'E-JURNAL GURU';
    }

    const todayLabel = new Date().toLocaleDateString('id-ID', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
    document.getElementById('topbar-date').textContent = todayLabel;

    const menus = MENU_BY_ROLE[state.user.role] || [];
    state.activeTab = menus[0]?.id || null;
    renderSidebar(menus);
    renderActiveTab();
  }

  function renderSidebar(menus) {
    const nav = document.getElementById('sidebar-nav');
    nav.innerHTML = `<div class="nav-section">Menu ${esc(roleLabel(state.user.role))}</div>` +
      menus.map((m) => `
        <button type="button" class="nav-item ${state.activeTab === m.id ? 'active' : ''}" data-tab="${m.id}">
          <span>${esc(m.label)}</span>
        </button>
      `).join('');

    nav.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        document.getElementById('sidebar').classList.remove('open');
        renderSidebar(menus);
        renderActiveTab();
      });
    });
  }

  function renderActiveTab() {
    const menus = MENU_BY_ROLE[state.user.role] || [];
    const current = menus.find((m) => m.id === state.activeTab) || menus[0];
    if (current) {
      document.getElementById('page-title').textContent = current.label;
      document.getElementById('page-subtitle').textContent = current.sub;
    }

    const main = document.getElementById('main-content');
    main.innerHTML = '<div class="card"><div class="card-body">Memuat data...</div></div>';

    switch (state.activeTab) {
      case 'guru-dashboard': return renderGuruDashboard();
      case 'guru-schedules': return renderGuruSchedules();
      case 'guru-history': return renderGuruHistory();
      case 'kepsek-monitoring': return renderKepsekMonitoring();
      case 'kepsek-journals': return renderKepsekJournals();
      case 'kepsek-recap': return renderKepsekRecap();
      case 'admin-reports': return renderAdminReports();
      case 'admin-teachers': return renderAdminTeachers();
      case 'admin-subjects-classes': return renderAdminSubjectsClasses();
      case 'admin-schedules': return renderAdminSchedules();
      case 'admin-users': return renderAdminUsers();
      case 'admin-settings': return renderAdminSettings();
    }
  }

  function openChangePasswordModal() {
    openModal('Ganti Password Akun', `
      <form id="form-change-pass" class="form-stack">
        <div class="form-group">
          <label>Password Lama</label>
          <input type="password" name="oldPassword" required />
        </div>
        <div class="form-group">
          <label>Password Baru (min. 4 karakter)</label>
          <input type="password" name="newPassword" minlength="4" required />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Password</button>
        </div>
      </form>
    `);

    document.getElementById('form-change-pass').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_change_password', {
          p_token: state.token,
          p_old_password: fd.get('oldPassword'),
          p_new_password: fd.get('newPassword')
        });
        closeModal();
        showToast(res.message);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // =========================================================================
  // 1. PANEL GURU
  // =========================================================================
  async function renderGuruDashboard() {
    const main = document.getElementById('main-content');
    try {
      const data = await rpc('rpc_guru_dashboard', {
        p_token: state.token,
        p_date: state.selectedDate
      });
      const { date, dayName, schedules, summary } = data;

      main.innerHTML = `
        <div class="card">
          <div class="card-body filter-bar">
            <div class="form-group">
              <label>Pilih Tanggal Mengajar</label>
              <input type="date" id="guru-date-picker" value="${esc(date)}" />
            </div>
            <div>
              <span class="badge badge-primary">Hari: ${esc(dayName)}</span>
            </div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card primary"><div class="stat-label">Total Jadwal Hari Ini</div><div class="stat-value">${summary.totalSchedules}</div></div>
          <div class="stat-card success"><div class="stat-label">Hadir / Selesai</div><div class="stat-value">${summary.hadir}</div></div>
          <div class="stat-card info"><div class="stat-label">Sedang Mengajar</div><div class="stat-value">${summary.sedangMengajar}</div></div>
          <div class="stat-card danger"><div class="stat-label">Tidak Terlaksana</div><div class="stat-value">${summary.tidakTerlaksana}</div></div>
          <div class="stat-card warning"><div class="stat-label">Belum Diisi</div><div class="stat-value">${summary.belumDiisi}</div></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Jadwal Mengajar Hari ${esc(dayName)} (${esc(date)})</h3>
          </div>
          <div class="table-wrap">
            ${schedules.length === 0 ? '<div class="empty-state">Tidak ada jadwal mengajar pada hari ini.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Jam Ke</th>
                    <th>Waktu</th>
                    <th>Kelas &amp; Ruang</th>
                    <th>Mata Pelajaran</th>
                    <th>Status &amp; Masuk Kelas</th>
                    <th>Materi / Keterangan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${schedules.map((s) => `
                      <tr>
                        <td>${periodBadge(s.period_number)}</td>
                        <td>${esc(s.start_time)} - ${esc(s.end_time)}</td>
                        <td><strong>${esc(s.class_name)}</strong><br><small class="subtitle">${esc(s.room || '-')}</small></td>
                        <td><strong>${esc(s.subject_name)}</strong><br><small class="subtitle">${esc(s.subject_code)}</small></td>
                        <td>
                          ${statusBadge(s.journal_status)}
                          ${s.check_in_time ? `<br><small class="subtitle">Masuk: ${esc(s.check_in_time)}</small>` : ''}
                        </td>
                        <td>
                          ${s.journal_status === 'tidak_terlaksana'
                            ? `<span style="color:#b91c1c"><strong>Alasan:</strong> ${esc(s.unexecuted_reason)}</span>`
                            : (s.material_topic
                              ? `<strong>${esc(s.material_topic)}</strong><br><small class="subtitle">${esc(s.learning_method || '')} | Hadir: ${s.students_present}, Absen: ${s.students_absent}</small>`
                              : '<span class="subtitle">Belum ada materi diisi</span>')}
                          ${s.verified_by_kepsek ? `<br><span class="badge badge-success">Diperiksa Kepsek</span>` : ''}
                        </td>
                        <td>
                          <div class="actions-cell">
                            ${!s.journal_status || s.journal_status === 'tidak_terlaksana'
                              ? `<button type="button" class="btn btn-success btn-sm btn-checkin" data-id="${s.id}">Masuk Kelas</button>`
                              : ''}
                            <button type="button" class="btn btn-primary btn-sm btn-open-journal" data-id="${s.id}" data-mode="hadir">
                              ${s.journal_id ? 'Edit Jurnal' : 'Isi Jurnal & Materi'}
                            </button>
                            <button type="button" class="btn btn-danger btn-sm btn-open-journal" data-id="${s.id}" data-mode="tidak_terlaksana">
                              Tidak Terlaksana
                            </button>
                          </div>
                        </td>
                      </tr>
                    `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;

      document.getElementById('guru-date-picker').addEventListener('change', (e) => {
        state.selectedDate = e.target.value || getLocalToday();
        renderGuruDashboard();
      });

      document.querySelectorAll('.btn-checkin').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const res = await rpc('rpc_guru_checkin', {
              p_token: state.token,
              p_schedule_id: Number(btn.dataset.id),
              p_date: date,
              p_check_in_time: new Date().toTimeString().slice(0, 5)
            });
            showToast(res.message);
            renderGuruDashboard();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      document.querySelectorAll('.btn-open-journal').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sched = schedules.find((x) => String(x.id) === String(btn.dataset.id));
          if (sched) openGuruJournalModal(sched, date, btn.dataset.mode);
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  function openGuruJournalModal(sched, date, defaultMode) {
    const initialStatus = defaultMode === 'tidak_terlaksana'
      ? 'tidak_terlaksana'
      : (sched.journal_status && sched.journal_status !== 'tidak_terlaksana' ? sched.journal_status : 'hadir');

    openModal(`Jurnal Mengajar - Jam ke-${sched.period_number} (${sched.class_name})`, `
      <div class="alert alert-info" style="margin-bottom:14px">
        <strong>${esc(sched.subject_name)}</strong> | Kelas <strong>${esc(sched.class_name)}</strong> | Tanggal ${esc(date)} (${esc(sched.start_time)} - ${esc(sched.end_time)})
      </div>
      <form id="form-guru-journal" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>Status Pembelajaran</label>
            <select name="status" id="journal-status-select">
              <option value="hadir" ${initialStatus === 'hadir' ? 'selected' : ''}>Hadir / Selesai Mengajar</option>
              <option value="sedang_mengajar" ${initialStatus === 'sedang_mengajar' ? 'selected' : ''}>Sedang Mengajar di Kelas</option>
              <option value="tidak_terlaksana" ${initialStatus === 'tidak_terlaksana' ? 'selected' : ''}>Pembelajaran Tidak Terlaksana</option>
            </select>
          </div>
          <div class="form-group" id="group-checkin-time">
            <label>Jam Masuk Kelas</label>
            <input type="time" name="checkInTime" value="${esc(sched.check_in_time || new Date().toTimeString().slice(0, 5))}" />
          </div>
        </div>

        <div id="section-terlaksana" class="form-stack">
          <div class="form-group">
            <label>Materi yang Diajarkan *</label>
            <textarea name="materialTopic" rows="3" placeholder="Tuliskan materi/topik pembelajaran yang disampaikan...">${esc(sched.material_topic || '')}</textarea>
          </div>
          <div class="form-grid">
            <div class="form-group">
              <label>Metode / Aktivitas Pembelajaran</label>
              <input type="text" name="learningMethod" value="${esc(sched.learning_method || '')}" placeholder="Contoh: Diskusi, Praktikum, Ceramah" />
            </div>
            <div class="form-group">
              <label>Jumlah Siswa Hadir</label>
              <input type="number" name="studentsPresent" min="0" value="${sched.students_present || 30}" />
            </div>
            <div class="form-group">
              <label>Jumlah Siswa Tidak Hadir</label>
              <input type="number" name="studentsAbsent" min="0" value="${sched.students_absent || 0}" />
            </div>
          </div>
        </div>

        <div id="section-tidak-terlaksana" class="form-stack hidden">
          <div class="form-group">
            <label>Keterangan / Alasan Pembelajaran Tidak Terlaksana *</label>
            <input type="text" name="unexecutedReason" value="${esc(sched.unexecuted_reason || '')}" placeholder="Contoh: Sakit / Izin / Dinas Luar / Rapat Sekolah / Kegiatan Lomba" />
          </div>
        </div>

        <div class="form-group">
          <label>Catatan Tambahan (Opsional)</label>
          <textarea name="notes" rows="2" placeholder="Catatan kendala, tugas pengganti, atau tindak lanjut...">${esc(sched.notes || '')}</textarea>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Jurnal</button>
        </div>
      </form>
    `);

    const statusSel = document.getElementById('journal-status-select');
    const toggleFields = () => {
      const isTidak = statusSel.value === 'tidak_terlaksana';
      document.getElementById('section-terlaksana').classList.toggle('hidden', isTidak);
      document.getElementById('group-checkin-time').classList.toggle('hidden', isTidak);
      document.getElementById('section-tidak-terlaksana').classList.toggle('hidden', !isTidak);
    };
    statusSel.addEventListener('change', toggleFields);
    toggleFields();

    document.getElementById('form-guru-journal').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_guru_save_journal', {
          p_token: state.token,
          p_schedule_id: Number(sched.id),
          p_journal_date: date,
          p_status: fd.get('status'),
          p_check_in_time: fd.get('checkInTime') || '',
          p_material_topic: fd.get('materialTopic') || '',
          p_learning_method: fd.get('learningMethod') || '',
          p_notes: fd.get('notes') || '',
          p_unexecuted_reason: fd.get('unexecutedReason') || '',
          p_students_present: Number(fd.get('studentsPresent') || 0),
          p_students_absent: Number(fd.get('studentsAbsent') || 0)
        });
        closeModal();
        showToast(res.message);
        renderGuruDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function openBatch45Modal(jam45List, date) {
    openModal('Pengisian Jurnal Jam ke-4 & Jam ke-5', `
      <form id="form-batch-45" class="form-stack">
        <div class="form-group">
          <label>Pilih Sesi Jam ke-4 / Jam ke-5 (${esc(date)})</label>
          <div class="form-stack" style="gap:8px; padding:10px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0">
            ${jam45List.map((s) => `
              <label style="display:flex; align-items:center; gap:8px; font-weight:500;">
                <input type="checkbox" name="scheduleIds" value="${s.id}" checked style="width:auto;" />
                <span><strong>Jam ke-${s.period_number}</strong> (${esc(s.start_time)}-${esc(s.end_time)}) &mdash; ${esc(s.class_name)} | ${esc(s.subject_name)}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Status Pembelajaran</label>
            <select name="status" id="batch45-status">
              <option value="hadir">Hadir / Terlaksana</option>
              <option value="sedang_mengajar">Sedang Mengajar</option>
              <option value="tidak_terlaksana">Tidak Terlaksana</option>
            </select>
          </div>
          <div class="form-group" id="batch45-time-group">
            <label>Jam Masuk Kelas</label>
            <input type="time" name="checkInTime" value="09:30" />
          </div>
        </div>

        <div id="batch45-terlaksana" class="form-stack">
          <div class="form-group">
            <label>Materi yang Diajarkan (Jam ke-4 &amp; ke-5) *</label>
            <textarea name="materialTopic" rows="3" placeholder="Tuliskan materi yang disampaikan pada Jam ke-4 & ke-5..."></textarea>
          </div>
          <div class="form-grid">
            <div class="form-group">
              <label>Metode Pembelajaran</label>
              <input type="text" name="learningMethod" placeholder="Contoh: Praktikum / Diskusi" />
            </div>
            <div class="form-group">
              <label>Siswa Hadir</label>
              <input type="number" name="studentsPresent" min="0" value="32" />
            </div>
            <div class="form-group">
              <label>Siswa Absen</label>
              <input type="number" name="studentsAbsent" min="0" value="0" />
            </div>
          </div>
        </div>

        <div id="batch45-tidak" class="form-stack hidden">
          <div class="form-group">
            <label>Keterangan Pembelajaran Tidak Terlaksana *</label>
            <input type="text" name="unexecutedReason" placeholder="Tuliskan alasan pembelajaran Jam ke-4/5 tidak terlaksana..." />
          </div>
        </div>

        <div class="form-group">
          <label>Catatan</label>
          <textarea name="notes" rows="2" placeholder="Catatan tambahan..."></textarea>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Jurnal Jam ke-4 &amp; ke-5</button>
        </div>
      </form>
    `);

    const sel = document.getElementById('batch45-status');
    const toggle = () => {
      const isTidak = sel.value === 'tidak_terlaksana';
      document.getElementById('batch45-terlaksana').classList.toggle('hidden', isTidak);
      document.getElementById('batch45-time-group').classList.toggle('hidden', isTidak);
      document.getElementById('batch45-tidak').classList.toggle('hidden', !isTidak);
    };
    sel.addEventListener('change', toggle);

    document.getElementById('form-batch-45').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const scheduleIds = fd.getAll('scheduleIds').map((x) => Number(x));
      try {
        const res = await rpc('rpc_guru_batch_45', {
          p_token: state.token,
          p_schedule_ids: scheduleIds,
          p_journal_date: date,
          p_status: fd.get('status'),
          p_check_in_time: fd.get('checkInTime') || '',
          p_material_topic: fd.get('materialTopic') || '',
          p_learning_method: fd.get('learningMethod') || '',
          p_notes: fd.get('notes') || '',
          p_unexecuted_reason: fd.get('unexecutedReason') || '',
          p_students_present: Number(fd.get('studentsPresent') || 0),
          p_students_absent: Number(fd.get('studentsAbsent') || 0)
        });
        closeModal();
        showToast(res.message);
        renderGuruDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function renderGuruSchedules() {
    const main = document.getElementById('main-content');
    try {
      const { schedules } = await rpc('rpc_guru_schedules', { p_token: state.token });
      main.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Daftar Jadwal Mengajar Mingguan</h3>
            <span class="badge badge-primary">Total: ${schedules.length} Jam Mengajar</span>
          </div>
          <div class="table-wrap">
            ${schedules.length === 0 ? '<div class="empty-state">Belum ada jadwal mengajar yang diatur untuk Anda.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Hari</th>
                    <th>Jam Ke</th>
                    <th>Waktu</th>
                    <th>Mata Pelajaran</th>
                    <th>Kelas</th>
                    <th>Ruang</th>
                  </tr>
                </thead>
                <tbody>
                  ${schedules.map((s) => `
                    <tr>
                      <td><strong>${esc(s.day_of_week)}</strong></td>
                      <td>${periodBadge(s.period_number)}</td>
                      <td>${esc(s.start_time)} - ${esc(s.end_time)}</td>
                      <td>${esc(s.subject_name)} (${esc(s.subject_code)})</td>
                      <td><strong>${esc(s.class_name)}</strong></td>
                      <td>${esc(s.room || '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  async function renderGuruHistory(filters = {}) {
    const main = document.getElementById('main-content');
    const month = filters.month ?? state.selectedMonth;
    const status = filters.status ?? '';
    const period = filters.period ?? '';

    try {
      const { journals } = await rpc('rpc_guru_journals', {
        p_token: state.token,
        p_month: month || null,
        p_status: status || null,
        p_period: period || null
      });
      main.innerHTML = `
        <div class="card">
          <div class="card-body filter-bar">
            <div class="form-group">
              <label>Bulan</label>
              <input type="month" id="hist-month" value="${esc(month)}" />
            </div>
            <div class="form-group">
              <label>Status</label>
              <select id="hist-status">
                <option value="">Semua Status</option>
                <option value="hadir" ${status === 'hadir' ? 'selected' : ''}>Hadir / Selesai</option>
                <option value="sedang_mengajar" ${status === 'sedang_mengajar' ? 'selected' : ''}>Sedang Mengajar</option>
                <option value="tidak_terlaksana" ${status === 'tidak_terlaksana' ? 'selected' : ''}>Tidak Terlaksana</option>
              </select>
            </div>
            <div class="form-group">
              <label>Filter Jam Pelajaran</label>
              <select id="hist-period">
                <option value="">Semua Jam</option>
                ${[1,2,3,4,5,6,7,8,9,10].map((p) => `<option value="${p}" ${String(period) === String(p) ? 'selected' : ''}>Jam ke-${p}</option>`).join('')}
              </select>
            </div>
            <button type="button" class="btn btn-primary" id="btn-filter-hist">Terapkan</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Riwayat Jurnal Mengajar (${journals.length} catatan)</h3>
          </div>
          <div class="table-wrap">
            ${journals.length === 0 ? '<div class="empty-state">Tidak ada riwayat jurnal pada filter ini.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Jam Ke</th>
                    <th>Kelas &amp; Mapel</th>
                    <th>Status</th>
                    <th>Materi / Keterangan</th>
                    <th>Pemeriksaan Kepsek</th>
                  </tr>
                </thead>
                <tbody>
                  ${journals.map((j) => `
                    <tr>
                      <td><strong>${esc(j.journal_date)}</strong><br><small class="subtitle">${esc(j.day_of_week)}</small></td>
                      <td>${periodBadge(j.period_number)}<br><small class="subtitle">${esc(j.start_time)}-${esc(j.end_time)}</small></td>
                      <td><strong>${esc(j.class_name)}</strong><br>${esc(j.subject_name)}</td>
                      <td>${statusBadge(j.status)}${j.check_in_time ? `<br><small class="subtitle">Masuk: ${esc(j.check_in_time)}</small>` : ''}</td>
                      <td>
                        ${j.status === 'tidak_terlaksana'
                          ? `<span style="color:#b91c1c"><strong>Tidak Terlaksana:</strong> ${esc(j.unexecuted_reason)}</span>`
                          : `<strong>${esc(j.material_topic)}</strong><br><small class="subtitle">${esc(j.learning_method || '-')} | Hadir ${j.students_present}, Absen ${j.students_absent}</small>`}
                        ${j.notes ? `<br><small class="subtitle">Catatan: ${esc(j.notes)}</small>` : ''}
                      </td>
                      <td>
                        ${j.verified_by_kepsek
                          ? `<span class="badge badge-success">Sudah Diperiksa</span><br><small class="subtitle">${esc(j.kepsek_note || '-')}</small>`
                          : '<span class="badge badge-muted">Menunggu Pemeriksaan</span>'}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;

      document.getElementById('btn-filter-hist').addEventListener('click', () => {
        renderGuruHistory({
          month: document.getElementById('hist-month').value,
          status: document.getElementById('hist-status').value,
          period: document.getElementById('hist-period').value
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  // =========================================================================
  // 2. PANEL KEPALA SEKOLAH
  // =========================================================================
  async function renderKepsekMonitoring(selectedPeriodFilter = '') {
    const main = document.getElementById('main-content');
    try {
      const data = await rpc('rpc_kepsek_monitoring', {
        p_token: state.token,
        p_date: state.selectedDate
      });
      const { date, dayName, stats, teachingNow, allSchedules, teacherStatusList } = data;
      const timeCtx = getMonitoringTimeContext(allSchedules, date);
      const activePeriodList = Array.from(timeCtx.activePeriods).sort((a, b) => a - b);
      const activeText = timeCtx.isToday
        ? (activePeriodList.length > 0
          ? `Jam Sekarang: ${timeCtx.nowHHMM} &bull; Sedang Jam ke-${activePeriodList.join(', ')}`
          : `Jam Sekarang: ${timeCtx.nowHHMM} &bull; Di luar jam pelajaran aktif`)
        : (timeCtx.isPast ? 'Melihat data tanggal lampau' : 'Melihat jadwal tanggal mendatang');

      const filteredSchedules = allSchedules.filter((s) => {
        if (selectedPeriodFilter === 'live') return isSessionLive(s, timeCtx);
        if (selectedPeriodFilter) return String(s.period_number) === String(selectedPeriodFilter);
        return true;
      });

      main.innerHTML = `
        <div class="card">
          <div class="card-body filter-bar">
            <div class="form-group">
              <label>Tanggal Pemantauan</label>
              <input type="date" id="kepsek-mon-date" value="${esc(date)}" />
            </div>
            <div><span class="badge badge-primary">Hari: ${esc(dayName)}</span></div>
            <div><span class="badge ${activePeriodList.length > 0 ? 'badge-live' : 'badge-muted'}">${activeText}</span></div>
            <button type="button" class="btn btn-secondary" id="btn-refresh-mon">Muat Ulang</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card primary"><div class="stat-label">Total Jadwal Hari Ini</div><div class="stat-value">${stats.totalSchedules}</div></div>
          <div class="stat-card info"><div class="stat-label">Sedang Mengajar</div><div class="stat-value">${stats.teachingNowCount}</div></div>
          <div class="stat-card success"><div class="stat-label">Sudah Masuk Kelas</div><div class="stat-value">${stats.enteredCount}</div></div>
          <div class="stat-card warning"><div class="stat-label">Belum Masuk Kelas</div><div class="stat-value">${stats.notEnteredCount}</div></div>
          <div class="stat-card danger"><div class="stat-label">Tidak Terlaksana</div><div class="stat-value">${stats.unexecutedCount}</div></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Guru yang Sedang Mengajar Saat Ini</h3>
            <span class="badge badge-info">${teachingNow.length} Guru Aktif di Kelas</span>
          </div>
          <div class="table-wrap">
            ${teachingNow.length === 0 ? '<div class="empty-state">Saat ini tidak ada guru yang berstatus sedang mengajar pada tanggal terpilih.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Nama Guru</th>
                    <th>Kelas &amp; Ruang</th>
                    <th>Mata Pelajaran</th>
                    <th>Jam Ke</th>
                    <th>Tanda Jam Masuk</th>
                    <th>Materi Berlangsung</th>
                  </tr>
                </thead>
                <tbody>
                  ${teachingNow.map((t) => {
                    const live = isSessionLive(t, timeCtx);
                    return `
                      <tr class="${live ? 'row-active-period' : ''}">
                        <td><strong>${esc(t.teacher_name)}</strong></td>
                        <td><strong>${esc(t.class_name)}</strong> (${esc(t.room || '-')})</td>
                        <td>${esc(t.subject_name)}</td>
                        <td>${periodBadge(t.period_number, live)}<br><small class="subtitle">${esc(t.start_time)}-${esc(t.end_time)}</small></td>
                        <td><span class="badge badge-primary">Masuk Jam ke-${t.period_number} &bull; ${esc(t.check_in_time || '-')}</span></td>
                        <td>${esc(t.material_topic || 'Sedang berlangsung di kelas')}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Ringkasan Guru Sudah / Belum Masuk Kelas (${esc(dayName)}, ${esc(date)})</h3>
          </div>
          <div class="table-wrap">
            ${teacherStatusList.length === 0 ? '<div class="empty-state">Tidak ada jadwal pelajaran pada hari ini.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Nama Guru</th>
                    <th>Jadwal Jam Mengajar Hari Ini</th>
                    <th>Total</th>
                    <th>Sudah Masuk</th>
                    <th>Sedang Mengajar</th>
                    <th>Belum Masuk</th>
                    <th>Tidak Terlaksana</th>
                  </tr>
                </thead>
                <tbody>
                  ${teacherStatusList.map((g) => {
                    const tScheds = allSchedules.filter((s) => s.teacher_id === g.teacher_id);
                    const periodChips = tScheds.map((s) => {
                      const live = isSessionLive(s, timeCtx);
                      let cls = 'badge-muted';
                      let info = '';
                      if (s.journal_status === 'hadir' || s.journal_status === 'sedang_mengajar') {
                        cls = s.journal_status === 'sedang_mengajar' ? 'badge-info' : 'badge-success';
                        info = s.check_in_time ? ` (${esc(s.check_in_time)})` : '';
                      } else if (s.journal_status === 'tidak_terlaksana') {
                        cls = 'badge-danger';
                        info = ' (Tidak Terlaksana)';
                      } else if (live) {
                        cls = 'badge-warning';
                        info = ' (Berlangsung)';
                      }
                      return `<span class="badge ${cls}">Jam ${s.period_number}${info}</span>`;
                    }).join(' ');
                    return `
                      <tr>
                        <td><strong>${esc(g.teacher_name)}</strong><br><small class="subtitle">${esc(g.specialty || '-')}</small></td>
                        <td><div class="actions-cell">${periodChips || '-'}</div></td>
                        <td>${g.total_sessions}</td>
                        <td><span class="badge badge-success">${g.entered_sessions}</span></td>
                        <td><span class="badge badge-info">${g.teaching_now}</span></td>
                        <td><span class="badge ${g.not_entered_sessions > 0 ? 'badge-warning' : 'badge-muted'}">${g.not_entered_sessions}</span></td>
                        <td><span class="badge ${g.unexecuted_sessions > 0 ? 'badge-danger' : 'badge-muted'}">${g.unexecuted_sessions}</span></td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Detail Jadwal &amp; Kehadiran Masuk Kelas Hari Ini</h3>
            <div class="filter-bar">
              <select id="mon-period-filter" style="width:auto">
                <option value="">Semua Jam (${allSchedules.length})</option>
                ${timeCtx.isToday ? `<option value="live" ${selectedPeriodFilter === 'live' ? 'selected' : ''}>Sedang Berlangsung Sekarang</option>` : ''}
                ${[1,2,3,4,5,6,7,8,9,10].map((p) => `<option value="${p}" ${String(selectedPeriodFilter) === String(p) ? 'selected' : ''}>Jam ke-${p}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="table-wrap">
            ${filteredSchedules.length === 0 ? '<div class="empty-state">Tidak ada sesi terjadwal pada filter jam ini.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Jam Ke</th>
                    <th>Guru</th>
                    <th>Kelas</th>
                    <th>Mata Pelajaran</th>
                    <th>Tanda Status &amp; Jam Masuk</th>
                    <th>Materi / Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredSchedules.map((s) => {
                    const live = isSessionLive(s, timeCtx);
                    return `
                      <tr class="${live ? 'row-active-period' : ''}">
                        <td>${periodBadge(s.period_number, live)}<br><small class="subtitle">${esc(s.start_time)}-${esc(s.end_time)}</small></td>
                        <td><strong>${esc(s.teacher_name)}</strong></td>
                        <td>${esc(s.class_name)}</td>
                        <td>${esc(s.subject_name)}</td>
                        <td>${renderKepsekEntryStatus(s, timeCtx)}</td>
                        <td>
                          ${s.journal_status === 'tidak_terlaksana'
                            ? `<span style="color:#b91c1c">${esc(s.unexecuted_reason)}</span>`
                            : esc(s.material_topic || '-')}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;

      document.getElementById('kepsek-mon-date').addEventListener('change', (e) => {
        state.selectedDate = e.target.value || getLocalToday();
        renderKepsekMonitoring(selectedPeriodFilter);
      });
      document.getElementById('mon-period-filter').addEventListener('change', (e) => {
        renderKepsekMonitoring(e.target.value);
      });
      document.getElementById('btn-refresh-mon').addEventListener('click', () => renderKepsekMonitoring(selectedPeriodFilter));
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  async function renderKepsekJournals(filters = {}) {
    const main = document.getElementById('main-content');
    const date = filters.date ?? '';
    const month = filters.month ?? (date ? '' : state.selectedMonth);
    const teacherId = filters.teacherId ?? '';
    const period = filters.period ?? '';
    const verified = filters.verified ?? '';

    try {
      const { journals, teachers } = await rpc('rpc_kepsek_journals', {
        p_token: state.token,
        p_date: date || null,
        p_month: month || null,
        p_teacher_id: teacherId ? Number(teacherId) : null,
        p_status: null,
        p_period: period || null,
        p_verified: verified !== '' ? verified : null
      });

      main.innerHTML = `
        <div class="card">
          <div class="card-body filter-bar">
            <div class="form-group">
              <label>Bulan</label>
              <input type="month" id="kj-month" value="${esc(month)}" />
            </div>
            <div class="form-group">
              <label>Atau Tanggal Spesifik</label>
              <input type="date" id="kj-date" value="${esc(date)}" />
            </div>
            <div class="form-group">
              <label>Guru</label>
              <select id="kj-teacher">
                <option value="">Semua Guru</option>
                ${teachers.map((t) => `<option value="${t.id}" ${String(teacherId) === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Jam Pelajaran</label>
              <select id="kj-period">
                <option value="">Semua Jam</option>
                ${[1,2,3,4,5,6,7,8,9,10].map((p) => `<option value="${p}" ${String(period) === String(p) ? 'selected' : ''}>Jam ke-${p}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Pemeriksaan</label>
              <select id="kj-verified">
                <option value="">Semua</option>
                <option value="0" ${verified === '0' ? 'selected' : ''}>Belum Diperiksa</option>
                <option value="1" ${verified === '1' ? 'selected' : ''}>Sudah Diperiksa</option>
              </select>
            </div>
            <button type="button" class="btn btn-primary" id="btn-kj-filter">Filter</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Daftar Jurnal Mengajar &amp; Materi Guru (${journals.length})</h3>
          </div>
          <div class="table-wrap">
            ${journals.length === 0 ? '<div class="empty-state">Tidak ada jurnal yang sesuai filter.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Guru</th>
                    <th>Jam &amp; Kelas</th>
                    <th>Mapel</th>
                    <th>Status</th>
                    <th>Materi / Keterangan</th>
                    <th>Pemeriksaan</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${journals.map((j) => `
                    <tr>
                      <td>${esc(j.journal_date)}<br><small class="subtitle">${esc(j.day_of_week)}</small></td>
                      <td><strong>${esc(j.teacher_name)}</strong></td>
                      <td>${periodBadge(j.period_number)}<br><strong>${esc(j.class_name)}</strong></td>
                      <td>${esc(j.subject_name)}</td>
                      <td>${statusBadge(j.status)}</td>
                      <td>
                        ${j.status === 'tidak_terlaksana'
                          ? `<span style="color:#b91c1c"><strong>Alasan:</strong> ${esc(j.unexecuted_reason)}</span>`
                          : `<strong>${esc(j.material_topic)}</strong><br><small class="subtitle">${esc(j.learning_method || '-')} | Hadir: ${j.students_present}, Absen: ${j.students_absent}</small>`}
                      </td>
                      <td>
                        ${j.verified_by_kepsek
                          ? `<span class="badge badge-success">Sudah Diperiksa</span><br><small class="subtitle">${esc(j.kepsek_note || '')}</small>`
                          : '<span class="badge badge-warning">Belum Diperiksa</span>'}
                      </td>
                      <td>
                        <button type="button" class="btn btn-primary btn-sm btn-verify-journal" data-id="${j.id}">
                          Periksa Materi
                        </button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;

      const applyFilter = () => {
        renderKepsekJournals({
          month: document.getElementById('kj-month').value,
          date: document.getElementById('kj-date').value,
          teacherId: document.getElementById('kj-teacher').value,
          period: document.getElementById('kj-period').value,
          verified: document.getElementById('kj-verified').value
        });
      };

      document.getElementById('btn-kj-filter').addEventListener('click', applyFilter);

      document.querySelectorAll('.btn-verify-journal').forEach((btn) => {
        btn.addEventListener('click', () => {
          const j = journals.find((x) => String(x.id) === String(btn.dataset.id));
          if (!j) return;
          openVerifyJournalModal(j, applyFilter);
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  function openVerifyJournalModal(j, onSaved) {
    openModal('Pemeriksaan Materi & Jurnal Mengajar', `
      <div class="form-stack" style="margin-bottom:14px">
        <div class="alert alert-info">
          <strong>${esc(j.teacher_name)}</strong> &mdash; ${esc(j.subject_name)} (${esc(j.class_name)})<br>
          Tanggal ${esc(j.journal_date)} | Jam ke-${j.period_number} (${esc(j.start_time)}-${esc(j.end_time)})
        </div>
        <div>
          <strong>Status:</strong> ${statusBadge(j.status)}
        </div>
        <div>
          <strong>${j.status === 'tidak_terlaksana' ? 'Alasan Tidak Terlaksana:' : 'Materi yang Disampaikan:'}</strong>
          <p style="margin-top:4px; padding:10px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0">
            ${esc(j.status === 'tidak_terlaksana' ? j.unexecuted_reason : (j.material_topic || '-'))}
          </p>
        </div>
        ${j.notes ? `<div><strong>Catatan Guru:</strong><p class="subtitle">${esc(j.notes)}</p></div>` : ''}
      </div>

      <form id="form-verify-kepsek" class="form-stack">
        <div class="form-group">
          <label>Status Pemeriksaan</label>
          <select name="verified">
            <option value="1" ${j.verified_by_kepsek ? 'selected' : ''}>Tandai Sudah Diperiksa / Sesuai</option>
            <option value="0" ${!j.verified_by_kepsek ? 'selected' : ''}>Belum Diperiksa</option>
          </select>
        </div>
        <div class="form-group">
          <label>Catatan Pemeriksaan Kepala Sekolah</label>
          <textarea name="kepsekNote" rows="3" placeholder="Tuliskan tanggapan atau arahan untuk guru...">${esc(j.kepsek_note || '')}</textarea>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-success">Simpan Pemeriksaan</button>
        </div>
      </form>
    `);

    document.getElementById('form-verify-kepsek').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_kepsek_verify_journal', {
          p_token: state.token,
          p_journal_id: Number(j.id),
          p_verified: fd.get('verified') === '1',
          p_kepsek_note: fd.get('kepsekNote') || ''
        });
        closeModal();
        showToast(res.message);
        onSaved();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function renderKepsekRecap() {
    const main = document.getElementById('main-content');
    try {
      const [daily, monthly] = await Promise.all([
        rpc('rpc_kepsek_recap_daily', { p_token: state.token, p_date: state.selectedDate }),
        rpc('rpc_kepsek_recap_monthly', { p_token: state.token, p_month: state.selectedMonth })
      ]);

      main.innerHTML = `
        <div class="print-only-header">
          <h2>E-JURNAL GURU &mdash; ${esc(state.settings?.school_name || '')}</h2>
          <p>Rekapitulasi Kegiatan Mengajar Harian (${esc(daily.date)}) &amp; Bulanan (${esc(monthly.month)})</p>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Rekapitulasi Harian (${esc(daily.dayName)}, ${esc(daily.date)})</h3>
            <div class="filter-bar">
              <input type="date" id="recap-daily-date" value="${esc(daily.date)}" style="width:auto" />
              <button type="button" class="btn btn-secondary btn-sm no-print" onclick="window.print()">Cetak Rekap</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nama Guru</th>
                  <th>Terjadwal</th>
                  <th>Hadir / Mengajar</th>
                  <th>Tidak Terlaksana</th>
                  <th>Belum Diisi</th>
                  <th>Diperiksa</th>
                  <th>Persentase</th>
                </tr>
              </thead>
              <tbody>
                ${daily.rows.map((r) => `
                  <tr>
                    <td><strong>${esc(r.teacher_name)}</strong></td>
                    <td>${r.total_scheduled || 0}</td>
                    <td><span class="badge badge-success">${r.total_hadir || 0}</span></td>
                    <td><span class="badge badge-danger">${r.total_tidak_terlaksana || 0}</span></td>
                    <td><span class="badge badge-warning">${r.total_belum_diisi || 0}</span></td>
                    <td>${r.total_verified || 0}</td>
                    <td><strong>${r.attendance_rate}%</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Rekapitulasi Bulanan (Bulan ${esc(monthly.month)})</h3>
            <div class="filter-bar">
              <input type="month" id="recap-monthly-month" value="${esc(monthly.month)}" style="width:auto" />
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nama Guru</th>
                  <th>Target Sesi Sebulan</th>
                  <th>Hadir / Terlaksana</th>
                  <th>Tidak Terlaksana</th>
                  <th>Belum Tercatat</th>
                  <th>Diperiksa Kepsek</th>
                  <th>Kehadiran</th>
                </tr>
              </thead>
              <tbody>
                ${monthly.rows.map((r) => `
                  <tr>
                    <td><strong>${esc(r.teacher_name)}</strong><br><small class="subtitle">${esc(r.specialty || '-')}</small></td>
                    <td>${r.expected_sessions}</td>
                    <td><span class="badge badge-success">${r.total_hadir}</span></td>
                    <td><span class="badge badge-danger">${r.total_tidak_terlaksana}</span></td>
                    <td>${r.total_belum_diisi}</td>
                    <td>${r.total_verified}</td>
                    <td><strong>${r.attendance_rate}%</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('recap-daily-date').addEventListener('change', (e) => {
        state.selectedDate = e.target.value || getLocalToday();
        renderKepsekRecap();
      });
      document.getElementById('recap-monthly-month').addEventListener('change', (e) => {
        state.selectedMonth = e.target.value || getLocalToday().slice(0, 7);
        renderKepsekRecap();
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  // =========================================================================
  // 3. PANEL ADMIN / KURIKULUM
  // =========================================================================
  function downloadReportCsv(rows, startDate, endDate) {
    const escapeCsv = (val) => {
      const str = String(val ?? '');
      return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };

    const headers = [
      'Tanggal', 'Hari', 'Jam Ke', 'Waktu', 'Nama Guru', 'NIP',
      'Mata Pelajaran', 'Kelas', 'Status', 'Jam Masuk',
      'Materi Pembelajaran', 'Metode', 'Siswa Hadir', 'Siswa Tidak Hadir',
      'Keterangan Tidak Terlaksana', 'Catatan Guru', 'Pemeriksaan Kepsek', 'Catatan Kepsek'
    ];

    const lines = [headers.map(escapeCsv).join(',')];
    for (const r of rows) {
      lines.push([
        r.journal_date,
        r.day_of_week,
        `Jam ke-${r.period_number}`,
        `${r.start_time}-${r.end_time}`,
        r.teacher_name,
        r.nip || '-',
        r.subject_name,
        r.class_name,
        r.status === 'hadir' ? 'Hadir / Selesai' : r.status === 'sedang_mengajar' ? 'Sedang Mengajar' : 'Tidak Terlaksana',
        r.check_in_time || '-',
        r.material_topic || '-',
        r.learning_method || '-',
        r.students_present,
        r.students_absent,
        r.unexecuted_reason || '-',
        r.notes || '-',
        r.verified_by_kepsek ? 'Sudah Diperiksa' : 'Belum Diperiksa',
        r.kepsek_note || '-'
      ].map(escapeCsv).join(','));
    }

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-monitoring-e-jurnal-guru-${startDate}-sd-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function renderAdminReports(filters = {}) {
    const main = document.getElementById('main-content');
    const today = getLocalToday();
    const startDate = filters.startDate ?? `${today.slice(0, 7)}-01`;
    const endDate = filters.endDate ?? today;
    const teacherId = filters.teacherId ?? '';
    const classId = filters.classId ?? '';
    const status = filters.status ?? '';
    const period = filters.period ?? '';

    try {
      const [rep, master] = await Promise.all([
        rpc('rpc_admin_reports', {
          p_token: state.token,
          p_start_date: startDate,
          p_end_date: endDate,
          p_teacher_id: teacherId ? Number(teacherId) : null,
          p_class_id: classId ? Number(classId) : null,
          p_status: status || null,
          p_period: period || null
        }),
        rpc('rpc_admin_list_master', { p_token: state.token })
      ]);

      const { rows, summary, settings } = rep;

      main.innerHTML = `
        <div class="print-only-header">
          <h2>LAPORAN MONITORING E-JURNAL GURU</h2>
          <p>${esc(settings?.school_name || '')} &mdash; ${esc(settings?.address || '')}</p>
          <p>Periode: ${esc(startDate)} s.d. ${esc(endDate)} | Tahun Ajaran ${esc(settings?.academic_year || '')} (${esc(settings?.semester || '')})</p>
        </div>

        <div class="card no-print">
          <div class="card-body filter-bar">
            <div class="form-group">
              <label>Dari Tanggal</label>
              <input type="date" id="rep-start" value="${esc(startDate)}" />
            </div>
            <div class="form-group">
              <label>Sampai Tanggal</label>
              <input type="date" id="rep-end" value="${esc(endDate)}" />
            </div>
            <div class="form-group">
              <label>Guru</label>
              <select id="rep-teacher">
                <option value="">Semua Guru</option>
                ${master.teachers.map((t) => `<option value="${t.id}" ${String(teacherId) === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Kelas</label>
              <select id="rep-class">
                <option value="">Semua Kelas</option>
                ${master.classes.map((c) => `<option value="${c.id}" ${String(classId) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Jam Pelajaran</label>
              <select id="rep-period">
                <option value="">Semua Jam</option>
                ${[1,2,3,4,5,6,7,8,9,10].map((p) => `<option value="${p}" ${String(period) === String(p) ? 'selected' : ''}>Jam ke-${p}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Status</label>
              <select id="rep-status">
                <option value="">Semua Status</option>
                <option value="hadir" ${status === 'hadir' ? 'selected' : ''}>Hadir / Selesai</option>
                <option value="sedang_mengajar" ${status === 'sedang_mengajar' ? 'selected' : ''}>Sedang Mengajar</option>
                <option value="tidak_terlaksana" ${status === 'tidak_terlaksana' ? 'selected' : ''}>Tidak Terlaksana</option>
              </select>
            </div>
            <button type="button" class="btn btn-primary" id="btn-rep-filter">Tampilkan Laporan</button>
            <button type="button" class="btn btn-secondary" onclick="window.print()">Cetak Laporan</button>
            <button type="button" class="btn btn-success" id="btn-rep-csv">Ekspor CSV</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card primary"><div class="stat-label">Total Jurnal Tercatat</div><div class="stat-value">${summary.totalRecords}</div></div>
          <div class="stat-card success"><div class="stat-label">Hadir / Selesai</div><div class="stat-value">${summary.hadir}</div></div>
          <div class="stat-card info"><div class="stat-label">Sedang Mengajar</div><div class="stat-value">${summary.sedangMengajar}</div></div>
          <div class="stat-card danger"><div class="stat-label">Tidak Terlaksana</div><div class="stat-value">${summary.tidakTerlaksana}</div></div>
          <div class="stat-card warning"><div class="stat-label">Diperiksa Kepsek</div><div class="stat-value">${summary.verifiedCount}</div></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Laporan Monitoring Mengajar (${esc(startDate)} s.d. ${esc(endDate)})</h3>
          </div>
          <div class="table-wrap">
            ${rows.length === 0 ? '<div class="empty-state">Tidak ada data jurnal pada periode ini.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Jam Ke</th>
                    <th>Guru</th>
                    <th>Kelas &amp; Mapel</th>
                    <th>Status</th>
                    <th>Materi / Keterangan</th>
                    <th>Verifikasi Kepsek</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.map((r) => `
                    <tr>
                      <td>${esc(r.journal_date)}<br><small class="subtitle">${esc(r.day_of_week)}</small></td>
                      <td>${periodBadge(r.period_number)}</td>
                      <td><strong>${esc(r.teacher_name)}</strong></td>
                      <td><strong>${esc(r.class_name)}</strong><br>${esc(r.subject_name)}</td>
                      <td>${statusBadge(r.status)}${r.check_in_time ? `<br><small class="subtitle">Masuk: ${esc(r.check_in_time)}</small>` : ''}</td>
                      <td>
                        ${r.status === 'tidak_terlaksana'
                          ? `<span style="color:#b91c1c"><strong>Tidak Terlaksana:</strong> ${esc(r.unexecuted_reason)}</span>`
                          : `<strong>${esc(r.material_topic)}</strong><br><small class="subtitle">${esc(r.learning_method || '-')} | Hadir ${r.students_present}, Absen ${r.students_absent}</small>`}
                      </td>
                      <td>${r.verified_by_kepsek ? `<span class="badge badge-success">Diperiksa</span>` : '<span class="badge badge-muted">Belum</span>'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;

      document.getElementById('btn-rep-filter').addEventListener('click', () => {
        renderAdminReports({
          startDate: document.getElementById('rep-start').value,
          endDate: document.getElementById('rep-end').value,
          teacherId: document.getElementById('rep-teacher').value,
          classId: document.getElementById('rep-class').value,
          period: document.getElementById('rep-period').value,
          status: document.getElementById('rep-status').value
        });
      });

      document.getElementById('btn-rep-csv').addEventListener('click', () => {
        downloadReportCsv(rows, startDate, endDate);
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  // === DATA GURU ===
  async function renderAdminTeachers() {
    const main = document.getElementById('main-content');
    try {
      const { teachers } = await rpc('rpc_admin_list_master', { p_token: state.token });
      main.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Manajemen Data Guru (${teachers.length})</h3>
            <button type="button" class="btn btn-primary" id="btn-add-teacher">+ Tambah Guru</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>NIP</th>
                  <th>Nama Guru</th>
                  <th>L/P</th>
                  <th>Bidang / Keahlian</th>
                  <th>Kontak</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${teachers.map((t) => `
                  <tr>
                    <td>${esc(t.nip || '-')}</td>
                    <td><strong>${esc(t.name)}</strong></td>
                    <td>${esc(t.gender)}</td>
                    <td>${esc(t.specialty || '-')}</td>
                    <td>${esc(t.phone || '-')}<br><small class="subtitle">${esc(t.email || '')}</small></td>
                    <td>${t.is_active ? '<span class="badge badge-success">Aktif</span>' : '<span class="badge badge-muted">Nonaktif</span>'}</td>
                    <td>
                      <div class="actions-cell">
                        <button type="button" class="btn btn-secondary btn-sm btn-edit-teacher" data-id="${t.id}">Edit</button>
                        <button type="button" class="btn btn-danger btn-sm btn-del-teacher" data-id="${t.id}">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('btn-add-teacher').addEventListener('click', () => openTeacherModal());
      document.querySelectorAll('.btn-edit-teacher').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = teachers.find((t) => String(t.id) === String(btn.dataset.id));
          if (item) openTeacherModal(item);
        });
      });
      document.querySelectorAll('.btn-del-teacher').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Hapus data guru ini? Jadwal mengajar terkait juga akan ikut terhapus.')) return;
          try {
            const res = await rpc('rpc_admin_delete_teacher', { p_token: state.token, p_id: Number(btn.dataset.id) });
            showToast(res.message);
            renderAdminTeachers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  function openTeacherModal(t = null) {
    openModal(t ? 'Edit Data Guru' : 'Tambah Data Guru', `
      <form id="form-teacher" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>NIP</label>
            <input type="text" name="nip" value="${esc(t?.nip || '')}" placeholder="Opsional" />
          </div>
          <div class="form-group">
            <label>Nama Lengkap &amp; Gelar *</label>
            <input type="text" name="name" value="${esc(t?.name || '')}" required />
          </div>
          <div class="form-group">
            <label>Jenis Kelamin</label>
            <select name="gender">
              <option value="L" ${t?.gender === 'L' ? 'selected' : ''}>Laki-laki (L)</option>
              <option value="P" ${t?.gender === 'P' ? 'selected' : ''}>Perempuan (P)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Bidang / Mata Pelajaran</label>
            <input type="text" name="specialty" value="${esc(t?.specialty || '')}" />
          </div>
          <div class="form-group">
            <label>No. HP</label>
            <input type="text" name="phone" value="${esc(t?.phone || '')}" />
          </div>
          <div class="form-group">
            <label>Email</label>
            <input type="email" name="email" value="${esc(t?.email || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label>Status</label>
          <select name="is_active">
            <option value="1" ${t?.is_active !== false ? 'selected' : ''}>Aktif</option>
            <option value="0" ${t?.is_active === false ? 'selected' : ''}>Nonaktif</option>
          </select>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan</button>
        </div>
      </form>
    `);

    document.getElementById('form-teacher').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_admin_save_teacher', {
          p_token: state.token,
          p_id: t ? Number(t.id) : null,
          p_nip: fd.get('nip') || null,
          p_name: fd.get('name'),
          p_gender: fd.get('gender'),
          p_specialty: fd.get('specialty') || '',
          p_phone: fd.get('phone') || '',
          p_email: fd.get('email') || '',
          p_is_active: fd.get('is_active') === '1'
        });
        closeModal();
        showToast(res.message);
        renderAdminTeachers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // === MATA PELAJARAN & KELAS ===
  async function renderAdminSubjectsClasses() {
    const main = document.getElementById('main-content');
    try {
      const { subjects, classes } = await rpc('rpc_admin_list_master', { p_token: state.token });

      main.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Daftar Mata Pelajaran (${subjects.length})</h3>
            <button type="button" class="btn btn-primary" id="btn-add-subject">+ Tambah Mapel</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Kode</th><th>Nama Mata Pelajaran</th><th>Kelompok</th><th>Aksi</th></tr>
              </thead>
              <tbody>
                ${subjects.map((s) => `
                  <tr>
                    <td><span class="badge badge-primary">${esc(s.code)}</span></td>
                    <td><strong>${esc(s.name)}</strong></td>
                    <td>${esc(s.category)}</td>
                    <td>
                      <div class="actions-cell">
                        <button type="button" class="btn btn-secondary btn-sm btn-edit-subject" data-id="${s.id}">Edit</button>
                        <button type="button" class="btn btn-danger btn-sm btn-del-subject" data-id="${s.id}">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Daftar Kelas (${classes.length})</h3>
            <button type="button" class="btn btn-primary" id="btn-add-class">+ Tambah Kelas</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Nama Kelas</th><th>Tingkat</th><th>Jurusan / Peminatan</th><th>Wali Kelas</th><th>Aksi</th></tr>
              </thead>
              <tbody>
                ${classes.map((c) => `
                  <tr>
                    <td><strong>${esc(c.name)}</strong></td>
                    <td>${esc(c.grade_level)}</td>
                    <td>${esc(c.major || '-')}</td>
                    <td>${esc(c.homeroom_teacher || '-')}</td>
                    <td>
                      <div class="actions-cell">
                        <button type="button" class="btn btn-secondary btn-sm btn-edit-class" data-id="${c.id}">Edit</button>
                        <button type="button" class="btn btn-danger btn-sm btn-del-class" data-id="${c.id}">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('btn-add-subject').addEventListener('click', () => openSubjectModal());
      document.querySelectorAll('.btn-edit-subject').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = subjects.find((x) => String(x.id) === String(btn.dataset.id));
          if (item) openSubjectModal(item);
        });
      });
      document.querySelectorAll('.btn-del-subject').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Hapus mata pelajaran ini?')) return;
          try {
            const res = await rpc('rpc_admin_delete_subject', { p_token: state.token, p_id: Number(btn.dataset.id) });
            showToast(res.message);
            renderAdminSubjectsClasses();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      document.getElementById('btn-add-class').addEventListener('click', () => openClassModal());
      document.querySelectorAll('.btn-edit-class').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = classes.find((x) => String(x.id) === String(btn.dataset.id));
          if (item) openClassModal(item);
        });
      });
      document.querySelectorAll('.btn-del-class').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Hapus kelas ini?')) return;
          try {
            const res = await rpc('rpc_admin_delete_class', { p_token: state.token, p_id: Number(btn.dataset.id) });
            showToast(res.message);
            renderAdminSubjectsClasses();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  function openSubjectModal(s = null) {
    openModal(s ? 'Edit Mata Pelajaran' : 'Tambah Mata Pelajaran', `
      <form id="form-subject" class="form-stack">
        <div class="form-group">
          <label>Kode Mapel *</label>
          <input type="text" name="code" value="${esc(s?.code || '')}" placeholder="Misal: MTK" required />
        </div>
        <div class="form-group">
          <label>Nama Mata Pelajaran *</label>
          <input type="text" name="name" value="${esc(s?.name || '')}" required />
        </div>
        <div class="form-group">
          <label>Kelompok</label>
          <select name="category">
            <option value="Umum" ${s?.category === 'Umum' ? 'selected' : ''}>Umum</option>
            <option value="Kejuruan" ${s?.category === 'Kejuruan' ? 'selected' : ''}>Kejuruan</option>
            <option value="Muatan Lokal" ${s?.category === 'Muatan Lokal' ? 'selected' : ''}>Muatan Lokal</option>
          </select>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan</button>
        </div>
      </form>
    `);

    document.getElementById('form-subject').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_admin_save_subject', {
          p_token: state.token,
          p_id: s ? Number(s.id) : null,
          p_code: fd.get('code'),
          p_name: fd.get('name'),
          p_category: fd.get('category')
        });
        closeModal();
        showToast(res.message);
        renderAdminSubjectsClasses();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function openClassModal(c = null) {
    openModal(c ? 'Edit Kelas' : 'Tambah Kelas', `
      <form id="form-class" class="form-stack">
        <div class="form-group">
          <label>Nama Kelas *</label>
          <input type="text" name="name" value="${esc(c?.name || '')}" placeholder="Misal: X RPL 1" required />
        </div>
        <div class="form-group">
          <label>Tingkat *</label>
          <select name="grade_level">
            <option value="X" ${c?.grade_level === 'X' ? 'selected' : ''}>X</option>
            <option value="XI" ${c?.grade_level === 'XI' ? 'selected' : ''}>XI</option>
            <option value="XII" ${c?.grade_level === 'XII' ? 'selected' : ''}>XII</option>
          </select>
        </div>
        <div class="form-group">
          <label>Jurusan / Kompetensi Keahlian</label>
          <input type="text" name="major" value="${esc(c?.major || '')}" />
        </div>
        <div class="form-group">
          <label>Wali Kelas</label>
          <input type="text" name="homeroom_teacher" value="${esc(c?.homeroom_teacher || '')}" />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan</button>
        </div>
      </form>
    `);

    document.getElementById('form-class').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_admin_save_class', {
          p_token: state.token,
          p_id: c ? Number(c.id) : null,
          p_name: fd.get('name'),
          p_grade_level: fd.get('grade_level'),
          p_major: fd.get('major') || '',
          p_homeroom_teacher: fd.get('homeroom_teacher') || ''
        });
        closeModal();
        showToast(res.message);
        renderAdminSubjectsClasses();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // === JADWAL MENGAJAR ===
  async function renderAdminSchedules(filters = {}) {
    const main = document.getElementById('main-content');
    const day = filters.day ?? '';
    const teacherId = filters.teacherId ?? '';
    const classId = filters.classId ?? '';

    try {
      const [schedRes, master] = await Promise.all([
        rpc('rpc_admin_list_schedules', {
          p_token: state.token,
          p_day: day || null,
          p_teacher_id: teacherId ? Number(teacherId) : null,
          p_class_id: classId ? Number(classId) : null
        }),
        rpc('rpc_admin_list_master', { p_token: state.token })
      ]);

      const { schedules } = schedRes;

      main.innerHTML = `
        <div class="card">
          <div class="card-body filter-bar">
            <div class="form-group">
              <label>Hari</label>
              <select id="sc-day">
                <option value="">Semua Hari</option>
                ${DAYS.map((d) => `<option value="${d}" ${day === d ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Guru</label>
              <select id="sc-teacher">
                <option value="">Semua Guru</option>
                ${master.teachers.map((t) => `<option value="${t.id}" ${String(teacherId) === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Kelas</label>
              <select id="sc-class">
                <option value="">Semua Kelas</option>
                ${master.classes.map((c) => `<option value="${c.id}" ${String(classId) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>
            <button type="button" class="btn btn-secondary" id="btn-sc-filter">Filter</button>
            <button type="button" class="btn btn-primary" id="btn-add-schedule">+ Tambah Jadwal</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Pengaturan Jadwal Mengajar (${schedules.length})</h3>
          </div>
          <div class="table-wrap">
            ${schedules.length === 0 ? '<div class="empty-state">Tidak ada jadwal sesuai filter.</div>' : `
              <table>
                <thead>
                  <tr>
                    <th>Hari</th>
                    <th>Jam Ke</th>
                    <th>Waktu</th>
                    <th>Guru</th>
                    <th>Mata Pelajaran</th>
                    <th>Kelas &amp; Ruang</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${schedules.map((sc) => `
                    <tr>
                      <td><strong>${esc(sc.day_of_week)}</strong></td>
                      <td>${periodBadge(sc.period_number)}</td>
                      <td>${esc(sc.start_time)} - ${esc(sc.end_time)}</td>
                      <td><strong>${esc(sc.teacher_name)}</strong></td>
                      <td>${esc(sc.subject_name)} (${esc(sc.subject_code)})</td>
                      <td><strong>${esc(sc.class_name)}</strong><br><small class="subtitle">${esc(sc.room || '-')}</small></td>
                      <td>
                        <div class="actions-cell">
                          <button type="button" class="btn btn-secondary btn-sm btn-edit-sched" data-id="${sc.id}">Edit</button>
                          <button type="button" class="btn btn-danger btn-sm btn-del-sched" data-id="${sc.id}">Hapus</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      `;

      const refresh = () => renderAdminSchedules({
        day: document.getElementById('sc-day').value,
        teacherId: document.getElementById('sc-teacher').value,
        classId: document.getElementById('sc-class').value
      });

      document.getElementById('btn-sc-filter').addEventListener('click', refresh);
      document.getElementById('btn-add-schedule').addEventListener('click', () => {
        openScheduleModal(null, master.teachers, master.subjects, master.classes, refresh);
      });

      document.querySelectorAll('.btn-edit-sched').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = schedules.find((x) => String(x.id) === String(btn.dataset.id));
          if (item) openScheduleModal(item, master.teachers, master.subjects, master.classes, refresh);
        });
      });

      document.querySelectorAll('.btn-del-sched').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Hapus jadwal mengajar ini?')) return;
          try {
            const res = await rpc('rpc_admin_delete_schedule', { p_token: state.token, p_id: Number(btn.dataset.id) });
            showToast(res.message);
            refresh();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  function openScheduleModal(sc, teachers, subjects, classes, onSaved) {
    const pNum = sc?.period_number || 1;
    const defTime = PERIOD_TIMES[pNum] || { start: '07:00', end: '07:45' };

    openModal(sc ? 'Edit Jadwal Mengajar' : 'Tambah Jadwal Mengajar', `
      <form id="form-schedule" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>Hari *</label>
            <select name="day_of_week" required>
              ${DAYS.map((d) => `<option value="${d}" ${sc?.day_of_week === d ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Jam Pelajaran Ke *</label>
            <select name="period_number" id="sched-period" required>
              ${[1,2,3,4,5,6,7,8,9,10].map((p) => `<option value="${p}" ${Number(pNum) === p ? 'selected' : ''}>Jam ke-${p}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Waktu Mulai</label>
            <input type="time" name="start_time" id="sched-start" value="${esc(sc?.start_time || defTime.start)}" required />
          </div>
          <div class="form-group">
            <label>Waktu Selesai</label>
            <input type="time" name="end_time" id="sched-end" value="${esc(sc?.end_time || defTime.end)}" required />
          </div>
        </div>

        <div class="form-group">
          <label>Guru Pengajar *</label>
          <select name="teacher_id" required>
            ${teachers.map((t) => `<option value="${t.id}" ${Number(sc?.teacher_id) === Number(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label>Mata Pelajaran *</label>
            <select name="subject_id" required>
              ${subjects.map((s) => `<option value="${s.id}" ${Number(sc?.subject_id) === Number(s.id) ? 'selected' : ''}>${esc(s.name)} (${esc(s.code)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Kelas *</label>
            <select name="class_id" required>
              ${classes.map((c) => `<option value="${c.id}" ${Number(sc?.class_id) === Number(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-group">
          <label>Ruang Kelas</label>
          <input type="text" name="room" value="${esc(sc?.room || '')}" placeholder="Contoh: R.101 / Lab RPL" />
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Jadwal</button>
        </div>
      </form>
    `);

    document.getElementById('sched-period').addEventListener('change', (e) => {
      const t = PERIOD_TIMES[Number(e.target.value)];
      if (t) {
        document.getElementById('sched-start').value = t.start;
        document.getElementById('sched-end').value = t.end;
      }
    });

    document.getElementById('form-schedule').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await rpc('rpc_admin_save_schedule', {
          p_token: state.token,
          p_id: sc ? Number(sc.id) : null,
          p_day_of_week: fd.get('day_of_week'),
          p_period_number: Number(fd.get('period_number')),
          p_start_time: fd.get('start_time'),
          p_end_time: fd.get('end_time'),
          p_teacher_id: Number(fd.get('teacher_id')),
          p_subject_id: Number(fd.get('subject_id')),
          p_class_id: Number(fd.get('class_id')),
          p_room: fd.get('room') || ''
        });
        closeModal();
        showToast(res.message);
        onSaved();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // === AKUN PENGGUNA ===
  async function renderAdminUsers() {
    const main = document.getElementById('main-content');
    try {
      const { users, teachers } = await rpc('rpc_admin_list_master', { p_token: state.token });

      main.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Manajemen Akun Pengguna (${users.length})</h3>
            <button type="button" class="btn btn-primary" id="btn-add-user">+ Tambah Akun</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Nama Lengkap</th>
                  <th>Role</th>
                  <th>Terhubung ke Guru</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${users.map((u) => `
                  <tr>
                    <td><code>${esc(u.username)}</code></td>
                    <td><strong>${esc(u.full_name)}</strong></td>
                    <td><span class="badge badge-primary">${esc(roleLabel(u.role))}</span></td>
                    <td>${esc(u.teacher_name || '-')}</td>
                    <td>${u.is_active ? '<span class="badge badge-success">Aktif</span>' : '<span class="badge badge-muted">Nonaktif</span>'}</td>
                    <td>
                      <div class="actions-cell">
                        <button type="button" class="btn btn-secondary btn-sm btn-edit-user" data-id="${u.id}">Edit / Reset Password</button>
                        <button type="button" class="btn btn-danger btn-sm btn-del-user" data-id="${u.id}">Hapus</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('btn-add-user').addEventListener('click', () => openUserModal(null, teachers));
      document.querySelectorAll('.btn-edit-user').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = users.find((x) => String(x.id) === String(btn.dataset.id));
          if (item) openUserModal(item, teachers);
        });
      });
      document.querySelectorAll('.btn-del-user').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Hapus akun pengguna ini?')) return;
          try {
            const res = await rpc('rpc_admin_delete_user', { p_token: state.token, p_id: Number(btn.dataset.id) });
            showToast(res.message);
            renderAdminUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  function openUserModal(u, teachers) {
    openModal(u ? 'Edit Akun Pengguna' : 'Tambah Akun Pengguna', `
      <form id="form-user" class="form-stack">
        <div class="form-grid">
          <div class="form-group">
            <label>Username *</label>
            <input type="text" name="username" value="${esc(u?.username || '')}" required />
          </div>
          <div class="form-group">
            <label>${u ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password *'}</label>
            <input type="password" name="password" ${u ? '' : 'required'} placeholder="${u ? 'Biarkan kosong jika tetap' : 'Minimal 4 karakter'}" />
          </div>
        </div>
        <div class="form-group">
          <label>Nama Lengkap *</label>
          <input type="text" name="full_name" value="${esc(u?.full_name || '')}" required />
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Role *</label>
            <select name="role" id="user-role-select">
              <option value="guru" ${u?.role === 'guru' ? 'selected' : ''}>Guru</option>
              <option value="kepsek" ${u?.role === 'kepsek' ? 'selected' : ''}>Kepala Sekolah</option>
              <option value="admin" ${u?.role === 'admin' ? 'selected' : ''}>Admin / Kurikulum</option>
            </select>
          </div>
          <div class="form-group" id="user-teacher-group">
            <label>Tautkan ke Data Guru</label>
            <select name="teacher_id">
              <option value="">-- Pilih Guru --</option>
              ${teachers.map((t) => `<option value="${t.id}" ${Number(u?.teacher_id) === Number(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Status Akun</label>
          <select name="is_active">
            <option value="1" ${u?.is_active !== false ? 'selected' : ''}>Aktif</option>
            <option value="0" ${u?.is_active === false ? 'selected' : ''}>Nonaktif</option>
          </select>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-close').click()">Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Akun</button>
        </div>
      </form>
    `);

    const roleSel = document.getElementById('user-role-select');
    const toggleTeacher = () => {
      document.getElementById('user-teacher-group').classList.toggle('hidden', roleSel.value !== 'guru');
    };
    roleSel.addEventListener('change', toggleTeacher);
    toggleTeacher();

    document.getElementById('form-user').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const tVal = fd.get('teacher_id');
      try {
        const res = await rpc('rpc_admin_save_user', {
          p_token: state.token,
          p_id: u ? Number(u.id) : null,
          p_username: fd.get('username'),
          p_password: fd.get('password') || '',
          p_full_name: fd.get('full_name'),
          p_role: fd.get('role'),
          p_teacher_id: tVal ? Number(tVal) : null,
          p_is_active: fd.get('is_active') === '1'
        });
        closeModal();
        showToast(res.message);
        renderAdminUsers();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // === PENGATURAN SEKOLAH ===
  async function renderAdminSettings() {
    const main = document.getElementById('main-content');
    try {
      const { settings } = await rpc('rpc_admin_list_master', { p_token: state.token });
      main.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Pengaturan Sekolah &amp; Tahun Ajaran</h3>
          </div>
          <div class="card-body">
            <form id="form-settings" class="form-stack">
              <div class="form-grid">
                <div class="form-group">
                  <label>Nama Sekolah</label>
                  <input type="text" name="school_name" value="${esc(settings.school_name)}" required />
                </div>
                <div class="form-group">
                  <label>Alamat Sekolah</label>
                  <input type="text" name="address" value="${esc(settings.address)}" />
                </div>
                <div class="form-group">
                  <label>Nama Kepala Sekolah</label>
                  <input type="text" name="principal_name" value="${esc(settings.principal_name)}" />
                </div>
                <div class="form-group">
                  <label>Nama Waka Kurikulum / Admin</label>
                  <input type="text" name="curriculum_name" value="${esc(settings.curriculum_name)}" />
                </div>
                <div class="form-group">
                  <label>Tahun Ajaran</label>
                  <input type="text" name="academic_year" value="${esc(settings.academic_year)}" />
                </div>
                <div class="form-group">
                  <label>Semester</label>
                  <select name="semester">
                    <option value="Ganjil" ${settings.semester === 'Ganjil' ? 'selected' : ''}>Ganjil</option>
                    <option value="Genap" ${settings.semester === 'Genap' ? 'selected' : ''}>Genap</option>
                  </select>
                </div>
              </div>
              <div>
                <button type="submit" class="btn btn-primary">Simpan Pengaturan</button>
              </div>
            </form>
          </div>
        </div>
      `;

      document.getElementById('form-settings').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await rpc('rpc_admin_save_settings', {
            p_token: state.token,
            p_school_name: fd.get('school_name'),
            p_address: fd.get('address'),
            p_principal_name: fd.get('principal_name'),
            p_curriculum_name: fd.get('curriculum_name'),
            p_academic_year: fd.get('academic_year'),
            p_semester: fd.get('semester')
          });
          state.settings = res.settings;
          document.getElementById('sidebar-school-name').textContent = res.settings.school_name;
          showToast(res.message);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    } catch (err) {
      main.innerHTML = `<div class="alert alert-danger">${esc(err.message)}</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();

