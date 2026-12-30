import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getActiveStatusBadge } from '../../utils/scoring';
import { FadeUp, useGsapStaggerFadeUp } from '../common/MotionPrimitives';
import { DocumentPreviewModal } from '../common/DocumentPreviewModal';
import { SpDocument } from '../../types';
import { isAdminRole } from '../../utils/rbac';
import {
  Building2,
  Users,
  FileText,
  Calendar,
  AlertTriangle,
  ArrowRight,
  School,
  Eye,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

interface AdminOverviewProps {
  onNavigateTab: (tab: string) => void;
}

export const AdminOverview: React.FC<AdminOverviewProps> = ({ onNavigateTab }) => {
  const {
    units,
    members,
    officers,
    spDocuments,
    activities,
    currentUser,
    verifySpDocument,
  } = useApp();
  const [previewSp, setPreviewSp] = useState<SpDocument | null>(null);
  const isAdmin = isAdminRole(currentUser);
  const kpiGridRef = useRef<HTMLDivElement | null>(null);
  useGsapStaggerFadeUp(kpiGridRef, '[data-gsap-card]', []);

  const pkList = units.filter((u) => u.type === 'KOMISARIAT');
  const activeUnits = units.filter((u) => u.activeStatus === 'AKTIF');
  const attentionUnits = units.filter((u) => u.activeStatus === 'PERLU_PERHATIAN');
  const inactiveUnits = units.filter((u) => u.activeStatus === 'TIDAK_AKTIF');
  const pendingSps = spDocuments.filter((s) => s.status === 'MENUNGGU_VERIFIKASI');
  const activeSps = spDocuments.filter((s) => s.status === 'AKTIF');

  const totalUnitMembers = useMemo(() => {
    const sum = units.reduce((acc, u) => acc + (Number(u.membersCount) || 0), 0);
    return Math.max(sum, members.length);
  }, [units, members.length]);

  const avgCompleteness = useMemo(() => {
    if (units.length === 0) return 0;
    const sum = units.reduce((acc, u) => acc + (Number(u.completenessScore) || 0), 0);
    return Math.round(sum / units.length);
  }, [units]);

  // Stacked Bar Chart Data: Anggota + Pengurus per unit
  const stackedData = useMemo(
    () =>
      [...units]
        .sort((a, b) => b.membersCount + b.officersCount - (a.membersCount + a.officersCount))
        .slice(0, 7)
        .map((u) => ({
          name: u.name
            .replace(/^PR IPNU IPPNU\s+/i, '')
            .replace(/^PK IPNU IPPNU\s+/i, 'PK ')
            .slice(0, 10),
          anggota: u.membersCount,
          pengurus: u.officersCount,
        })),
    [units]
  );

  // Donut Chart Data with calm NU-emerald palette
  const statusPieData = useMemo(() => {
    const raw = [
      { name: 'Aktif', value: activeUnits.length, color: '#0F6B43' },
      { name: 'Perhatian', value: attentionUnits.length, color: '#D4A137' },
      { name: 'Nonaktif', value: inactiveUnits.length, color: '#64A38A' },
    ];
    return raw.filter((d) => d.value > 0);
  }, [activeUnits.length, attentionUnits.length, inactiveUnits.length]);

  const totalUnitsSafe = Math.max(1, units.length);
  const sortedUnitsTable = useMemo(
    () => [...units].sort((a, b) => b.completenessScore - a.completenessScore),
    [units]
  );

  return (
    <div className="space-y-2.5 sm:space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-xl font-bold text-[#12211A] tracking-tight">
            Ringkasan Data Organisasi
          </h2>
          <p className="text-[11px] sm:text-xs text-[#465950] mt-0.5 line-clamp-1 sm:line-clamp-none">
            Pantau keaktifan ranting, komisariat, anggota, dan legalitas SP secara menyeluruh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('scoring-config')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full sm:rounded-xl glass-btn-secondary glass-hover-emerald text-[11px] sm:text-xs font-semibold cursor-pointer shrink-0"
        >
          <span>Bobot Penilaian</span>
          <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#0F6B43]" />
        </button>
      </div>

      {/* Pending SP Verification Banner with Inline File Review */}
      {pendingSps.length > 0 && (
        <div className="p-3 sm:p-4 bg-amber-50/80 backdrop-blur-xl border border-amber-200/80 rounded-2xl space-y-2.5 sm:space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#12211A] truncate">
                  {pendingSps.length} Dokumen SP Menunggu Verifikasi
                </p>
                <p className="text-[11px] text-[#465950] hidden sm:block">
                  Tinjau berkas langsung tanpa perlu mengunduh, lalu verifikasi dari halaman ini.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('sp')}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 glass-btn-primary rounded-full sm:rounded-xl text-[11px] sm:text-xs font-semibold cursor-pointer shrink-0"
            >
              Semua SP
            </button>
          </div>

          <div className="divide-y divide-amber-200/60 bg-white/75 rounded-xl border border-amber-200/70 overflow-hidden">
            {pendingSps.slice(0, 5).map((sp) => (
              <div
                key={sp.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-2.5 py-2 sm:px-3 sm:py-2.5 hover:bg-amber-50/60 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-emerald-100/90 text-[#0F6B43] text-[10px] font-bold">
                      {sp.organization}
                    </span>
                    <span className="text-xs font-bold text-[#12211A] truncate">
                      {sp.unitName}
                    </span>
                  </div>
                  <p className="text-[10.5px] sm:text-[11px] text-[#465950] truncate mt-0.5 font-mono">
                    {sp.spNumber}
                    {sp.fileName ? ` · ${sp.fileName}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewSp(sp)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/70 text-[#12211A] text-[11px] sm:text-xs font-semibold transition cursor-pointer shrink-0"
                >
                  <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-700" />
                  <span>Tinjau</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Row 1: 4 Soft-Colored KPI Tiles (1 single compact row on mobile, 4-col on xl) */}
      <div
        ref={kpiGridRef}
        className="grid grid-cols-4 gap-1.5 sm:gap-4"
      >
        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('branches')}
          className="text-center sm:text-left px-1.5 py-2 sm:p-5 rounded-xl sm:rounded-2xl kpi-emerald text-white flex flex-col sm:flex-row items-center sm:justify-between gap-0.5 sm:gap-3 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer min-w-0"
        >
          <div className="min-w-0 w-full">
            <p className="text-[8.5px] sm:text-[11px] font-medium text-emerald-50/95 truncate leading-tight">Ranting &amp; PK</p>
            <div className="text-base sm:text-3xl font-extrabold sm:font-bold tracking-tight tabular-nums mt-0.5 leading-none sm:leading-tight">
              {units.length}
            </div>
            <p className="hidden sm:block text-[11px] text-emerald-50/85 mt-1 truncate">
              {activeUnits.length} aktif · {pkList.length} PK
            </p>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-full bg-white/25 backdrop-blur-md border border-white/40 items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-white" />
          </div>
        </button>

        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('members')}
          className="text-center sm:text-left px-1.5 py-2 sm:p-5 rounded-xl sm:rounded-2xl kpi-teal text-white flex flex-col sm:flex-row items-center sm:justify-between gap-0.5 sm:gap-3 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer min-w-0"
        >
          <div className="min-w-0 w-full">
            <p className="text-[8.5px] sm:text-[11px] font-medium text-teal-50/95 truncate leading-tight">Anggota</p>
            <div className="text-base sm:text-3xl font-extrabold sm:font-bold tracking-tight tabular-nums mt-0.5 leading-none sm:leading-tight">
              {totalUnitMembers.toLocaleString('id-ID')}
            </div>
            <p className="hidden sm:block text-[11px] text-teal-50/85 mt-1 truncate">
              {officers.length} pengurus
            </p>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-full bg-white/25 backdrop-blur-md border border-white/40 items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-white" />
          </div>
        </button>

        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('sp')}
          className="text-center sm:text-left px-1.5 py-2 sm:p-5 rounded-xl sm:rounded-2xl kpi-sage text-white flex flex-col sm:flex-row items-center sm:justify-between gap-0.5 sm:gap-3 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer min-w-0"
        >
          <div className="min-w-0 w-full">
            <p className="text-[8.5px] sm:text-[11px] font-medium text-emerald-50/95 truncate leading-tight">SP Aktif</p>
            <div className="text-base sm:text-3xl font-extrabold sm:font-bold tracking-tight tabular-nums mt-0.5 leading-none sm:leading-tight">
              {activeSps.length}
            </div>
            <p className="hidden sm:block text-[11px] text-emerald-50/85 mt-1 truncate">
              {spDocuments.length} total SP
            </p>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-full bg-white/25 backdrop-blur-md border border-white/40 items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-white" />
          </div>
        </button>

        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('activities')}
          className="text-center sm:text-left px-1.5 py-2 sm:p-5 rounded-xl sm:rounded-2xl kpi-amber text-white flex flex-col sm:flex-row items-center sm:justify-between gap-0.5 sm:gap-3 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer min-w-0"
        >
          <div className="min-w-0 w-full">
            <p className="text-[8.5px] sm:text-[11px] font-medium text-amber-50/95 truncate leading-tight">Berita</p>
            <div className="text-base sm:text-3xl font-extrabold sm:font-bold tracking-tight tabular-nums mt-0.5 leading-none sm:leading-tight">
              {activities.length}
            </div>
            <p className="hidden sm:block text-[11px] text-amber-50/90 mt-1 truncate">
              Skor rata-rata {avgCompleteness}%
            </p>
          </div>
          <div className="hidden sm:flex w-11 h-11 rounded-full bg-white/25 backdrop-blur-md border border-white/40 items-center justify-center shrink-0">
            <Calendar className="w-5 h-5 text-white" />
          </div>
        </button>
      </div>

      {/* Row 2: Stacked BarChart (Left) + Elevated Donut Chart Card with Centered Metric (Right) */}
      <FadeUp delay={0.05} distance={18}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-5 items-stretch">
        {/* Left Stacked Bar Chart */}
        <div className="lg:col-span-7 glass-surface rounded-2xl sm:rounded-3xl p-3 sm:p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 mb-2 sm:mb-4">
            <div>
              <h3 className="text-xs sm:text-base font-bold text-[#12211A]">
                Pertumbuhan Kader per Unit
              </h3>
              <p className="text-[10px] sm:text-[11px] text-[#465950] hidden sm:block">
                Gabungan anggota &amp; pengurus pada pangkalan teratas
              </p>
            </div>
            <div className="flex items-center gap-2.5 sm:gap-3 text-[10px] sm:text-[11px] text-[#465950]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#0F6B43]" />
                Anggota
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#69BE96]" />
                Pengurus
              </span>
            </div>
          </div>

          <div className="h-32 sm:h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stackedData} margin={{ top: 6, right: 6, left: -26, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,107,67,0.12)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#465950' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#465950' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(13, 52, 35, 0.94)',
                    borderRadius: '12px',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="anggota"
                  name="Anggota"
                  stackId="a"
                  fill="#0F6B43"
                  barSize={18}
                  radius={[0, 0, 6, 6]}
                />
                <Bar
                  dataKey="pengurus"
                  name="Pengurus"
                  stackId="a"
                  fill="#69BE96"
                  barSize={18}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right Elevated Donut Card with Centered Primary Metric & 3-Column Legend */}
        <div className="lg:col-span-5 glass-surface-strong rounded-2xl sm:rounded-3xl p-3 sm:p-6 flex flex-col justify-between shadow-[0_18px_38px_-20px_rgba(12,72,44,0.28)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-base font-bold text-[#12211A]">
                Kelengkapan Rata-Rata
              </h3>
              <p className="text-[10px] sm:text-[11px] text-[#465950] hidden sm:block">Distribusi status {units.length} pangkalan</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('branches')}
              className="text-[11px] sm:text-xs font-semibold text-[#0F6B43] hover:underline cursor-pointer"
            >
              Semua
            </button>
          </div>

          <div className="relative h-28 sm:h-52 w-full my-0.5 sm:my-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={
                    statusPieData.length > 0
                      ? statusPieData
                      : [{ name: 'Aktif', value: 1, color: '#0F6B43' }]
                  }
                  cx="50%"
                  cy="50%"
                  innerRadius="62%"
                  outerRadius="88%"
                  paddingAngle={4}
                  dataKey="value"
                  stroke="none"
                >
                  {(statusPieData.length > 0
                    ? statusPieData
                    : [{ name: 'Aktif', value: 1, color: '#0F6B43' }]
                  ).map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(13, 52, 35, 0.94)',
                    borderRadius: '12px',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-base sm:text-3xl font-extrabold text-[#12211A] tabular-nums leading-none">
                {avgCompleteness}%
              </span>
              <span className="text-[9px] sm:text-[11px] text-[#465950] mt-0.5 sm:mt-1 font-medium">Rata-Rata</span>
            </div>
          </div>

          {/* 3-Column Percentage Legend */}
          <div className="grid grid-cols-3 gap-2 pt-2 sm:pt-3 border-t border-white/70">
            {[
              { label: 'Aktif', count: activeUnits.length, color: '#0F6B43' },
              { label: 'Perhatian', count: attentionUnits.length, color: '#D4A137' },
              { label: 'Nonaktif', count: inactiveUnits.length, color: '#64A38A' },
            ].map((item) => (
              <div key={item.label} className="text-left min-w-0">
                <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-[#465950] truncate">
                  <span
                    className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#12211A] tabular-nums">
                  {Math.round((item.count / totalUnitsSafe) * 100)}%
                  <span className="text-[9.5px] sm:hidden font-normal text-[#465950] ml-1">({item.count})</span>
                </div>
                <div className="hidden sm:block text-[10px] text-[#465950] tabular-nums">{item.count} unit</div>
              </div>
            ))}
          </div>
        </div>
        </div>
      </FadeUp>

      {/* Row 3: Clean Summary Overview Table (Responsive Horizontal Scroll) */}
      <FadeUp delay={0.08} distance={18}>
        <div className="glass-surface rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-base font-bold text-[#12211A]">
              Ringkasan Ranting &amp; Komisariat
            </h3>
            <p className="text-[11px] text-[#465950]">
              Urutan berdasarkan skor kelengkapan administrasi proporsional terbaru
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('branches')}
            className="text-xs font-semibold text-[#0F6B43] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>Kelola</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[620px]">
            <thead>
              <tr className="border-b border-white/75 text-[11px] font-semibold text-[#465950] uppercase tracking-wider">
                <th className="py-2.5 pr-4">Nama Unit</th>
                <th className="py-2.5 px-3">Tipe</th>
                <th className="py-2.5 px-3 text-right">Anggota</th>
                <th className="py-2.5 px-3">SP</th>
                <th className="py-2.5 px-3 w-40">Kelengkapan</th>
                <th className="py-2.5 pl-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/60 text-xs">
              {sortedUnitsTable.map((unit) => {
                const statusBadge = getActiveStatusBadge(unit.activeStatus);
                return (
                  <tr
                    key={unit.id}
                    onClick={() => onNavigateTab('branches')}
                    className="hover:bg-emerald-50/45 transition-colors cursor-pointer"
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                          {unit.type === 'RANTING' ? (
                            <Building2 className="w-3.5 h-3.5" />
                          ) : (
                            <School className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-[#12211A] truncate max-w-[200px]">
                            {unit.name}
                          </div>
                          <div className="text-[10px] text-[#465950] truncate">
                            {unit.villageOrSchool}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[#465950] font-medium">
                      {unit.type === 'RANTING' ? 'Ranting' : 'Komisariat'}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[#12211A] tabular-nums">
                      {unit.membersCount}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                          unit.spIpnuStatus === 'AKTIF' && unit.spIppnuStatus === 'AKTIF'
                            ? 'bg-emerald-100/90 text-[#0F6B43]'
                            : unit.spIpnuStatus === 'AKTIF' || unit.spIppnuStatus === 'AKTIF'
                            ? 'bg-teal-100/90 text-teal-800'
                            : 'bg-amber-100/90 text-amber-800'
                        }`}
                      >
                        {unit.spIpnuStatus === 'AKTIF' && unit.spIppnuStatus === 'AKTIF'
                          ? 'Sah Lengkap'
                          : unit.spIpnuStatus === 'AKTIF' || unit.spIppnuStatus === 'AKTIF'
                          ? 'Sebagian Sah'
                          : 'Proses'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-white/70 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#0F6B43] to-[#209E68]"
                            style={{ width: `${unit.completenessScore}%` }}
                          />
                        </div>
                        <span className="font-bold text-[#12211A] tabular-nums w-8 text-right">
                          {unit.completenessScore}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <span className="text-[11px] font-semibold text-[#0F6B43]">
                        {statusBadge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      </FadeUp>

      <DocumentPreviewModal
        doc={previewSp}
        isOpen={!!previewSp}
        onClose={() => setPreviewSp(null)}
        canVerify={isAdmin}
        onVerify={(id, status, notes) => verifySpDocument(id, status, notes)}
      />
    </div>
  );
};
