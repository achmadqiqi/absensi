import React, { useState, useEffect } from 'react';
import useGeolocation from '../hooks/useGeolocation';
import { getDistance } from '../utils/geo';
import { sendRecapToSheet } from '../utils/recap';

const OFFICE_COORDINATES = {
  // Koordinat disesuaikan dengan posisi device aktual - Raga Pool, Kediri
  lat: -7.823657756374176,
  lng: 111.98661283746083
};

const ATTENDANCE_RADIUS_METERS = 25;
const GOOGLE_SHEET_WEBHOOK = "https://script.google.com/macros/s/AKfycbyvB0ApXUXXGd_WMyNcZS4nvUzCGkEtyNOdg_-n-0DEKQtxupN9HfJJRQqScjd0_qh6kg/exec";

const AttendanceCard = () => {
  const location = useGeolocation();
  const [distance, setDistance] = useState(null);
  const [isInRange, setIsInRange] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [employeeName, setEmployeeName] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Memuat Lokasi...');
  const [alertState, setAlertState] = useState(null); // { type: 'success' | 'error', text: '' }

  const [todayLog, setTodayLog] = useState({ datang: null, pulang: null });

  // Ambil data karyawan terbaru dari Sheet 3 setiap kali aplikasi diakses
  useEffect(() => {
    const fetchEmployees = async () => {
      if (GOOGLE_SHEET_WEBHOOK === "MASUKKAN_URL_WEB_APP_GOOGLE_SCRIPT_DI_SINI") return;
      try {
        const response = await fetch(`${GOOGLE_SHEET_WEBHOOK}?action=getEmployees`);
        const result = await response.json();
        if (result.status === 'ok' && result.employees) {
          localStorage.setItem('employees', JSON.stringify(result.employees));
        }
      } catch (err) {
        console.error("Gagal memuat data karyawan dari Google Sheet", err);
      }
    };
    fetchEmployees();
  }, []);


  // Load specific log for current ID
  const loadDailyLog = (id) => {
    if (!id) {
      setTodayLog({ datang: null, pulang: null });
      return;
    }
    const logsData = localStorage.getItem('attendance_logs');
    if (logsData) {
      const logs = JSON.parse(logsData);
      const today = new Date().toLocaleDateString();

      const userLogs = logs.filter(log => log.id === id && log.date === today);
      const datangLog = userLogs.find(l => l.type === 'Datang');
      const pulangLog = userLogs.find(l => l.type === 'Pulang');

      setTodayLog({
        datang: datangLog ? datangLog.time : null,
        pulang: pulangLog ? pulangLog.time : null
      });
    } else {
      setTodayLog({ datang: null, pulang: null });
    }
  };

  // Watch for ID changes to find matches
  useEffect(() => {
    const id = employeeId.trim();
    if (id) {
      const empData = localStorage.getItem('employees');
      if (empData) {
        const employees = JSON.parse(empData);
        const match = employees.find(emp => emp.id === id);
        if (match) {
          setEmployeeName(match.name);
          loadDailyLog(id);
          return;
        }
      }
    }
    setEmployeeName('');
    loadDailyLog('');
  }, [employeeId]);

  // Handle GPS checks
  useEffect(() => {
    if (location.error) {
      setStatusMessage(`Gagal mendeteksi lokasi: ${location.error.message}`);
      setDistance(null);
      setIsInRange(false);
      return;
    }

    if (location.loaded && location.coordinates.lat && location.coordinates.lng) {
      const dist = getDistance(
        location.coordinates.lat,
        location.coordinates.lng,
        OFFICE_COORDINATES.lat,
        OFFICE_COORDINATES.lng
      );

      const roundedDist = Math.round(dist);
      setDistance(roundedDist);

      if (roundedDist <= ATTENDANCE_RADIUS_METERS) {
        setIsInRange(true);
        setStatusMessage('Terkoneksi - Di dalam area kantor.');
      } else {
        setIsInRange(false);
        setStatusMessage(`Di luar zona absen (Radius > ${ATTENDANCE_RADIUS_METERS}m). Silakan mendekat.`);
      }
    }
  }, [location]);

  // Generalized attendance submission
  const processAttendance = async (type) => {
    if (!isInRange) {
      setAlertState({ type: 'error', text: 'Absen Gagal: Anda berada di luar radius kantor!' });
      return;
    }

    if (!employeeName) {
      setAlertState({ type: 'error', text: 'Absen Gagal: ID Karyawan tidak terdaftar.' });
      return;
    }

    setIsLoading(true);
    setAlertState(null);

    const now = new Date();
    const timeStr = now.toLocaleTimeString();
    const dateStr = now.toLocaleDateString();

    // 1. Send to Google Sheets (if webhook configured)
    let gSheetSuccess = true;
    if (GOOGLE_SHEET_WEBHOOK !== "MASUKKAN_URL_WEB_APP_GOOGLE_SCRIPT_DI_SINI") {
      try {
        const payload = {
          waktu: now.toLocaleString('id-ID'),
          nama: employeeName,
          tipe: type, // Datang or Pulang
          latitude: location.coordinates.lat,
          longitude: location.coordinates.lng,
          jarak: distance
        };

        await fetch(GOOGLE_SHEET_WEBHOOK, {
          method: "POST",
          body: JSON.stringify(payload),
          headers: { "Content-Type": "text/plain;charset=utf-8" }
        });
        // Ignoring specific response logic for text/plain due to opaque responses
      } catch (error) {
        if (error.name !== 'SyntaxError') {
          console.error("G-Sheet Sync error:", error);
        }
      }
    }

    // 2. Save locally
    const logEntry = { id: employeeId.trim(), name: employeeName, type, time: timeStr, date: dateStr };
    const existingLogs = JSON.parse(localStorage.getItem('attendance_logs') || '[]');
    existingLogs.push(logEntry);
    localStorage.setItem('attendance_logs', JSON.stringify(existingLogs));

    // Update specific UI state
    setTodayLog(prev => ({ ...prev, [type.toLowerCase()]: timeStr }));

    // Notification Output
    setAlertState({ type: 'success', text: `Absen Berhasil: ${type} tercatat pada ${timeStr}` });
    setIsLoading(false);

    // 3. Auto-sync rekap ke Sheet2 & beritahu komponen Rekap
    sendRecapToSheet();
    window.dispatchEvent(new Event('attendance_updated'));

    // Auto clear alert
    setTimeout(() => setAlertState(null), 5000);
  };

  const getStatusClass = () => {
    if (!location.loaded) return 'loading';
    if (location.error) return 'out-of-range';
    return isInRange ? 'in-range' : 'out-of-range';
  };

  return (
    <div className="card">
      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
        <img
          src="/ragapool-logo.png"
          alt="Ragapool Logo"
          style={{ width: '180px', height: 'auto', objectFit: 'contain' }}
        />
      </div>

      <div className={`status-badge ${getStatusClass()}`}>
        <span className="status-dot"></span>
        {isInRange ? "Lokasi Valid" : (!location.loaded ? "Mencari Sinyal GPS..." : "Peringatan Jarak")}
      </div>

      {/* Alert Banner */}
      {alertState && (
        <div className={`alert-banner ${alertState.type}`}>
          {alertState.text}
        </div>
      )}

      {/* Forms Input */}
      <div className="form-group" style={{ marginBottom: '1rem' }}>
        <label className="form-label">ID Karyawan</label>
        <input
          type="text"
          className="form-input"
          placeholder="Masukkan ID Anda..."
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value.toUpperCase())}
          disabled={isLoading}
        />
      </div>

      <div className="form-group">
        <label className="form-label">Nama Karyawan</label>
        <div
          style={{
            padding: '0.75rem 1rem',
            background: 'var(--bg-color)',
            borderRadius: 'var(--radius-md)',
            border: '1px dashed rgba(255,255,255,0.2)',
            minHeight: '46px',
            color: employeeName ? 'var(--text-primary)' : 'var(--text-secondary)'
          }}
        >
          {employeeName || "ID tidak terdaftar"}
        </div>
      </div>

      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {statusMessage}
        </p>
      </div>

      <div className="info-grid" style={{ marginBottom: '1rem' }}>
        <div className="info-item">
          <span className="info-label">Jarak Saat Ini</span>
          <span className="info-value">
            {distance !== null ? `${distance} m` : '--'}
          </span>
        </div>
        <div className="info-item">
          <span className="info-label">Batas Max</span>
          <span className="info-value">{ATTENDANCE_RADIUS_METERS} m</span>
        </div>
      </div>

      {employeeName && (
        <div className="mini-log" style={{ margin: '1rem 0', padding: '1rem', background: 'var(--surface-light)', borderRadius: 'var(--radius-md)' }}>
          <h4 style={{ fontSize: '0.85rem', marginBottom: '0.5rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Log Absen Hari Ini</h4>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
            <span>🚶 Datang:</span> <strong>{todayLog.datang || '--:--:--'}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
            <span>🏠 Pulang:</span> <strong>{todayLog.pulang || '--:--:--'}</strong>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
        <button
          className="btn-primary"
          onClick={() => processAttendance('Datang')}
          disabled={isLoading || !employeeName || todayLog.datang != null} // Disable if already checked in
        >
          {isLoading ? <span className="spinner"></span> : null}
          DATANG
        </button>

        <button
          className="btn-primary"
          onClick={() => processAttendance('Pulang')}
          disabled={isLoading || !employeeName || todayLog.pulang != null || !todayLog.datang} // Disable if checked out, or didn't check in
          style={{
            background: (!employeeName || !todayLog.datang || todayLog.pulang) ? 'var(--surface-light)' : 'var(--warning-color)',
            color: (!employeeName || !todayLog.datang || todayLog.pulang) ? 'var(--text-secondary)' : '#fff',
          }}
        >
          {isLoading && todayLog.datang ? <span className="spinner"></span> : null}
          PULANG
        </button>
      </div>

      {/* ── Aturan Absensi ── */}
      <div style={{
        marginTop: '1.75rem',
        borderRadius: 'var(--radius-md)',
        overflow: 'hidden',
        border: '1px solid rgba(99,102,241,0.2)',
      }}>
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(99,102,241,0.15), rgba(139,92,246,0.15))',
          padding: '0.65rem 1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          borderBottom: '1px solid rgba(99,102,241,0.15)',
        }}>
          <span style={{ fontSize: '1rem' }}>📋</span>
          <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--primary-light)', letterSpacing: '0.03em' }}>
            ATURAN ABSENSI
          </span>
        </div>

        {/* Body */}
        <div style={{ padding: '0.85rem 1rem', background: 'rgba(255,255,255,0.02)' }}>

          {/* Jam Kerja */}
          <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
            Jam Kerja
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', marginBottom: '0.85rem' }}>
            {[
              { hari: 'Senin – Jumat', jam: '08:00 – 16:00', icon: '🗓️' },
              { hari: 'Sabtu',         jam: '07:00 – 12:00', icon: '🗓️' },
            ].map(r => (
              <div key={r.hari} style={{
                background: 'var(--surface-light)',
                borderRadius: 'var(--radius-md)',
                padding: '0.5rem 0.75rem',
              }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '0.15rem' }}>{r.hari}</div>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'monospace' }}>{r.jam}</div>
              </div>
            ))}
          </div>

          {/* Ketentuan */}
          <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
            Ketentuan Kehadiran
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {[
              { icon: '✅', color: '#10b981', text: 'Absen masuk paling lambat 15 menit setelah jam masuk' },
              { icon: '✅', color: '#10b981', text: 'Absen pulang minimal 15 menit sebelum jam pulang' },
              { icon: '❌', color: '#ef4444', text: 'Kehadiran tidak tercatat jika melewati batas toleransi' },
              { icon: '📍', color: '#6366f1', text: `Wajib berada dalam radius ${ATTENDANCE_RADIUS_METERS} meter dari kantor` },
            ].map((item, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'flex-start', gap: '0.5rem',
                padding: '0.4rem 0.6rem',
                background: 'var(--surface-light)',
                borderRadius: 'calc(var(--radius-md) - 2px)',
                borderLeft: `3px solid ${item.color}`,
              }}>
                <span style={{ fontSize: '0.8rem', flexShrink: 0, marginTop: '0.05rem' }}>{item.icon}</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>{item.text}</span>
              </div>
            ))}
          </div>

          {/* Libur */}
          <div style={{
            marginTop: '0.6rem', padding: '0.4rem 0.75rem',
            background: 'rgba(245,158,11,0.08)',
            borderRadius: 'calc(var(--radius-md) - 2px)',
            border: '1px solid rgba(245,158,11,0.2)',
            display: 'flex', alignItems: 'center', gap: '0.5rem',
          }}>
            <span style={{ fontSize: '0.8rem' }}>🏖️</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--warning-color)' }}>
              Minggu & hari libur nasional: <strong>tidak ada absensi</strong>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AttendanceCard;
