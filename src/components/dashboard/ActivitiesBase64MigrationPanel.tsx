import React, { useMemo, useState } from 'react';
import {
  ActivityBase64Finding,
  ActivityMigrationSummary,
  exportActivitiesBackupJson,
  runActivitiesBase64Migration,
  scanActivityBase64Items,
} from '../../lib/base64Migration';
import { Activity } from '../../types';
import { formatFileSize } from '../../lib/mediaUpload';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Loader2,
  RotateCcw,
  ScanSearch,
  UploadCloud,
} from 'lucide-react';

interface ActivitiesBase64MigrationPanelProps {
  activities: Activity[];
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  updateActivity: (id: string, patch: Partial<Activity>) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const ActivitiesBase64MigrationPanel: React.FC<ActivitiesBase64MigrationPanelProps> = ({
  activities,
  fetchWithAuth,
  updateActivity,
  showToast,
}) => {
  const [hasScanned, setHasScanned] = useState(false);
  const [findings, setFindings] = useState<ActivityBase64Finding[]>([]);
  const [isMigrating, setIsMigrating] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; path: string } | null>(null);
  const [summary, setSummary] = useState<ActivityMigrationSummary | null>(null);

  const detectedNow = useMemo(() => scanActivityBase64Items(activities), [activities]);
  const totalDetectedBytes = useMemo(
    () => (hasScanned ? findings : detectedNow).reduce((acc, item) => acc + item.approxBytes, 0),
    [detectedNow, findings, hasScanned]
  );

  // Hide automatically when clean and no migration report is active
  if (detectedNow.length === 0 && !summary && !hasScanned) {
    return null;
  }

  const handleScan = () => {
    const items = scanActivityBase64Items(activities);
    setFindings(items);
    setHasScanned(true);
    setSummary(null);
    if (items.length === 0) {
      showToast('Semua data kegiatan sudah bersih dari gambar base64.', 'success');
    } else {
      showToast(`Ditemukan ${items.length} field gambar base64 siap dimigrasi.`, 'info');
    }
  };

  const handleDownloadBackup = () => {
    const name = exportActivitiesBackupJson(activities);
    showToast(`Backup diunduh: ${name}`, 'success');
  };

  const handleMigrate = async () => {
    const itemsToMigrate = scanActivityBase64Items(activities);
    setFindings(itemsToMigrate);
    setHasScanned(true);
    if (itemsToMigrate.length === 0) {
      showToast('Tidak ada field base64 yang perlu dimigrasi.', 'info');
      return;
    }

    setIsMigrating(true);
    setProgress({ current: 0, total: itemsToMigrate.length, path: itemsToMigrate[0].path });

    try {
      const result = await runActivitiesBase64Migration({
        activities,
        findings: itemsToMigrate,
        fetchWithAuth,
        updateActivity,
        onProgress: (current, total, path) => setProgress({ current, total, path }),
      });
      setSummary(result);
      setFindings(scanActivityBase64Items(activities));

      if (result.migratedCount > 0 && result.failedCount === 0) {
        showToast(
          `${result.migratedCount} field berhasil dimigrasi ke URL upload (${formatFileSize(result.savedBytes)} lebih ringan).`,
          'success'
        );
      } else if (result.migratedCount > 0 && result.failedCount > 0) {
        showToast(
          `${result.migratedCount} berhasil, ${result.failedCount} gagal (fallback asli dipertahankan).`,
          'warning'
        );
      } else {
        showToast(
          `Migrasi belum berhasil (${result.failedCount} gagal, ${result.skippedCount} dilewati). Data asli tetap aman.`,
          'error'
        );
      }
    } finally {
      setIsMigrating(false);
      setProgress(null);
    }
  };

  const handleRestoreBackup = () => {
    if (!summary?.backup) return;
    const entries = Object.entries(summary.backup);
    if (entries.length === 0) return;
    entries.forEach(([actId, originalPatch]) => {
      updateActivity(actId, originalPatch);
    });
    showToast(`Backup ${entries.length} kegiatan berhasil dipulihkan.`, 'info');
    setSummary(null);
    setHasScanned(false);
  };

  const handleCopyLog = async () => {
    if (!summary) return;
    const text = [
      `Ringkasan Migrasi Base64 Activities`,
      `Total dipindai: ${summary.totalScanned}`,
      `Berhasil: ${summary.migratedCount} (dipakai ulang: ${summary.reusedCount})`,
      `Gagal: ${summary.failedCount}`,
      `Dilewati: ${summary.skippedCount}`,
      `Penghematan payload: ${formatFileSize(summary.savedBytes)}`,
      '',
      ...summary.logs.map((l) => `[${l.status.toUpperCase()}] ${l.path} (${l.beforeKb} KB) - ${l.message}${l.afterUrl ? ` -> ${l.afterUrl}` : ''}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Log migrasi disalin ke clipboard.', 'success');
    } catch {
      showToast('Gagal menyalin log ke clipboard.', 'error');
    }
  };

  const visibleFindings = hasScanned ? findings : detectedNow;

  return (
    <div className="bg-amber-50/90 border border-amber-300/80 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Alat Super Admin: Migrasi Gambar Base64 ke URL Upload
            </h3>
            <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
              {visibleFindings.length > 0 ? (
                <>
                  Terdeteksi <strong>{visibleFindings.length}</strong> field gambar base64 (
                  <strong>{formatFileSize(totalDetectedBytes)}</strong>) pada data kegiatan. Unggah lewat{' '}
                  <span className="font-mono text-[11px]">/api/media/upload</span> agar payload{' '}
                  <span className="font-mono text-[11px]">/api/state</span> jauh lebih ringan.
                </>
              ) : (
                'Seluruh field gambar kegiatan yang dipindai sudah menggunakan URL atau aset lokal.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isMigrating}
            onClick={handleScan}
            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <ScanSearch className="w-3.5 h-3.5 text-emerald-700" />
            <span>Pindai Base64</span>
          </button>

          <button
            type="button"
            disabled={isMigrating || activities.length === 0}
            onClick={handleDownloadBackup}
            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-slate-700" />
            <span>Backup JSON</span>
          </button>

          <button
            type="button"
            disabled={isMigrating || visibleFindings.length === 0}
            onClick={handleMigrate}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            {isMigrating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UploadCloud className="w-3.5 h-3.5" />
            )}
            <span>{isMigrating ? 'Memigrasikan...' : 'Migrasi ke URL Upload'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      {isMigrating && progress && (
        <div className="bg-white rounded-xl border border-amber-200 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
            <span className="font-mono truncate">{progress.path}</span>
            <span>
              {progress.current}/{progress.total}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-200"
              style={{ width: `${Math.round((progress.current / Math.max(1, progress.total)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Detected Base64 Items List */}
      {visibleFindings.length > 0 && !isMigrating && !summary && (
        <div className="bg-white rounded-xl border border-amber-200/90 max-h-48 overflow-y-auto divide-y divide-slate-100">
          {visibleFindings.map((item) => (
            <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-semibold text-slate-900 truncate">{item.path}</p>
                <p className="text-[11px] text-slate-500 truncate">{item.activityTitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[11px]">
                <span className="text-slate-500">{item.mimeType}</span>
                <span className="font-bold text-amber-800">{item.kb} KB</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Migration Result Summary & Log */}
      {summary && (
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                {summary.migratedCount} Berhasil
                {summary.reusedCount > 0 ? ` (${summary.reusedCount} reuse)` : ''}
              </span>
              {summary.failedCount > 0 && (
                <span className="inline-flex items-center gap-1 text-red-600">
                  <AlertTriangle className="w-4 h-4" />
                  {summary.failedCount} Gagal (fallback aman)
                </span>
              )}
              {summary.skippedCount > 0 && (
                <span className="text-slate-600">{summary.skippedCount} Dilewati</span>
              )}
              <span className="text-slate-700">
                Hemat: <strong>{formatFileSize(summary.savedBytes)}</strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyLog}
                className="px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Salin Log</span>
              </button>
              {Object.keys(summary.backup).length > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreBackup}
                  className="px-2.5 py-1 rounded-lg border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Pulihkan Backup</span>
                </button>
              )}
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100 pt-1">
            {summary.logs.map((entry, idx) => (
              <div key={`${entry.path}-${idx}`} className="py-1.5 text-[11px] space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800 truncate">{entry.path}</span>
                  <span
                    className={
                      entry.status === 'success'
                        ? 'text-emerald-700 font-bold'
                        : entry.status === 'error'
                        ? 'text-red-600 font-bold'
                        : 'text-slate-500 font-bold'
                    }
                  >
                    {entry.status === 'success'
                      ? 'BERHASIL'
                      : entry.status === 'error'
                      ? 'GAGAL'
                      : 'DILEWATI'}
                  </span>
                </div>
                <p className="text-slate-600 break-words">{entry.message}</p>
                {entry.afterUrl && (
                  <p className="font-mono text-[10px] text-emerald-700 truncate">{entry.afterUrl}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
