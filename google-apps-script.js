// ============================================================
//  Google Apps Script — Sistem Presensi Raga Pool
//  Sheet1 : Data Absensi (Waktu | Nama | Tipe | Lat | Lng | Jarak)
//  Sheet2 : Rekap Absensi (Nama | Kehadiran | Terlambat)
// ============================================================

const SPREADSHEET_ID = '1DIZGvzF529jrUuMGmVQncl6CjvKU8qsi1bwbe5y-cgk';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const ss    = SpreadsheetApp.openById(SPREADSHEET_ID);

    // ── REKAP AGREGAT → Sheet2 ───────────────────────────────
    if (data.action === 'sendRecap') {
      const sheet2 = ss.getSheetByName('Sheet2') || ss.insertSheet('Sheet2');

      // Hapus semua isi (kecuali header) dan tulis ulang
      sheet2.clearContents();

      // Header
      const header = ['Nama', 'Kehadiran (Hari)', 'Terlambat (Hari)'];
      sheet2.getRange(1, 1, 1, header.length).setValues([header]);
      sheet2.getRange(1, 1, 1, header.length)
        .setFontWeight('bold')
        .setBackground('#1e293b')
        .setFontColor('#ffffff');

      if (!data.recap || data.recap.length === 0) {
        return ContentService
          .createTextOutput(JSON.stringify({ status: 'ok', written: 0 }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // Data rows
      const rows = data.recap.map(r => [r.nama, r.kehadiran, r.terlambat]);
      sheet2.getRange(2, 1, rows.length, header.length).setValues(rows);

      // Format warna per baris
      rows.forEach((row, i) => {
        const rowIdx = i + 2;
        const bgColor = i % 2 === 0 ? '#f8fafc' : '#ffffff';
        sheet2.getRange(rowIdx, 1, 1, header.length).setBackground(bgColor);

        // Kehadiran (kolom 2)
        const hadirCell = sheet2.getRange(rowIdx, 2);
        if (row[1] > 0) {
          hadirCell.setBackground('#d1fae5').setFontColor('#065f46').setFontWeight('bold');
        } else {
          hadirCell.setFontColor('#6b7280');
        }

        // Terlambat (kolom 3)
        const lateCell = sheet2.getRange(rowIdx, 3);
        if (row[2] > 0) {
          lateCell.setBackground('#fef3c7').setFontColor('#92400e').setFontWeight('bold');
        } else {
          lateCell.setFontColor('#6b7280');
        }
      });

      // Auto-fit column widths
      sheet2.autoResizeColumns(1, header.length);

      // Timestamp di cell E1
      sheet2.getRange(1, 5).setValue('Diperbarui:');
      sheet2.getRange(1, 6).setValue(new Date().toLocaleString('id-ID'));

      return ContentService
        .createTextOutput(JSON.stringify({ status: 'ok', written: rows.length }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // ── ABSENSI HARIAN → Sheet1 ──────────────────────────────
    const sheet1 = ss.getSheetByName('Sheet1') || ss.insertSheet('Sheet1');

    if (sheet1.getLastRow() === 0) {
      sheet1.appendRow(['Waktu', 'Nama', 'Tipe', 'Latitude', 'Longitude', 'Jarak']);
      sheet1.getRange(1, 1, 1, 6).setFontWeight('bold');
    }

    sheet1.appendRow([
      data.waktu,
      data.nama,
      data.tipe,
      data.latitude,
      data.longitude,
      data.jarak + 'm',
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok' }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  return ContentService
    .createTextOutput('Presensi API is running.')
    .setMimeType(ContentService.MimeType.TEXT);
}
