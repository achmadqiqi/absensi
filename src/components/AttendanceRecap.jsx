import React, { useMemo, useState, useEffect } from 'react';
import { buildAggregatedRecap } from '../utils/recap';

const AttendanceRecap = () => {
  const [logs, setLogs] = useState(() => {
    const raw = localStorage.getItem('attendance_logs');
    return raw ? JSON.parse(raw) : [];
  });
  const [lastSync, setLastSync] = useState(null);

  // Dengarkan perubahan storage dari tab/komponen lain
  useEffect(() => {
    const onStorage = () => {
      const raw = localStorage.getItem('attendance_logs');
      setLogs(raw ? JSON.parse(raw) : []);
      setLastSync(new Date().toLocaleTimeString('id-ID'));
    };
    window.addEventListener('attendance_updated', onStorage);
    return () => window.removeEventListener('attendance_updated', onStorage);
  }, []);

  const recap = useMemo(() => buildAggregatedRecap(logs), [logs]);

  const totalHadir    = recap.reduce((s, r) => s + r.kehadiran, 0);
  const totalTerlambat = recap.reduce((s, r) => s + r.terlambat, 0);

  return (
    <div className="card" style={{ padding: '1.5rem' }}>
      <h2 style={{ fontSize: '1.25rem', marginBottom: '0.4rem', textAlign: 'center' }}>
        📊 Rekap Absensi Karyawan
      </h2>

      {/* Auto-sync indicator */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: '0.4rem', marginBottom: '1.25rem',
      }}>
        <span style={{
          width: 8, height: 8, borderRadius: '50%',
          background: 'var(--success-color)',
          boxShadow: '0 0 6px var(--success-color)',
          animation: 'pulse 2s infinite',
          display: 'inline-block',
        }} />
        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          Auto-sync aktif
          {lastSync && <> · Terakhir diperbarui: <strong style={{ color: 'var(--text-primary)' }}>{lastSync}</strong></>}
        </span>
      </div>

      {/* Summary cards */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
        gap: '0.75rem', marginBottom: '1.5rem',
      }}>
        {[
          { label: 'Karyawan',   value: recap.length,    color: 'var(--primary-light)' },
          { label: 'Total Hadir (hari)', value: totalHadir, color: 'var(--success-color)' },
          { label: 'Total Terlambat',   value: totalTerlambat, color: 'var(--warning-color)' },
        ].map(s => (
          <div key={s.label} style={{
            background: 'var(--surface-light)', borderRadius: 'var(--radius-md)',
            padding: '0.75rem', textAlign: 'center',
            borderTop: `3px solid ${s.color}`,
          }}>
            <div style={{ fontSize: '1.7rem', fontWeight: 700, color: s.color }}>{s.value}</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.3 }}>
              {s.label}
            </div>
          </div>
        ))}
      </div>

      {/* Table */}
      {recap.length === 0 ? (
        <div style={{
          padding: '2.5rem', textAlign: 'center',
          background: 'var(--surface-light)', borderRadius: 'var(--radius-md)',
          color: 'var(--text-secondary)', fontSize: '0.9rem',
        }}>
          Belum ada data absensi.
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="admin-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Nama Karyawan</th>
                <th style={{ textAlign: 'center' }}>Kehadiran</th>
                <th style={{ textAlign: 'center' }}>Terlambat</th>
              </tr>
            </thead>
            <tbody>
              {recap.map((row, i) => (
                <tr key={row.nama}>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{i + 1}</td>
                  <td><strong>{row.nama}</strong></td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                      padding: '0.25rem 0.75rem', borderRadius: '999px',
                      background: row.kehadiran > 0 ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.1)',
                      color: row.kehadiran > 0 ? 'var(--success-color)' : 'var(--text-secondary)',
                      fontWeight: 600, fontSize: '0.85rem',
                    }}>
                      {row.kehadiran > 0 ? '✅' : '—'} {row.kehadiran} hari
                    </span>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                      padding: '0.25rem 0.75rem', borderRadius: '999px',
                      background: row.terlambat > 0 ? 'rgba(245,158,11,0.15)' : 'rgba(255,255,255,0.05)',
                      color: row.terlambat > 0 ? 'var(--warning-color)' : 'var(--text-secondary)',
                      fontWeight: row.terlambat > 0 ? 600 : 400, fontSize: '0.85rem',
                    }}>
                      {row.terlambat > 0 ? '⚠️' : '—'} {row.terlambat} hari
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p style={{
        fontSize: '0.72rem', color: 'var(--text-secondary)',
        marginTop: '1rem', textAlign: 'center',
      }}>
        Rekap otomatis dikirim ke Sheet2 setiap ada absensi baru.
        <br />Aturan: Toleransi masuk 15 menit · Wajib pulang sesuai jadwal (±15 menit)
      </p>
    </div>
  );
};

export default AttendanceRecap;
