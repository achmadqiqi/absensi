import React, { useState, useEffect } from 'react';
import AdminLogin from '../components/AdminLogin';
import AttendanceRecap from '../components/AttendanceRecap';

const ADMIN_PASSWORD_KEY = 'admin_password';

const GOOGLE_SHEET_WEBHOOK = "https://script.google.com/macros/s/AKfycbyvB0ApXUXXGd_WMyNcZS4nvUzCGkEtyNOdg_-n-0DEKQtxupN9HfJJRQqScjd0_qh6kg/exec";


const TABS = [
  { key: 'karyawan', label: '👤 Data Karyawan' },
  { key: 'rekap',    label: '📊 Rekap Absensi' },
];

const Admin = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState('karyawan');
  const [employees, setEmployees] = useState(() => {
    const data = localStorage.getItem('employees');
    return data ? JSON.parse(data) : [];
  });
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [isFetching, setIsFetching] = useState(false);

  // PENTING: useEffect harus SEBELUM conditional return agar tidak melanggar Rules of Hooks
  useEffect(() => {
    if (!isAuthenticated) return; // Hanya fetch jika sudah login
    const fetchEmployees = async () => {
      setIsFetching(true);
      console.log('[Admin] 🚀 Mulai fetch data karyawan dari Sheet 3...');
      console.log('[Admin] 🔗 URL:', `${GOOGLE_SHEET_WEBHOOK}?action=getEmployees`);
      try {
        const response = await fetch(`${GOOGLE_SHEET_WEBHOOK}?action=getEmployees`);
        console.log('[Admin] 📡 Response status:', response.status, response.ok ? 'OK' : 'GAGAL');
        const text = await response.text();
        console.log('[Admin] 📄 Raw response:', text);
        let result;
        try {
          result = JSON.parse(text);
        } catch {
          console.error('[Admin] ❌ Respons bukan JSON valid. Kemungkinan script belum di-deploy versi baru.');
          return;
        }
        console.log('[Admin] ✅ Parsed result:', result);
        if (result.status === 'ok' && Array.isArray(result.employees)) {
          console.log(`[Admin] 👥 Berhasil dapat ${result.employees.length} karyawan:`, result.employees);
          setEmployees(result.employees);
          localStorage.setItem('employees', JSON.stringify(result.employees));
        } else {
          console.warn('[Admin] ⚠️ Data tidak valid atau employees bukan array:', result);
        }
      } catch (err) {
        console.error('[Admin] ❌ Fetch error:', err.message, err);
      } finally {
        setIsFetching(false);
        console.log('[Admin] 🏁 Selesai fetch data karyawan.');
      }
    };
    fetchEmployees();
  }, [isAuthenticated]); // Jalankan ulang setiap kali user berhasil login

  if (!isAuthenticated) {
    return <AdminLogin onSuccess={() => setIsAuthenticated(true)} />;
  }

  const saveToStorage = async (updatedList) => {
    setEmployees(updatedList);
    localStorage.setItem('employees', JSON.stringify(updatedList));

    try {
      await fetch(GOOGLE_SHEET_WEBHOOK, {
        method: "POST",
        body: JSON.stringify({ action: 'syncEmployees', employees: updatedList }),
        headers: { "Content-Type": "text/plain;charset=utf-8" }
      });
    } catch (err) {
      console.error("Gagal sinkronisasi data karyawan ke Google Sheet", err);
    }
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newId.trim() || !newName.trim()) return;
    if (employees.some(emp => emp.id === newId.trim())) {
      alert('Error: ID Karyawan sudah terdaftar!');
      return;
    }
    const updated = [...employees, { id: newId.trim(), name: newName.trim() }];
    saveToStorage(updated);
    setNewId('');
    setNewName('');
  };

  const handleDelete = (id) => {
    if (window.confirm(`Hapus karyawan dengan ID ${id}?`)) {
      saveToStorage(employees.filter(emp => emp.id !== id));
    }
  };

  const handleChangePassword = (e) => {
    e.preventDefault();
    const storedPassword = localStorage.getItem(ADMIN_PASSWORD_KEY) || 'admin123';
    if (currentPassword !== storedPassword) {
      setPwMsg('Password lama tidak sesuai!');
      return;
    }
    if (newPassword.length < 4) {
      setPwMsg('Password baru minimal 4 karakter!');
      return;
    }
    localStorage.setItem(ADMIN_PASSWORD_KEY, newPassword);
    setPwMsg('Password berhasil diubah!');
    setCurrentPassword('');
    setNewPassword('');
    setTimeout(() => setPwMsg(''), 3000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* ── Tab Navigation ── */}
      <div style={{
        display: 'flex',
        background: 'var(--surface-light)',
        borderRadius: 'var(--radius-md)',
        padding: '0.35rem',
        gap: '0.35rem',
      }}>
        {TABS.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              flex: 1,
              padding: '0.6rem 1rem',
              borderRadius: 'calc(var(--radius-md) - 2px)',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
              transition: 'all 0.2s ease',
              background: activeTab === tab.key
                ? 'linear-gradient(135deg, var(--primary-color), var(--primary-light))'
                : 'transparent',
              color: activeTab === tab.key ? '#fff' : 'var(--text-secondary)',
              boxShadow: activeTab === tab.key ? '0 2px 8px rgba(99,102,241,0.35)' : 'none',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Tab: Data Karyawan ── */}
      {activeTab === 'karyawan' && (
        <>
          {/* Employee Management */}
          <div className="card">
            <h2 style={{ fontSize: '1.25rem', marginBottom: '1.5rem', textAlign: 'center' }}>
              Kelola Data Karyawan
            </h2>
            <form onSubmit={handleAdd} style={{ marginBottom: '2rem' }}>
              <div className="info-grid">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">ID Karyawan</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Contoh: K001"
                    value={newId}
                    onChange={(e) => setNewId(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Nama Lengkap</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Contoh: John Doe"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn-primary" style={{ marginTop: '1rem', background: 'var(--success-color)', boxShadow: '0 4px 14px 0 rgba(16,185,129,0.3)' }}>
                + Tambah Karyawan
              </button>
            </form>

            <div style={{ padding: '1rem', background: 'var(--surface-light)', borderRadius: 'var(--radius-md)' }}>
              <h3 style={{ fontSize: '1rem', marginBottom: '1rem' }}>
                Daftar Karyawan ({employees.length})
                {isFetching && <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 400, marginLeft: '0.5rem' }}>⏳ Memuat dari Sheet...</span>}
              </h3>
              {employees.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                  Belum ada data. Silakan tambah di atas.
                </p>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Nama</th>
                      <th style={{ width: '80px', textAlign: 'center' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp) => (
                      <tr key={emp.id}>
                        <td><strong>{emp.id}</strong></td>
                        <td>{emp.name}</td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            onClick={() => handleDelete(emp.id)}
                            style={{ background: 'transparent', color: 'var(--error-color)', border: 'none', cursor: 'pointer', padding: '0.25rem', fontWeight: 600 }}
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Change Password */}
          <div className="card">
            <h2 style={{ fontSize: '1.1rem', marginBottom: '1.5rem', textAlign: 'center' }}>
              🔑 Ganti Password Admin
            </h2>
            <form onSubmit={handleChangePassword}>
              <div className="form-group">
                <label className="form-label">Password Lama</label>
                <input type="password" className="form-input" value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); setPwMsg(''); }} required />
              </div>
              <div className="form-group">
                <label className="form-label">Password Baru</label>
                <input type="password" className="form-input" value={newPassword} onChange={(e) => { setNewPassword(e.target.value); setPwMsg(''); }} required />
              </div>
              {pwMsg && (
                <div className={`alert-banner ${pwMsg.includes('berhasil') ? 'success' : 'error'}`} style={{ marginBottom: '1rem' }}>
                  {pwMsg}
                </div>
              )}
              <button type="submit" className="btn-primary">Ganti Password</button>
            </form>

            <div style={{ marginTop: '1.5rem', padding: '0.75rem', background: 'rgba(245,158,11,0.1)', borderRadius: 'var(--radius-md)', border: '1px solid rgba(245,158,11,0.2)' }}>
              <p style={{ fontSize: '0.8rem', color: 'var(--warning-color)', textAlign: 'center' }}>
                Password default: <strong>admin123</strong>. Segera ubah setelah pertama kali login.
              </p>
            </div>
          </div>
        </>
      )}

      {/* ── Tab: Rekap Absensi ── */}
      {activeTab === 'rekap' && <AttendanceRecap />}

      {/* Logout */}
      <button
        onClick={() => setIsAuthenticated(false)}
        className="btn-primary"
        style={{ background: 'transparent', color: 'var(--text-secondary)', border: '1px solid var(--surface-light)' }}
      >
        Keluar (Logout Admin)
      </button>
    </div>
  );
};

export default Admin;
