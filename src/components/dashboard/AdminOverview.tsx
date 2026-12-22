import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Building2,
  Users,
  FileText,
  AlertTriangle,
  ArrowRight,
  School,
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
import {
  getOfficerFallbackAvatar,
  handleImageError,
  resolveImageUrl,
} from '../../utils/rbac';

interface AdminOverviewProps {
  onNavigateTab: (tab: string) => void;
}

export const AdminOverview: React.FC<AdminOverviewProps> = ({ onNavigateTab }) => {
  const { units, members, officers, spDocuments, activities, logs } = useApp();
  const [feedTab, setFeedTab] = useState<'logs' | 'officers'>('logs');

  const rantingList = units.filter((u) => u.type === 'RANTING');
  const pkList = units.filter((u) => u.type === 'KOMISARIAT');
  const activeRanting = rantingList.filter((u) => u.activeStatus === 'AKTIF');
  const pendingSps = spDocuments.filter((s) => s.status === 'MENUNGGU_VERIFIKASI');
  const totalUnitMembers = useMemo(() => {
    const sum = units.reduce((acc, u) => acc + (Number(u.membersCount) || 0), 0);
    return Math.max(sum, members.length);
  }, [units, members.length]);

  // Top 3 units for clean progress cards (Reference 2 style)
  const topProgressUnits = useMemo(
    () =>
      [...units]
        .sort((a, b) => b.completenessScore - a.completenessScore)
        .slice(0, 3),
    [units]
  );

  // Chart 1: Members & Officers per unit
  const memberData = [...units]
    .sort((a, b) => b.membersCount - a.membersCount)
    .slice(0, 7)
    .map((u) => ({
      name: u.name
        .replace(/^PR IPNU IPPNU\s+/i, '')
        .replace(/^PK IPNU IPPNU\s+/i, 'PK ')
        .slice(0, 12),
      anggota: u.membersCount,
      pengurus: u.officersCount,
    }));

  // Chart 2: Completeness ranking
  const completenessData = [...units]
    .sort((a, b) => b.completenessScore - a.completenessScore)
    .slice(0, 6)
    .map((u) => ({
      name: u.name
        .replace(/^PR IPNU IPPNU\s+/i, '')
        .replace(/^PK IPNU IPPNU\s+/i, 'PK ')
        .slice(0, 12),
      skor: u.completenessScore,
    }));

  // Chart 3: Donut Active Status (Reference 1 style)
  const statusPieData = [
    { name: 'Aktif', value: units.filter((u) => u.activeStatus === 'AKTIF').length, color: '#0F6B43' },
    { name: 'Perhatian', value: units.filter((u) => u.activeStatus === 'PERLU_PERHATIAN').length, color: '#C99A2E' },
    { name: 'Nonaktif', value: units.filter((u) => u.activeStatus === 'TIDAK_AKTIF').length, color: '#B44B4B' },
  ].filter((d) => d.value > 0);

  const pacOfficersPreview = useMemo(
    () => officers.filter((o) => !o.unitId).slice(0, 5),
    [officers]
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Compact Pending SP Alert */}
      {pendingSps.length > 0 && (
        <div className="p-3.5 sm:p-4 bg-amber-50/75 backdrop-blur-xl border border-amber-200/80 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/90 text-white flex items-center justify-center shrink-0 shadow-sm">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#12211A] truncate">
                {pendingSps.length} Dokumen SP Menunggu Verifikasi
              </p>
              <p className="text-[11px] text-[#465950] hidden sm:block">
                Periksa berkas pengesahan yang dikirim ranting atau komisariat.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('sp')}
            className="px-3.5 py-2 glass-btn-primary rounded-xl text-xs font-semibold cursor-pointer shrink-0"
          >
            Verifikasi
          </button>
        </div>
      )}

      {/* Row 1: 3 Smoked Emerald Glass KPI Tiles with liquid-glass icons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('branches')}
          className="text-left p-5 rounded-3xl glass-dark hover:-translate-y-0.5 text-white transition-all cursor-pointer flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-emerald-100/85 font-medium">Ranting &amp; PK</p>
            <div className="text-3xl font-bold tracking-tight tabular-nums mt-1">
              {units.length}
            </div>
            <p className="text-[11px] text-emerald-200/80 mt-1">
              {activeRanting.length} aktif · {pkList.length} PK
            </p>
          </div>
          <div className="glass-icon-dark w-12 h-12 rounded-2xl shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('members')}
          className="text-left p-5 rounded-3xl glass-dark hover:-translate-y-0.5 text-white transition-all cursor-pointer flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-emerald-100/85 font-medium">Anggota Terdata</p>
            <div className="text-3xl font-bold tracking-tight tabular-nums mt-1">
              {totalUnitMembers.toLocaleString('id-ID')}
            </div>
            <p className="text-[11px] text-emerald-200/80 mt-1">
              {officers.length} pengurus terdaftar
            </p>
          </div>
          <div className="glass-icon-dark w-12 h-12 rounded-2xl shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('sp')}
          className="text-left p-5 rounded-3xl glass-dark hover:-translate-y-0.5 text-white transition-all cursor-pointer flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-xs text-emerald-100/85 font-medium">Arsip SP &amp; Kegiatan</p>
            <div className="text-3xl font-bold tracking-tight tabular-nums mt-1">
              {spDocuments.length}
            </div>
            <p className="text-[11px] text-emerald-200/80 mt-1">
              {activities.length} laporan kegiatan
            </p>
          </div>
          <div className="glass-icon-dark w-12 h-12 rounded-2xl shrink-0">
            <FileText className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Row 2: Main Chart + Right Rail Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        <div className="lg:col-span-8 flex flex-col gap-4 sm:gap-5">
          {/* Bar Chart Card */}
          <div className="glass-surface p-4 sm:p-5 rounded-3xl">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#12211A]">
                  Statistik Anggota &amp; Pengurus
                </h3>
                <p className="text-[11px] text-[#465950]">Basis terbesar se-Kecamatan Dukun</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('members')}
                className="text-xs font-semibold text-[#0F6B43] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>Detail</span>
                <span className="glass-icon w-6 h-6 rounded-lg">
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            </div>

            <div className="h-56 sm:h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={memberData} margin={{ top: 8, right: 6, left: -24, bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,107,67,0.12)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#465950' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#465950' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(13, 52, 35, 0.92)',
                      borderRadius: '12px',
                      color: '#fff',
                      border: '1px solid rgba(255,255,255,0.2)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="anggota" name="Anggota" fill="#0F6B43" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="pengurus" name="Pengurus" fill="#6BB392" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 3 Compact Unit Progress Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            {topProgressUnits.map((unit) => (
              <button
                key={unit.id}
                type="button"
                onClick={() => onNavigateTab('branches')}
                className="text-left glass-card p-4 rounded-2xl hover:-translate-y-0.5 cursor-pointer space-y-3"
              >
                <div className="flex items-center gap-2.5">
                  <div className="glass-icon w-10 h-10 rounded-xl shrink-0">
                    {unit.type === 'RANTING' ? (
                      <Building2 className="w-4 h-4" />
                    ) : (
                      <School className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-[#12211A] truncate">{unit.name}</h4>
                    <p className="text-[11px] text-[#465950] tabular-nums">
                      {unit.membersCount} anggota
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#465950]">Kelengkapan</span>
                    <span className="font-bold text-[#0F6B43] tabular-nums">
                      {unit.completenessScore}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/60 border border-white/80 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F6B43]"
                      style={{ width: `${unit.completenessScore}%` }}
                    />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Feed Rail */}
        <div className="lg:col-span-4 glass-surface p-4 sm:p-5 rounded-3xl flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm sm:text-base font-bold text-[#12211A]">
              {feedTab === 'logs' ? 'Aktivitas Terkini' : 'Pengurus PAC'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab(feedTab === 'logs' ? 'logs' : 'pac-officers')}
              className="text-xs font-semibold text-[#0F6B43] hover:underline cursor-pointer"
            >
              Semua
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl glass-tint mb-4">
            <button
              type="button"
              onClick={() => setFeedTab('logs')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                feedTab === 'logs'
                  ? 'glass-btn-primary'
                  : 'text-[#465950] hover:text-[#12211A]'
              }`}
            >
              Aktivitas
            </button>
            <button
              type="button"
              onClick={() => setFeedTab('officers')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                feedTab === 'officers'
                  ? 'glass-btn-primary'
                  : 'text-[#465950] hover:text-[#12211A]'
              }`}
            >
              Pengurus
            </button>
          </div>

          <div className="space-y-3 flex-1">
            {feedTab === 'logs' ? (
              logs.slice(0, 5).map((log) => (
                <div key={log.id} className="flex items-start gap-3">
                  <div className="glass-icon w-8 h-8 rounded-xl text-xs font-bold shrink-0">
                    <span>{(log.userName || 'A').charAt(0).toUpperCase()}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#12211A] truncate">
                        {log.userName}
                      </span>
                      <span className="text-[10px] text-[#465950] font-mono shrink-0">
                        {(log.timestamp || '').slice(11, 16) || 'Baru'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#465950] truncate">
                      {log.action} · {log.target}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              pacOfficersPreview.map((off) => (
                <div key={off.id} className="flex items-center gap-3">
                  <img
                    src={resolveImageUrl(
                      off.photoUrl || off.avatar,
                      getOfficerFallbackAvatar(off.organization)
                    )}
                    alt={off.fullName}
                    onError={(e) =>
                      handleImageError(e, getOfficerFallbackAvatar(off.organization))
                    }
                    className="w-8 h-8 rounded-xl object-cover border border-white/80 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#12211A] truncate">{off.fullName}</p>
                    <p className="text-[11px] text-[#465950] truncate">
                      {off.position} · {off.organization}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Row 3: Donut Share & Completeness Ranking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-5 glass-surface p-4 sm:p-5 rounded-3xl flex flex-col justify-between">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#12211A]">Status Keaktifan</h3>
            <p className="text-[11px] text-[#465950]">Proporsi ranting dan komisariat</p>
          </div>

          <div className="h-48 w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {statusPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(13, 52, 35, 0.92)',
                    borderRadius: '12px',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2 border-t border-white/60 text-xs">
            {statusPieData.map((d, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                <span className="text-[#465950]">{d.name}</span>
                <span className="font-bold text-[#12211A] tabular-nums">{d.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 glass-surface p-4 sm:p-5 rounded-3xl">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#12211A]">
                Peringkat Kelengkapan Database
              </h3>
              <p className="text-[11px] text-[#465950]">6 indikator standar PAC</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('scoring-config')}
              className="text-xs font-semibold text-[#0F6B43] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>Atur Bobot</span>
              <span className="glass-icon w-6 h-6 rounded-lg">
                <ArrowRight className="w-3 h-3" />
              </span>
            </button>
          </div>

          <div className="h-52 sm:h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={completenessData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(15,107,67,0.12)" />
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: '#465950' }} unit="%" axisLine={false} tickLine={false} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 10, fill: '#12211A' }} width={76} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val: unknown) => [`${val}%`, 'Kelengkapan']}
                  contentStyle={{
                    backgroundColor: 'rgba(13, 52, 35, 0.92)',
                    borderRadius: '12px',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="skor" name="Kelengkapan" fill="#0F6B43" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
