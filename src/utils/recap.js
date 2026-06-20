// ─── Jadwal kerja ────────────────────────────────────────────────────────────
const WORK_SCHEDULE = {
  1: { start: '08:00', end: '16:00' },
  2: { start: '08:00', end: '16:00' },
  3: { start: '08:00', end: '16:00' },
  4: { start: '08:00', end: '16:00' },
  5: { start: '08:00', end: '16:00' },
  6: { start: '07:00', end: '12:00' },
};
const LATE_TOLERANCE = 15; // menit
const GOOGLE_SHEET_WEBHOOK =
  'https://script.google.com/macros/s/AKfycbyvB0ApXUXXGd_WMyNcZS4nvUzCGkEtyNOdg_-n-0DEKQtxupN9HfJJRQqScjd0_qh6kg/exec';

// ─── Get Backend API URL ──────────────────────────────────────────────────────
export const getHrApiUrl = () => {
  const envUrl = import.meta.env.VITE_HR_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, '');
  // Default fallback for development
  return 'http://localhost:4000/api';
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const toMinutes = (timeStr) => {
  const cleaned = timeStr.replace(/\./g, ':');
  const [h, m] = cleaned.split(':');
  return parseInt(h) * 60 + parseInt(m);
};

const getDow = (dateStr) => {
  const p = dateStr.split('/');
  if (p.length === 3) return new Date(p[2], p[1] - 1, p[0]).getDay();
  return null;
};

/**
 * Normalizes different date formats to YYYY-MM-DD for reliable comparison
 */
export const normalizeDateStr = (dateStr) => {
  if (dateStr.includes('-') && dateStr.split('-')[0].length === 4) {
    return dateStr; // Already in YYYY-MM-DD
  }
  
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      // Check if parts[2] is 4-digit (DD/MM/YYYY)
      if (parts[2].trim().length === 4) {
        const day = parts[0].trim().padStart(2, '0');
        const month = parts[1].trim().padStart(2, '0');
        const year = parts[2].trim();
        return `${year}-${month}-${day}`;
      }
      // Check if parts[0] is 4-digit (YYYY/MM/DD)
      if (parts[0].trim().length === 4) {
        const year = parts[0].trim();
        const month = parts[1].trim().padStart(2, '0');
        const day = parts[2].trim().padStart(2, '0');
        return `${year}-${month}-${day}`;
      }
    }
  }

  const parsed = Date.parse(dateStr);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return dateStr;
};

// ─── Build rekap per-baris (date × name) ─────────────────────────────────────
const buildRows = (logs) => {
  const grouped = {};
  logs.forEach((log) => {
    const key = `${log.date}__${log.name}`;
    if (!grouped[key])
      grouped[key] = { date: log.date, name: log.name, datang: null, pulang: null };
    if (log.type === 'Datang' && !grouped[key].datang) grouped[key].datang = log.time;
    if (log.type === 'Pulang') grouped[key].pulang = log.time;
  });

  return Object.values(grouped).map((row) => {
    const dow = getDow(row.date);
    const sched = dow ? WORK_SCHEDULE[dow] : null;
    if (!sched) return { ...row, kehadiran: 'Libur', late: 0 };

    const startMin = toMinutes(sched.start);
    const endMin   = toMinutes(sched.end);
    const datangMin = row.datang ? toMinutes(row.datang) : null;
    const pulangMin = row.pulang ? toMinutes(row.pulang) : null;

    const checkinOk  = datangMin !== null && datangMin <= startMin + LATE_TOLERANCE;
    const checkoutOk = pulangMin !== null && pulangMin >= endMin   - LATE_TOLERANCE;
    const kehadiran  = checkinOk && checkoutOk ? 'Hadir' : 'Tidak Tercatat';
    const late       = datangMin !== null && datangMin > startMin ? datangMin - startMin : 0;

    return { ...row, kehadiran, late };
  });
};

// ─── Agregat per karyawan ────────────────────────────────────────────────────
export const buildAggregatedRecap = (logs) => {
  const rows = buildRows(logs);
  const byPerson = {};

  rows.forEach((r) => {
    if (!byPerson[r.name])
      byPerson[r.name] = { nama: r.name, kehadiran: 0, terlambat: 0 };
    if (r.kehadiran === 'Hadir')    byPerson[r.name].kehadiran++;
    if (r.late > 0)                 byPerson[r.name].terlambat++;
  });

  return Object.values(byPerson).sort((a, b) => a.nama.localeCompare(b.nama));
};

// ─── Kirim ke Google Sheet Sheet2 ────────────────────────────────────────────
export const sendRecapToSheet = async () => {
  try {
    const raw  = localStorage.getItem('attendance_logs');
    const logs = raw ? JSON.parse(raw) : [];
    const recap = buildAggregatedRecap(logs);

    await fetch(GOOGLE_SHEET_WEBHOOK, {
      method: 'POST',
      body: JSON.stringify({ action: 'sendRecap', recap }),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    });
  } catch {
    // Gagal kirim tidak boleh mengganggu UI
  }
};

// ─── Kirim Absensi ke API Backend Proyek HR ──────────────────────────────────
export const sendAttendanceToHrBackend = async (employeeName, type, timeStr, dateStr) => {
  try {
    const baseUrl = getHrApiUrl();
    
    // 1. Ambil log hari ini dari database untuk mencocokkan record
    const searchRes = await fetch(`${baseUrl}/time/attendance?search=${encodeURIComponent(employeeName)}`);
    const searchData = await searchRes.json();
    
    let existingLog = null;
    if (searchData && Array.isArray(searchData.data)) {
      const todayNorm = normalizeDateStr(dateStr);
      existingLog = searchData.data.find(log => {
        const logDateNorm = normalizeDateStr(log.attendance_date);
        return logDateNorm === todayNorm && log.employee_name === employeeName;
      });
    }

    if (type === 'Datang') {
      if (existingLog) {
        console.log("Karyawan sudah absen datang di database HR.");
        return;
      }
      // Create new record
      await fetch(`${baseUrl}/time/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_name: employeeName,
          attendance_date: dateStr,
          check_in: timeStr,
          check_out: '',
          status: 'Present'
        })
      });
    } else if (type === 'Pulang') {
      if (existingLog) {
        // Update check_out time on existing log
        await fetch(`${baseUrl}/time/attendance/${existingLog.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            check_out: timeStr
          })
        });
      } else {
        // Clock out without clock in
        await fetch(`${baseUrl}/time/attendance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employee_name: employeeName,
            attendance_date: dateStr,
            check_in: '',
            check_out: timeStr,
            status: 'Present'
          })
        });
      }
    }
  } catch (err) {
    console.error("Gagal mengirim absensi ke database aplikasi HR:", err);
  }
};
