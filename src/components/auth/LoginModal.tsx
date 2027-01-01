import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  ShieldCheck,
  Building2,
  Lock,
  ArrowRight,
  User,
  Eye,
  EyeOff,
  Loader2,
  X,
} from 'lucide-react';
import { appendVersionQuery, resolveBrandingLogo } from '../../lib/syncClient';
import {
  LOCAL_FALLBACK_IMAGES,
  normalizeUnitType,
  resolveImageUrl,
  sortByDisplayOrder,
} from '../../utils/rbac';
import { UnitOrganization } from '../../types';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { login, users, units, settings, stateVersion } = useApp();
  const [loginType, setLoginType] = useState<'PAC' | 'BRANCH'>('PAC');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [unitUsernameHints, setUnitUsernameHints] = useState<Record<string, string>>({});
  const [livePublicUnits, setLivePublicUnits] = useState<UnitOrganization[] | null>(null);

  const appLogo = resolveBrandingLogo(settings);

  const handleClose = React.useCallback(() => {
    setErrorMsg('');
    setPassword('');
    setIsSubmitting(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, handleClose]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/unit-usernames', {
          cache: 'no-store',
          credentials: 'omit',
        });
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => null);
        if (!data?.ok || !Array.isArray(data.hints) || cancelled) return;
        const map: Record<string, string> = {};
        for (const h of data.hints) {
          const uid = String(h?.unitId || '').trim();
          const uname = String(h?.username || '').trim();
          if (uid && uname) map[uid] = uname;
        }
        setUnitUsernameHints(map);
        if (selectedUnitId && map[selectedUnitId] && loginType === 'BRANCH') {
          setUsername(map[selectedUnitId]);
        }
      } catch {
        // Fallback to local match if endpoint unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, loginType]);

  // Sinkronkan daftar Pangkalan Ranting/PK terbaru dari server saat modal login dibuka
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/state', {
          cache: 'no-store',
          credentials: 'omit',
        });
        if (!res.ok || cancelled) return;
        const payload = await res.json().catch(() => null);
        const cols = payload?.collections || payload?.state || {};
        if (!Array.isArray(cols.units) || cancelled) return;
        const normalized: UnitOrganization[] = sortByDisplayOrder(
          (cols.units as UnitOrganization[]).map((u) => ({
            ...u,
            type: normalizeUnitType(u),
          }))
        );
        setLivePublicUnits(normalized);
      } catch {
        // Fallback ke daftar units dari context
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, loginType]);

  if (!isOpen) return null;

  const handleSelectUnit = (unitId: string) => {
    setSelectedUnitId(unitId);
    setErrorMsg('');
    if (!unitId) {
      setUsername('');
      return;
    }
    const hintUsername = unitUsernameHints[unitId];
    if (hintUsername) {
      setUsername(hintUsername);
      return;
    }
    const matchedUser = users.find(
      (u) => (u.targetUnitId === unitId || u.scopeId === unitId) && u.isActive !== false
    );
    if (matchedUser) {
      setUsername(matchedUser.username);
      return;
    }
    const activeUnitsPool =
      livePublicUnits && livePublicUnits.length > 0 ? livePublicUnits : units;
    const unit = activeUnitsPool.find((u) => u.id === unitId);
    if (unit?.loginUsername) {
      setUsername(unit.loginUsername);
      return;
    }
    if (unit) {
      const fallbackName = unit.name.toLowerCase().replace(/[^a-z0-9]/g, '_');
      setUsername(fallbackName);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!username.trim()) {
      setErrorMsg(
        loginType === 'PAC'
          ? 'Masukkan username Admin PAC'
          : 'Pilih pangkalan atau masukkan username Ranting/PK'
      );
      return;
    }
    if (!password) {
      setErrorMsg('Masukkan kata sandi (password)');
      return;
    }

    setIsSubmitting(true);
    try {
      let detailedError = '';
      const ok = await login(username.trim(), password, (msg) => {
        detailedError = msg;
      });
      if (ok) {
        setUsername('');
        setPassword('');
        setSelectedUnitId('');
        onClose();
        onSuccess();
      } else {
        setErrorMsg(
          detailedError || 'Kredensial tidak valid. Periksa kembali username dan kata sandi Anda.'
        );
      }
    } catch {
      setErrorMsg('Gagal menghubungi server autentikasi. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const dropdownUnits = sortByDisplayOrder(
    (livePublicUnits && livePublicUnits.length > 0 ? livePublicUnits : units).map((u) => ({
      ...u,
      type: normalizeUnitType(u),
    }))
  );
  const rantingUnits = dropdownUnits.filter((u) => normalizeUnitType(u) === 'RANTING');
  const pkUnits = dropdownUnits.filter((u) => normalizeUnitType(u) === 'KOMISARIAT');

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-[#0B2318]/45 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div className="fixed inset-0" onClick={handleClose} aria-hidden="true" />

      <div className="relative w-full max-w-[335px] sm:max-w-sm glass-surface-strong rounded-2xl sm:rounded-3xl overflow-hidden z-10 p-4 sm:p-6 transition-all duration-300">
        {/* Decorative subtle glass glow */}
        <div className="pointer-events-none absolute -top-20 -right-20 w-44 h-44 rounded-full bg-emerald-400/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 w-44 h-44 rounded-full bg-teal-400/20 blur-2xl" />

        {/* Close Button (anchored in dedicated absolute wrapper so symmetry is guaranteed) */}
        <div className="absolute top-3 right-3 sm:top-4 sm:right-4 z-30">
          <button
            type="button"
            onClick={handleClose}
            className="glass-icon w-8 h-8 sm:w-9 sm:h-9 rounded-full sm:rounded-xl text-[#12211A] hover:scale-105 cursor-pointer"
            aria-label="Tutup jendela login"
          >
            <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>

        <div className="relative z-10 space-y-3 sm:space-y-4">
          {/* Compact Brand & Title */}
          <div className="flex flex-col items-center text-center space-y-1.5 sm:space-y-2 pt-0.5 sm:pt-1">
            {appLogo ? (
              <img
                key={`${appLogo}-${stateVersion}`}
                data-brand-logo="true"
                src={appendVersionQuery(
                  resolveImageUrl(appLogo, LOCAL_FALLBACK_IMAGES.logo),
                  stateVersion
                )}
                alt="Logo Organisasi"
                className="w-10 h-10 sm:w-12 sm:h-12 object-contain rounded-xl sm:rounded-2xl bg-white/80 p-1 sm:p-1.5 shadow-sm border border-white/80"
              />
            ) : (
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br from-emerald-600 to-green-800 flex items-center justify-center text-white font-bold text-sm sm:text-base shadow-sm font-serif">
                NU
              </div>
            )}
            <div>
              <h3 id="login-modal-title" className="font-extrabold text-slate-900 text-sm sm:text-base tracking-tight">
                {settings.siteTitle || 'PELAJAR NU DUKUN'}
              </h3>
              <p className="text-[9.5px] sm:text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                {settings.organization || 'PAC IPNU IPPNU DUKUN'}
              </p>
            </div>
          </div>

          {/* Glass Tab Selector: PAC vs Ranting/PK */}
          <div className="grid grid-cols-2 gap-1 p-0.5 sm:p-1 bg-slate-900/5 backdrop-blur-md rounded-full sm:rounded-2xl border border-white/60">
            <button
              type="button"
              onClick={() => {
                setLoginType('PAC');
                setErrorMsg('');
                setUsername('');
                setPassword('');
              }}
              className={`py-1.5 sm:py-2 px-2.5 sm:px-3 rounded-full sm:rounded-xl text-[11px] sm:text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
                loginType === 'PAC'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Admin PAC</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginType('BRANCH');
                setErrorMsg('');
                setUsername('');
                setPassword('');
              }}
              className={`py-1.5 sm:py-2 px-2.5 sm:px-3 rounded-full sm:rounded-xl text-[11px] sm:text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer ${
                loginType === 'BRANCH'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Ranting / PK</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-2 sm:p-2.5 bg-red-500/10 backdrop-blur-md border border-red-400/40 rounded-xl text-red-700 text-[11px] sm:text-xs font-medium text-center animate-in fade-in duration-150">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-2.5 sm:space-y-3">
            {/* Unit selector for Ranting / PK */}
            {loginType === 'BRANCH' && (
              <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                <label className="block text-[10.5px] sm:text-[11px] font-semibold text-slate-700 mb-0.5 sm:mb-1">
                  Pilih Pangkalan Ranting / PK *
                </label>
                <select
                  value={selectedUnitId}
                  onChange={(e) => handleSelectUnit(e.target.value)}
                  className="w-full px-3 py-1.5 sm:py-2 rounded-xl border border-white/80 bg-white/70 hover:bg-white/90 focus:bg-white backdrop-blur-md text-[11.5px] sm:text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden font-medium text-slate-800 shadow-2xs transition"
                >
                  <option value="">-- Pilih Pangkalan Anda --</option>
                  <optgroup label="Pimpinan Ranting (Desa)">
                    {rantingUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.villageOrSchool})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Pimpinan Komisariat (Sekolah / Madrasah)">
                    {pkUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.villageOrSchool})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10.5px] sm:text-[11px] font-semibold text-slate-700 mb-0.5 sm:mb-1">
                {loginType === 'PAC' ? 'Username / Email Admin PAC *' : 'Username Akun Ranting / PK *'}
              </label>
              <div className="relative">
                <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-3 top-2 sm:top-2.5" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder={
                    loginType === 'PAC' ? 'Contoh: admin' : 'Contoh: pr_dukun atau pk_maarif'
                  }
                  className="w-full pl-8 sm:pl-9 pr-3 py-1.5 sm:py-2 rounded-xl glass-input text-[11.5px] sm:text-xs text-[#12211A] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] sm:text-[11px] font-semibold text-slate-700 mb-0.5 sm:mb-1">
                Kata Sandi (Password) *
              </label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-3 top-2 sm:top-2.5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="Masukkan kata sandi..."
                  className="w-full pl-8 sm:pl-9 pr-9 sm:pr-10 py-1.5 sm:py-2 rounded-xl glass-input text-[11.5px] sm:text-xs text-[#12211A] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title={showPassword ? 'Sembunyikan Kata Sandi' : 'Tampilkan Kata Sandi'}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2 sm:py-2.5 px-4 bg-emerald-600/95 hover:bg-emerald-600 disabled:bg-emerald-500 text-white font-bold rounded-full sm:rounded-xl text-[11.5px] sm:text-xs shadow-md shadow-emerald-600/20 transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer mt-1.5 sm:mt-2 active:scale-[0.99]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
                  <span>Memverifikasi Akses...</span>
                </>
              ) : (
                <>
                  <span>Masuk Dashboard {loginType === 'PAC' ? 'Admin PAC' : 'Ranting / PK'}</span>
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
