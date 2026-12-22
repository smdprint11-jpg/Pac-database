import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { getUserRoleLabel } from '../../utils/rbac';
import {
  KeyRound,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Save,
} from 'lucide-react';

interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { currentUser, updateOwnAccount } = useApp();

  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen && currentUser) {
      setNewFullName(currentUser.fullName || '');
      setNewUsername(currentUser.username || '');
      setNewEmail(currentUser.email || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setErrorMsg('');
    }
  }, [isOpen, currentUser]);

  if (!currentUser) return null;

  const handleClose = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setErrorMsg('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanUsername = newUsername.trim().toLowerCase();
    const cleanFullName = newFullName.trim();
    const cleanEmail = newEmail.trim().toLowerCase();

    if (!currentPassword) {
      setErrorMsg('Masukkan kata sandi saat ini untuk memverifikasi perubahan.');
      return;
    }
    if (cleanFullName.length < 2) {
      setErrorMsg('Nama lengkap minimal 2 karakter.');
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
      setErrorMsg(
        'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
      );
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Format alamat email tidak valid.');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setErrorMsg('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    const hasProfileChange =
      cleanUsername !== (currentUser.username || '').toLowerCase() ||
      cleanFullName !== (currentUser.fullName || '').trim() ||
      cleanEmail !== (currentUser.email || '').toLowerCase();

    if (!hasProfileChange && !newPassword) {
      setErrorMsg('Ubah minimal satu data atau masukkan kata sandi baru.');
      return;
    }

    setIsSaving(true);
    try {
      const result = await updateOwnAccount({
        currentPassword,
        newUsername: cleanUsername,
        newFullName: cleanFullName,
        newEmail: cleanEmail,
        newPassword: newPassword || undefined,
      });

      if (result.ok) {
        handleClose();
      } else {
        setErrorMsg(result.error || 'Gagal memperbarui pengaturan akun.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Pengaturan Akun"
      subtitle="Perbarui username, profil, dan kata sandi akun Anda secara aman di server"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-2xl glass-tint flex items-center gap-3">
          <div className="glass-icon-emerald w-10 h-10 rounded-xl shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#12211A] truncate">
              {currentUser.fullName}
            </div>
            <div className="text-[11px] text-[#0F6B43] font-semibold">
              Peran: {getUserRoleLabel(currentUser.role)} · @{currentUser.username}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50/90 border border-red-200 text-red-700 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#12211A] mb-1">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder="Nama pengurus"
              className="w-full px-3 py-2 rounded-xl glass-input text-xs text-[#12211A]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#12211A] mb-1">
              Username Login *
            </label>
            <div className="relative">
              <User className="w-3.5 h-3.5 text-[#465950] absolute left-3 top-2.5" />
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                placeholder="admin"
                className="w-full pl-8 pr-3 py-2 rounded-xl glass-input text-xs text-[#12211A] font-mono"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#12211A] mb-1">
            Email Akun
          </label>
          <div className="relative">
            <Mail className="w-3.5 h-3.5 text-[#465950] absolute left-3 top-2.5" />
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="admin@pelajarnu.id"
              className="w-full pl-8 pr-3 py-2 rounded-xl glass-input text-xs text-[#12211A]"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-white/60 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#12211A] mb-1">
              Kata Sandi Saat Ini (Wajib untuk konfirmasi) *
            </label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-[#465950] absolute left-3 top-2.5" />
              <input
                type={showCurrentPw ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Masukkan kata sandi aktif..."
                className="w-full pl-8 pr-9 py-2 rounded-xl glass-input text-xs text-[#12211A]"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((p) => !p)}
                className="absolute right-2.5 top-2 text-[#465950] hover:text-[#12211A] cursor-pointer"
                aria-label="Tampilkan atau sembunyikan kata sandi saat ini"
              >
                {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#12211A] mb-1">
                Kata Sandi Baru (Opsional)
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-[#465950] absolute left-3 top-2.5" />
                <input
                  type={showNewPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 6 karakter"
                  className="w-full pl-8 pr-9 py-2 rounded-xl glass-input text-xs text-[#12211A]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((p) => !p)}
                  className="absolute right-2.5 top-2 text-[#465950] hover:text-[#12211A] cursor-pointer"
                  aria-label="Tampilkan atau sembunyikan kata sandi baru"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#12211A] mb-1">
                Ulangi Kata Sandi Baru
              </label>
              <input
                type={showNewPw ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={!newPassword}
                placeholder="Konfirmasi kata sandi"
                className="w-full px-3 py-2 rounded-xl glass-input text-xs text-[#12211A] disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="px-4 py-2 rounded-xl glass-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Menyimpan...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Perubahan</span>
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};
