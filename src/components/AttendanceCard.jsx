import React, { useState, useEffect } from 'react';
import useGeolocation from '../hooks/useGeolocation';
import { getDistance } from '../utils/geo';
import { sendRecapToSheet, sendAttendanceToHrBackend, getHrApiUrl, normalizeDateStr } from '../utils/recap';
import { registerBiometrics, authenticateBiometrics, checkBiometricsSupport } from '../utils/biometrics';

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
  const [employeesList, setEmployeesList] = useState(() => {
    const saved = localStorage.getItem('employees');
    return saved ? JSON.parse(saved) : [];
  });

  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Memuat Lokasi...');
  const [alertState, setAlertState] = useState(null); // { type: 'success' | 'error', text: '' }

  const [todayLog, setTodayLog] = useState({ datang: null, pulang: null });

  // Biometrics state
  const [isBiometricsSupported, setIsBiometricsSupported] = useState(false);
  const [isBiometricsRegistered, setIsBiometricsRegistered] = useState(false);

  // Check biometrics support on load
  useEffect(() => {
    checkBiometricsSupport().then(supported => {
      setIsBiometricsSupported(supported);
    });
  }, []);

  // Sync employees list from HR Database or fallback to Sheets
  useEffect(() => {
    const fetchEmployees = async () => {
      try {
        const baseUrl = getHrApiUrl();
        const response = await fetch(`${baseUrl}/employees`);
        const result = await response.json();
        if (result && Array.isArray(result.data)) {
          const mappedEmployees = result.data.map(emp => ({
            id: emp.employee_code || emp.id,
            name: emp.full_name
          }));
          localStorage.setItem('employees', JSON.stringify(mappedEmployees));
          setEmployeesList(mappedEmployees);
          return; // Selesai jika dari API HR sukses
        }
      } catch (err) {
        console.warn("Gagal memuat dari API HR, mencoba dari Google Sheet...", err);
      }

      // Fallback ke Google Sheets
      if (GOOGLE_SHEET_WEBHOOK === "MASUKKAN_URL_WEB_APP_GOOGLE_SCRIPT_DI_SINI") return;
      try {
        const response = await fetch(`${GOOGLE_SHEET_WEBHOOK}?action=getEmployees`);
        const result = await response.json();
        if (result.status === 'ok' && result.employees) {
          localStorage.setItem('employees', JSON.stringify(result.employees));
          setEmployeesList(result.employees);
        }
      } catch (err) {
        console.error("Gagal memuat data karyawan dari Google Sheet", err);
      }
    };
    fetchEmployees();
  }, []);

  // Update biometric registration status when employeeId changes
  useEffect(() => {
    const id = employeeId.trim();
    if (id) {
      const savedCredsRaw = localStorage.getItem('employee_biometrics') || '[]';
      const savedCreds = JSON.parse(savedCredsRaw);
      const isReg = savedCreds.some(c => c.employeeId === id);
      setIsBiometricsRegistered(isReg);
    } else {
      setIsBiometricsRegistered(false);
    }
  }, [employeeId]);

  // Load specific log for current ID from API instead of localStorage
  const loadDailyLog = async (id, name) => {
    if (!id || !name) {
      setTodayLog({ datang: null, pulang: null });
      return;
    }
    try {
      const baseUrl = getHrApiUrl();
      const response = await fetch(`${baseUrl}/time/attendance?search=${encodeURIComponent(name)}`);
      const result = await response.json();
      if (result && Array.isArray(result.data)) {
        const today = new Date().toLocaleDateString('id-ID');
        const todayNorm = normalizeDateStr(today);
        
        const todayEntry = result.data.find(log => {
          const logDateNorm = normalizeDateStr(log.attendance_date);
          return logDateNorm === todayNorm && log.employee_name === name;
        });

        if (todayEntry) {
          setTodayLog({
            datang: todayEntry.check_in || null,
            pulang: todayEntry.check_out || null
          });
          return;
        }
      }
    } catch (err) {
      console.error("Gagal mengambil daily log dari API HR:", err);
    }
    
    // Fallback to local storage
    const logsData = localStorage.getItem('attendance_logs');
    if (logsData) {
      const logs = JSON.parse(logsData);
      const today = new Date().toLocaleDateString('id-ID');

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
    const id = employeeId.trim().toUpperCase();
    if (id) {
      const match = employeesList.find(emp => emp.id.toUpperCase() === id);
      if (match) {
        setEmployeeName(match.name);
        loadDailyLog(id, match.name);
        return;
      }
    }
    setEmployeeName('');
    loadDailyLog('', '');
  }, [employeeId, employeesList]);

  // Watch for GPS changes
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

  // Handle Biometrics Registration
  const handleRegisterBiometrics = async () => {
    if (!employeeId || !employeeName) return;
    setIsLoading(true);
    const result = await registerBiometrics(employeeId.trim().toUpperCase(), employeeName);
    setIsLoading(false);
    if (result.success) {
      setIsBiometricsRegistered(true);
      setAlertState({ type: 'success', text: 'Biometrik (Sidik Jari) berhasil didaftarkan di perangkat ini!' });
    } else {
      setAlertState({ type: 'error', text: `Pendaftaran biometrik gagal: ${result.error || 'Dibatalkan'}` });
    }
    setTimeout(() => setAlertState(null), 5000);
  };

  // Handle Biometrics Login
  const handleBiometricsLogin = async () => {
    setIsLoading(true);
    setAlertState(null);
    const result = await authenticateBiometrics();
    setIsLoading(false);

    if (result.success) {
      setEmployeeId(result.employeeId);
      setEmployeeName(result.employeeName);
      setAlertState({ type: 'success', text: `Otentikasi Berhasil: Halo ${result.employeeName}!` });
    } else {
      setAlertState({ type: 'error', text: `Otentikasi biometrik gagal: ${result.error || 'Dibatalkan'}` });
    }
    setTimeout(() => setAlertState(null), 5000);
  };

  // Process attendance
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
    const timeStr = now.toLocaleTimeString('id-ID');
    const dateStr = now.toLocaleDateString('id-ID');

    // 1. Kirim ke API database aplikasi HR
    await sendAttendanceToHrBackend(employeeName, type, timeStr, dateStr);

    // 2. Kirim ke Google Sheets (jika dikonfigurasi)
    if (GOOGLE_SHEET_WEBHOOK !== "MASUKKAN_URL_WEB_APP_GOOGLE_SCRIPT_DI_SINI") {
      try {
        const payload = {
          waktu: now.toLocaleString('id-ID'),
          nama: employeeName,
          tipe: type,
          latitude: location.coordinates.lat,
          longitude: location.coordinates.lng,
          jarak: distance
        };

        await fetch(GOOGLE_SHEET_WEBHOOK, {
          method: "POST",
          body: JSON.stringify(payload),
          headers: { "Content-Type": "text/plain;charset=utf-8" }
        });
      } catch (error) {
        console.warn("G-Sheet Sync error:", error);
      }
    }

    // 3. Simpan secara lokal
    const logEntry = { id: employeeId.trim().toUpperCase(), name: employeeName, type, time: timeStr, date: dateStr };
    const existingLogs = JSON.parse(localStorage.getItem('attendance_logs') || '[]');
    existingLogs.push(logEntry);
    localStorage.setItem('attendance_logs', JSON.stringify(existingLogs));

    // Update state log hari ini
    setTodayLog(prev => ({ ...prev, [type.toLowerCase()]: timeStr }));

    // Tampilkan pemberitahuan sukses
    setAlertState({ type: 'success', text: `Absen Berhasil: ${type} tercatat pada ${timeStr}` });
    setIsLoading(false);

    // Kirim rekapitulasi sheet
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
          onError={(e) => {
            e.target.style.display = 'none'; // Sembunyikan jika tidak ada file lokalnya
          }}
        />
        <h2 style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--text-primary)', marginTop: '0.5rem' }}>Portal Absensi GPS</h2>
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

      {/* Biometrics Login Button */}
      {isBiometricsSupported && (
        <div style={{ marginBottom: '1rem', textAlign: 'right' }}>
          <button 
            onClick={handleBiometricsLogin} 
            disabled={isLoading}
            className="btn-primary" 
            style={{ 
              display: 'inline-flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              gap: '0.4rem', 
              width: 'auto', 
              padding: '0.5rem 1rem', 
              fontSize: '0.8rem',
              background: 'rgba(99, 102, 241, 0.1)',
              border: '1px solid rgba(99, 102, 241, 0.2)',
              color: '#818cf8',
              boxShadow: 'none'
            }}
          >
            🔑 Login Sidik Jari
          </button>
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
            background: 'var(--surface-light)',
            borderRadius: 'var(--radius-md)',
            border: '1px dashed rgba(255,255,255,0.1)',
            minHeight: '46px',
            color: employeeName ? 'var(--text-primary)' : 'var(--text-secondary)',
            fontWeight: employeeName ? '600' : 'normal',
            display: 'flex',
            alignItems: 'center'
          }}
        >
          {employeeName || "ID tidak terdaftar"}
        </div>
      </div>

      {/* Biometrics Register Option */}
      {employeeName && isBiometricsSupported && (
        <div style={{ 
          margin: '1rem 0', 
          padding: '0.75rem', 
          background: 'rgba(255,255,255,0.02)', 
          borderRadius: 'var(--radius-md)', 
          border: '1px solid rgba(255,255,255,0.05)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            {isBiometricsRegistered 
              ? "Sidik jari terdaftar di perangkat ini." 
              : "Daftarkan sidik jari untuk masuk cepat."}
          </div>
          <button
            onClick={handleRegisterBiometrics}
            disabled={isLoading}
            style={{
              padding: '0.35rem 0.75rem',
              fontSize: '0.7rem',
              fontWeight: '600',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              background: isBiometricsRegistered ? 'rgba(16, 185, 129, 0.1)' : 'var(--primary-color)',
              color: isBiometricsRegistered ? 'var(--success-color)' : '#fff'
            }}
          >
            {isBiometricsRegistered ? "Ubah/Daftar Lagi" : "Daftarkan Sidik Jari"}
          </button>
        </div>
      )}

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
          disabled={isLoading || !employeeName || todayLog.datang != null || !isInRange}
        >
          DATANG
        </button>

        <button
          className="btn-primary"
          onClick={() => processAttendance('Pulang')}
          disabled={isLoading || !employeeName || todayLog.pulang != null || !todayLog.datang || !isInRange}
          style={{
            background: (!employeeName || !todayLog.datang || todayLog.pulang || !isInRange) ? 'var(--surface-light)' : 'var(--warning-color)',
            color: (!employeeName || !todayLog.datang || todayLog.pulang || !isInRange) ? 'var(--text-secondary)' : '#fff',
          }}
        >
          PULANG
        </button>
      </div>

      {/* Aturan Absensi */}
      <div style={{
        marginTop: '1.75rem',
        paddingTop: '1.5rem',
        borderTop: '1px solid rgba(255,255,255,0.05)',
        fontSize: '0.78rem',
        color: 'var(--text-secondary)',
        lineHeight: '1.5',
        textAlign: 'left'
      }}>
        <strong style={{ display: 'block', color: 'var(--text-primary)', marginBottom: '0.4rem' }}>⚠️ Aturan Absensi:</strong>
        1. Anda harus berada di **radius {ATTENDANCE_RADIUS_METERS} meter** dari Kantor Raga Pool.
        <br />2. Nyalakan GPS berakurasi tinggi pada ponsel Anda.
        <br />3. Hubungi administrator jika ID Karyawan Anda tidak terdaftar.
      </div>
    </div>
  );
};

export default AttendanceCard;
