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
  'https://script.google.com/macros/s/AKfycby44Lw7jgQBafFJZvrwnrS2kDFCMG0GR2-hh4vipp5o8dXELccmL5xiMwWcKDzNIHtRKA/exec';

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
