/**
 * PELAJAR NU DUKUN - Google Apps Script Web App (Media Upload Proxy)
 *
 * Cara deploy:
 * 1. Buka https://script.google.com -> Proyek Baru -> Tempel script ini ke Code.gs.
 * 2. Buka Project Settings -> Script Properties -> Tambahkan:
 *    - GAS_UPLOAD_SECRET : string rahasia panjang (harus sama dengan secret di Cloudflare Worker / server)
 *    - ROOT_FOLDER_NAME  : (opsional) default "PelajarNU_Media"
 * 3. Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin URL Web app ke GAS_UPLOAD_URL di Cloudflare Worker secret (`wrangler secret put GAS_UPLOAD_URL`).
 */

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

function doGet() {
  return jsonOut({ ok: true, service: 'pelajar-nu-media-proxy' });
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

    // Keamanan berbagi berkas:
    // - avatars / gallery / news: bisa dilihat siapa saja yang memiliki tautan (read-only)
    // - sp-docs (SK/SP/KTP/berkas kader): tetap PRIVATE/terbatas (hanya akun berwenang di Drive)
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
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : 'Gagal memproses upload di Apps Script.',
    });
  }
}
