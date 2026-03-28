import React, { useState } from 'react';

const ADMIN_PASSWORD_KEY = 'admin_password';
const DEFAULT_PASSWORD = 'admin123';

const AdminLogin = ({ onSuccess }) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  const handleLogin = (e) => {
    e.preventDefault();
    const storedPassword = localStorage.getItem(ADMIN_PASSWORD_KEY) || DEFAULT_PASSWORD;
    if (input === storedPassword) {
      onSuccess();
    } else {
      setError('Password salah! Silakan coba lagi.');
      setInput('');
    }
  };

  return (
    <div className="card" style={{ textAlign: 'center' }}>
      <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🔐</div>
      <h2 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>Akses Admin</h2>
      <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '2rem' }}>
        Halaman ini hanya untuk Admin. Masukkan password untuk melanjutkan.
      </p>
      <form onSubmit={handleLogin}>
        <div className="form-group">
          <label className="form-label">Password Admin</label>
          <input
            type="password"
            className="form-input"
            placeholder="Masukkan password..."
            value={input}
            onChange={(e) => { setInput(e.target.value); setError(''); }}
            autoFocus
          />
        </div>
        {error && (
          <div className="alert-banner error" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}
        <button type="submit" className="btn-primary">
          Masuk
        </button>
      </form>
    </div>
  );
};

export default AdminLogin;
