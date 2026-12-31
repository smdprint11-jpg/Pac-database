import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  Download,
  FileText,
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { Modal } from './Modal';
import { SpDocument, SpStatus } from '../../types';
import {
  extractDriveFileId,
  getSafeDriveImageUrl,
  getSafeDriveViewUrl,
  isSafeMediaUrl,
} from '../../lib/mediaUpload';

interface DocumentPreviewModalProps {
  doc: SpDocument | null;
  isOpen: boolean;
  onClose: () => void;
  canVerify?: boolean;
  onVerify?: (
    id: string,
    status: SpStatus,
    notes: string
  ) => Promise<{ ok: boolean; error?: string } | void> | void;
}

function isImageMimeOrName(mime?: string, fileName?: string, url?: string): boolean {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/')) return true;
  const target = `${fileName || ''} ${url || ''}`.toLowerCase();
  return /\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(target);
}

function isSafePdfOrImageDataUrl(rawUrl: string): boolean {
  const s = rawUrl.trim();
  return /^data:(application\/pdf|image\/(png|jpeg|jpg|webp));base64,/i.test(s);
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  doc,
  isOpen,
  onClose,
  canVerify = false,
  onVerify,
}) => {
  const [iframeLoading, setIframeLoading] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<SpStatus>('AKTIF');
  const [verifyNote, setVerifyNote] = useState('');
  const [isSavingVerify, setIsSavingVerify] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (doc) {
      setIframeLoading(true);
      setImgFailed(false);
      setVerifyError(null);
      setIsSavingVerify(false);
      setVerifyStatus(
        doc.status === 'DITOLAK'
          ? 'DITOLAK'
          : doc.status === 'MENUNGGU_VERIFIKASI'
          ? 'AKTIF'
          : doc.status === 'AKTIF'
          ? 'AKTIF'
          : 'AKTIF'
      );
      setVerifyNote(doc.verificationNotes || doc.verificationNote || '');
    }
  }, [doc]);

  if (!doc) return null;

  const rawDocUrl = String(
    doc.viewUrl || doc.url || doc.fileUrl || doc.downloadUrl || ''
  ).trim();
  const rawFileId = String(doc.fileId || doc.driveFileId || '').trim();
  const detectedDriveId =
    (/^[a-zA-Z0-9_-]{10,}$/.test(rawFileId) ? rawFileId : null) ||
    extractDriveFileId(rawDocUrl) ||
    extractDriveFileId(doc.downloadUrl);

  const isSafeHttpOrLocal = isSafeMediaUrl(rawDocUrl);
  const isSafeData = isSafePdfOrImageDataUrl(rawDocUrl);
  const hasAnyAttachment = Boolean(detectedDriveId || isSafeHttpOrLocal || isSafeData);

  const isImage = isImageMimeOrName(doc.mimeType, doc.fileName, rawDocUrl);
  const safeExternalViewUrl =
    getSafeDriveViewUrl(rawDocUrl, detectedDriveId) ||
    (isSafeHttpOrLocal ? rawDocUrl : null);
  const safeDownloadUrl =
    doc.downloadUrl && isSafeMediaUrl(doc.downloadUrl)
      ? doc.downloadUrl
      : detectedDriveId
      ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(detectedDriveId)}`
      : isSafeHttpOrLocal || isSafeData
      ? rawDocUrl
      : null;

  const drivePreviewEmbedUrl = detectedDriveId
    ? `https://drive.google.com/file/d/${encodeURIComponent(detectedDriveId)}/preview`
    : null;
  const imagePreviewUrl =
    isImage && !imgFailed
      ? detectedDriveId
        ? getSafeDriveImageUrl(rawDocUrl || `https://drive.google.com/file/d/${detectedDriveId}/view`, '', 1280)
        : isSafeHttpOrLocal || isSafeData
        ? rawDocUrl
        : null
      : null;
  const directEmbedUrl =
    !drivePreviewEmbedUrl && !imagePreviewUrl && (isSafeHttpOrLocal || isSafeData)
      ? rawDocUrl
      : null;

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onVerify || isSavingVerify) return;
    setVerifyError(null);
    setIsSavingVerify(true);
    try {
      const result = await onVerify(doc.id, verifyStatus, verifyNote.trim());
      if (result && result.ok === false) {
        setVerifyError(result.error || 'Gagal menyimpan verifikasi SP.');
        return;
      }
      onClose();
    } catch (err: any) {
      setVerifyError(err?.message || 'Terjadi kesalahan saat menyimpan verifikasi SP.');
    } finally {
      setIsSavingVerify(false);
    }
  };

  const statusBadgeClass =
    doc.status === 'AKTIF'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : doc.status === 'MENUNGGU_VERIFIKASI'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : 'bg-red-100 text-red-800 border-red-200';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Tinjau Berkas SP — ${doc.unitName}`}
      subtitle={`${doc.organization} · Nomor: ${doc.spNumber}`}
      maxWidth="4xl"
    >
      <div className="space-y-4">
        {/* Compact Metadata Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Status
            </span>
            <span
              className={`inline-block mt-0.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${statusBadgeClass}`}
            >
              {doc.status === 'AKTIF'
                ? 'Sah & Aktif'
                : doc.status === 'MENUNGGU_VERIFIKASI'
                ? 'Menunggu Verifikasi'
                : doc.status === 'DITOLAK'
                ? 'Ditolak'
                : doc.status}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Ketua Terpilih
            </span>
            <strong className="text-slate-800 truncate block mt-0.5">
              {doc.leaderName || '-'}
            </strong>
          </div>
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Masa Berlaku
            </span>
            <span className="font-mono text-slate-800 block mt-0.5">
              {doc.validFrom || doc.legalizationDate || '-'} s/d {doc.validUntil || '-'}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
              Lampiran
            </span>
            <span className="text-slate-700 truncate block mt-0.5" title={doc.fileName || ''}>
              {doc.fileName || 'Berkas SP'} ({doc.fileSize || '-'})
            </span>
          </div>
        </div>

        {/* Inline Preview Stage (No Download Required) */}
        <div className="relative w-full h-[52vh] min-h-[340px] max-h-[560px] rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
          {!hasAnyAttachment ? (
            <div className="text-center p-6 space-y-2 max-w-sm">
              <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800">
                Berkas lampiran belum diunggah
              </p>
              <p className="text-xs text-slate-500">
                Minta admin ranting/PK untuk mengunggah ulang scan PDF atau gambar Surat Pengesahan.
              </p>
            </div>
          ) : imagePreviewUrl ? (
            <img
              src={imagePreviewUrl}
              alt={doc.fileName || `Pratinjau ${doc.spNumber}`}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-contain bg-slate-900/5"
            />
          ) : drivePreviewEmbedUrl || directEmbedUrl ? (
            <>
              {iframeLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-100 text-slate-600 z-10 pointer-events-none">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                  <span className="text-xs font-medium">Memuat pratinjau berkas...</span>
                </div>
              )}
              <iframe
                key={drivePreviewEmbedUrl || directEmbedUrl || doc.id}
                src={drivePreviewEmbedUrl || directEmbedUrl || ''}
                title={`Pratinjau ${doc.fileName || doc.spNumber}`}
                onLoad={() => setIframeLoading(false)}
                className="w-full h-full border-0 bg-white"
                allow="autoplay"
              />
            </>
          ) : (
            <div className="text-center p-6 space-y-2">
              <FileText className="w-10 h-10 text-emerald-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-700">
                Pratinjau langsung tidak tersedia untuk format tautan ini.
              </p>
            </div>
          )}
        </div>

        {/* Helpful tip + Secondary Open/Download Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            Pratinjau ditampilkan langsung tanpa mengunduh berkas.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {safeExternalViewUrl && (
              <a
                href={safeExternalViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka di Tab Baru</span>
              </a>
            )}
            {safeDownloadUrl && (
              <a
                href={safeDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh (Opsional)</span>
              </a>
            )}
          </div>
        </div>

        {/* Optional Inline Verification Controls (Admin Only) */}
        {canVerify && onVerify ? (
          <form
            onSubmit={handleVerifySubmit}
            className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span>Keputusan Verifikasi Langsung</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={verifyStatus}
                onChange={(e) => setVerifyStatus(e.target.value as SpStatus)}
                className="px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-slate-800 focus:ring-2 focus:ring-emerald-500"
              >
                <option value="AKTIF">Setujui &amp; Tetapkan AKTIF</option>
                <option value="MENUNGGU_VERIFIKASI">Tetap Menunggu Verifikasi</option>
                <option value="DITOLAK">Tolak / Perlu Revisi Berkas</option>
              </select>
              <input
                type="text"
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="Catatan verifikasi / alasan penolakan (opsional)..."
                className="sm:col-span-2 px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {verifyError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span className="break-words">{verifyError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isSavingVerify}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={isSavingVerify}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingVerify ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>{isSavingVerify ? 'Menyimpan...' : 'Simpan Verifikasi'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
