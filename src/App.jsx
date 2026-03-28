import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import AttendanceCard from './components/AttendanceCard';
import Admin from './pages/Admin';
import './index.css';

const Navigation = () => {
  const location = useLocation();
  
  return (
    <nav className="nav-bar">
      <Link to="/" className={location.pathname === '/' ? 'active' : ''}>
        Presensi
      </Link>
      <Link to="/admin" className={location.pathname === '/admin' ? 'active' : ''}>
        Admin Karyawan
      </Link>
    </nav>
  );
};

function App() {
  return (
    <Router>
      <div className="app-container">
        <header className="header">
          <h1>Sistem Presensi Karyawan</h1>
          <p>Raga Pool — Swimming Pool Contractor</p>
        </header>

        <Navigation />
        
        <main>
          <Routes>
            <Route path="/" element={<AttendanceCard />} />
            <Route path="/admin" element={<Admin />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
