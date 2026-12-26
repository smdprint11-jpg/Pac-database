/**
 * PELAJAR NU DUKUN - Google Apps Script Web App (`data pac`)
 * Media Upload Proxy (Google Drive) + Mirror Database ke Google Sheets (`DATA BASE PAC 2026`)
 *
 * Cara deploy:
 * 1. Buka https://script.google.com -> Proyek `data pac` -> Tempel seluruh isi file ini ke Code.gs.
 * 2. Buka Project Settings -> Script Properties -> Tambahkan:
 *    - GAS_UPLOAD_SECRET : string rahasia panjang (harus sama dengan secret di Cloudflare Worker / server)
 *    - ROOT_FOLDER_NAME  : (opsional) default "PelajarNU_Media"
 *    - SPREADSHEET_ID    : (opsional) default "1l3XndnRQ7bNfMnedQXao6ZjTB-wbnyKGcFZvW2aNZXE"
 * 3. Deploy -> Manage deployments -> Edit -> New version -> Deploy:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Pastikan URL Web app terpasang di GAS_UPLOAD_URL pada Cloudflare Worker.
 */

var DEFAULT_SPREADSHEET_ID = '1l3XndnRQ7bNfMnedQXao6ZjTB-wbnyKGcFZvW2aNZXE';

var ALLOWED_FOLDERS = {
  avatars: true,
  gallery: true,
  news: true,
  'sp-docs': true,
};

var ALLOWED_MIME = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

var SP_DOCS_HEADERS = [
  'id',
  'unitId',
  'unitName',
  'org',
  'docNumber',
  'periodStart',
  'periodEnd',
  'issuedDate',
  'leaderName',
  'secretaryName',
  'niaRef',
  'status',
  'verificationNote',
  'verifiedBy',
  'verifiedAt',
  'fileId',
  'fileName',
  'mimeType',
  'url',
  'viewUrl',
  'downloadUrl',
  'uploadedAt',
];

var VERIFIKASI_HEADERS = [
  'loggedAt',
  'id',
  'unitId',
  'unitName',
  'org',
  'docNumber',
  'status',
  'verificationNote',
  'verifiedBy',
  'verifiedAt',
  'fileId',
  'viewUrl',
];

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function sanitizeSegment(val, fallback) {
  var cleaned = String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function sanitizeFilename(name, ext) {
  var base = String(name || 'file')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (!base) base = 'media';
  return base + '.' + ext;
}

function getOrCreateFolder(parent, name) {
  var iter = parent.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent.createFolder(name);
}

function timingSafeMatch(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  var len = Math.max(sa.length, sb.length);
  var diff = sa.length ^ sb.length;
  for (var i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function containsDataUrl(record) {
  if (!record || typeof record !== 'object') return false;
  var fields = ['url', 'fileUrl', 'viewUrl', 'downloadUrl', 'fileId', 'fileName'];
  for (var i = 0; i < fields.length; i++) {
    var val = String(record[fields[i]] || '').trim();
    if (/^data:/i.test(val)) return true;
  }
  return false;
}

function sanitizeCellValue(val) {
  var str = String(val === undefined || val === null ? '' : val).trim();
  if (/^data:/i.test(str)) return '';
  // Cegah formula injection di Google Sheets
  if (/^[=+\-@]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function getTargetSpreadsheet(props) {
  var id = String(props.getProperty('SPREADSHEET_ID') || DEFAULT_SPREADSHEET_ID).trim();
  return SpreadsheetApp.openById(id);
}

function getOrCreateSheetWithHeaders(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  var firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var headerEmpty = true;
  for (var i = 0; i < firstRow.length; i++) {
    if (String(firstRow[i] || '').trim() !== '') {
      headerEmpty = false;
      break;
    }
  }
  if (headerEmpty) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function recordToSpRow(rec) {
  return [
    sanitizeCellValue(rec.id),
    sanitizeCellValue(rec.unitId || rec.scopeId || ''),
    sanitizeCellValue(rec.unitName),
    sanitizeCellValue(rec.org),
    sanitizeCellValue(rec.docNumber || rec.spNumber),
    sanitizeCellValue(rec.periodStart),
    sanitizeCellValue(rec.periodEnd),
    sanitizeCellValue(rec.issuedDate),
    sanitizeCellValue(rec.leaderName),
    sanitizeCellValue(rec.secretaryName),
    sanitizeCellValue(rec.niaRef),
    sanitizeCellValue(rec.status || rec.verificationStatus || 'PENDING'),
    sanitizeCellValue(rec.verificationNote || rec.verifierNote || rec.notes),
    sanitizeCellValue(rec.verifiedBy),
    sanitizeCellValue(rec.verifiedAt),
    sanitizeCellValue(rec.fileId || rec.driveFileId),
    sanitizeCellValue(rec.fileName),
    sanitizeCellValue(rec.mimeType),
    sanitizeCellValue(rec.url || rec.fileUrl),
    sanitizeCellValue(rec.viewUrl),
    sanitizeCellValue(rec.downloadUrl),
    sanitizeCellValue(rec.uploadedAt),
  ];
}

function upsertSpDocSheetRow(props, rec) {
  if (!rec || !rec.id) {
    throw new Error('Field id SP wajib diisi untuk sinkronisasi Sheet.');
  }
  if (containsDataUrl(rec)) {
    throw new Error('Data base64 tidak diizinkan dalam sinkronisasi Google Sheets.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getTargetSpreadsheet(props);
    var sheet = getOrCreateSheetWithHeaders(ss, 'SP_DOCS', SP_DOCS_HEADERS);
    var lastRow = sheet.getLastRow();
    var targetId = String(rec.id).trim();
    var rowValues = recordToSpRow(rec);

    var foundRowIndex = -1;
    if (lastRow >= 2) {
      var idValues = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < idValues.length; i++) {
        if (String(idValues[i][0] || '').trim() === targetId) {
          foundRowIndex = i + 2;
          break;
        }
      }
    }

    if (foundRowIndex >= 2) {
      sheet.getRange(foundRowIndex, 1, 1, SP_DOCS_HEADERS.length).setValues([rowValues]);
      return { action: 'updated', row: foundRowIndex, id: targetId };
    } else {
      sheet.appendRow(rowValues);
      return { action: 'inserted', row: sheet.getLastRow(), id: targetId };
    }
  } finally {
    lock.releaseLock();
  }
}

function syncVerificationToSheets(props, payload) {
  var rec = payload.record || {};
  if (!rec || !rec.id) {
    throw new Error('Record verifikasi SP wajib memiliki id.');
  }
  if (containsDataUrl(rec)) {
    throw new Error('Data base64 tidak diizinkan dalam sinkronisasi Google Sheets.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getTargetSpreadsheet(props);
    var spSheet = getOrCreateSheetWithHeaders(ss, 'SP_DOCS', SP_DOCS_HEADERS);
    var verSheet = getOrCreateSheetWithHeaders(ss, 'VERIFIKASI', VERIFIKASI_HEADERS);

    var targetId = String(rec.id).trim();
    var statusVal = sanitizeCellValue(rec.status || payload.status || 'PENDING');
    var noteVal = sanitizeCellValue(payload.note || rec.verificationNote || '');
    var verifiedByVal = sanitizeCellValue(payload.verifiedBy || rec.verifiedBy || '');
    var verifiedAtVal = sanitizeCellValue(payload.verifiedAt || rec.verifiedAt || new Date().toISOString());

    var lastRow = spSheet.getLastRow();
    var foundRowIndex = -1;
    if (lastRow >= 2) {
      var idValues = spSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < idValues.length; i++) {
        if (String(idValues[i][0] || '').trim() === targetId) {
          foundRowIndex = i + 2;
          break;
        }
      }
    }

    if (foundRowIndex >= 2) {
      // Kolom 12..15 = status, verificationNote, verifiedBy, verifiedAt
      spSheet.getRange(foundRowIndex, 12, 1, 4).setValues([[statusVal, noteVal, verifiedByVal, verifiedAtVal]]);
    } else {
      var fullRow = recordToSpRow(rec);
      fullRow[11] = statusVal;
      fullRow[12] = noteVal;
      fullRow[13] = verifiedByVal;
      fullRow[14] = verifiedAtVal;
      spSheet.appendRow(fullRow);
    }

    verSheet.appendRow([
      new Date().toISOString(),
      sanitizeCellValue(rec.id),
      sanitizeCellValue(rec.unitId || rec.scopeId || ''),
      sanitizeCellValue(rec.unitName),
      sanitizeCellValue(rec.org),
      sanitizeCellValue(rec.docNumber || rec.spNumber),
      statusVal,
      noteVal,
      verifiedByVal,
      verifiedAtVal,
      sanitizeCellValue(rec.fileId || rec.driveFileId),
      sanitizeCellValue(rec.viewUrl || rec.url),
    ]);

    return { ok: true, id: targetId, status: statusVal };
  } finally {
    lock.releaseLock();
  }
}

function handleMediaUpload(props, payload) {
  var folder = sanitizeSegment(payload.folder, 'gallery');
  if (!ALLOWED_FOLDERS[folder]) {
    return jsonOut({ ok: false, error: 'Folder media tidak diizinkan.' });
  }

  var mimeType = String(payload.mimeType || '').trim().toLowerCase();
  var ext = ALLOWED_MIME[mimeType];
  if (!ext) {
    return jsonOut({ ok: false, error: 'Tipe file tidak diizinkan.' });
  }
  if (folder !== 'sp-docs' && ext === 'pdf') {
    return jsonOut({ ok: false, error: 'File PDF hanya diizinkan pada folder sp-docs.' });
  }

  var base64 = String(payload.base64 || '');
  if (!base64) {
    return jsonOut({ ok: false, error: 'Data base64 kosong.' });
  }

  var maxBytes = folder === 'sp-docs' ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
  var decoded = Utilities.base64Decode(base64);
  if (decoded.length > maxBytes) {
    return jsonOut({ ok: false, error: 'Ukuran file melebihi batas maksimum.' });
  }

  var scopePart = sanitizeSegment(payload.scopePart, 'shared');
  var rootName = String(props.getProperty('ROOT_FOLDER_NAME') || 'PelajarNU_Media').trim();
  var rootFolder = getOrCreateFolder(DriveApp.getRootFolder(), rootName);
  var categoryFolder = getOrCreateFolder(rootFolder, folder);
  var scopeFolder = getOrCreateFolder(categoryFolder, scopePart);

  var finalName = sanitizeFilename(
    payload.filename || (scopePart + '-' + sanitizeSegment(payload.entityId, 'item') + '-' + Date.now()),
    ext
  );

  var blob = Utilities.newBlob(decoded, mimeType, finalName);
  var file = scopeFolder.createFile(blob);
  var fileId = file.getId();

  if (folder === 'sp-docs') {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } else {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }

  var viewUrl = 'https://drive.google.com/file/d/' + fileId + '/view?usp=sharing';
  var downloadUrl = 'https://drive.google.com/uc?export=download&id=' + fileId;
  var previewUrl =
    folder === 'sp-docs'
      ? viewUrl
      : 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1280';

  return jsonOut({
    ok: true,
    fileId: fileId,
    url: previewUrl,
    viewUrl: viewUrl,
    downloadUrl: downloadUrl,
    name: finalName,
    mimeType: mimeType,
    size: decoded.length,
    folder: folder,
    scopePart: scopePart,
    visibility: folder === 'sp-docs' ? 'private' : 'link_view',
    uploadedAt: new Date().toISOString(),
  });
}

function doGet() {
  return jsonOut({
    ok: true,
    service: 'pelajar-nu-media-and-sheet-proxy',
    spreadsheetId: DEFAULT_SPREADSHEET_ID,
  });
}

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = String(props.getProperty('GAS_UPLOAD_SECRET') || '').trim();
    if (!expectedSecret) {
      return jsonOut({ ok: false, error: 'GAS_UPLOAD_SECRET belum diatur di Script Properties.' });
    }

    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    if (!payload.secret || !timingSafeMatch(payload.secret, expectedSecret)) {
      return jsonOut({ ok: false, error: 'Secret tidak valid (401).' });
    }

    var action = String(payload.action || 'upload_media').trim().toLowerCase();

    if (action === 'sync_sp_doc') {
      var syncRes = upsertSpDocSheetRow(props, payload.record || payload);
      return jsonOut({ ok: true, action: 'sync_sp_doc', result: syncRes });
    }

    if (action === 'sync_verification') {
      var verRes = syncVerificationToSheets(props, payload);
      return jsonOut({ ok: true, action: 'sync_verification', result: verRes });
    }

    return handleMediaUpload(props, payload);
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : 'Gagal memproses permintaan di Apps Script.',
    });
  }
}
