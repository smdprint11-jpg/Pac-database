import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { UserAccount, UserRole } from '../../types';
import {
  DASHBOARD_TABS,
  getDefaultTabsForUser,
  hasCustomAccessRestrictions,
  isBranchRole,
  isSuperAdmin,
} from '../../utils/rbac';
import {
  UserPlus,
  ShieldCheck,
  ShieldAlert,
  SlidersHorizontal,
  Lock,
  Edit,
  Trash2,
  Search,
  CheckCircle2,
  XCircle,
  Key,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';

export const UserManagementView: React.FC = () => {
  const {
    currentUser,
    users,
    units,
    addUser,
    updateUser,
    updateUserAccess,
    deleteUser,
    changeUserPassword,
    showToast,
  } = useApp();

  const callerIsSuperAdmin = isSuperAdmin(currentUser);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserAccount | null>(null);
  const [deleteUserId, setDeleteUserId] = useState<string | null>(null);

  // Change Password Modal
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [passwordTargetUser, setPasswordTargetUser] = useState<UserAccount | null>(null);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Per-account Access Control Modal
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [accessTargetUser, setAccessTargetUser] = useState<UserAccount | null>(null);
  const [accessRestrictedTabs, setAccessRestrictedTabs] = useState<string[]>([]);
  const [accessPermissions, setAccessPermissions] = useState({
    readOnly: false,
    canCreate: true,
    canEdit: true,
    canDelete: true,
  });
  const [accessScopeUnitId, setAccessScopeUnitId] = useState('');
  const [accessNotes, setAccessNotes] = useState('');

  // Feedback & saving state inside Add/Edit modal
  const [modalFeedback, setModalFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSavingUser, setIsSavingUser] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    username: '',
    fullName: '',
    role: 'user_ranting' as UserRole,
    targetUnitId: units[0]?.id || '',
    email: '',
    phone: '',
    password: '',
    isActive: true,
  });

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.targetUnitName && u.targetUnitName.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const handleOpenAdd = () => {
    setSelectedUser(null);
    setModalFeedback(null);
    setIsSavingUser(false);
    setFormData({
      username: '',
      fullName: '',
      role: 'user_ranting',
      targetUnitId: units[0]?.id || '',
      email: '',
      phone: '',
      password: 'pelajar' + Math.floor(100 + Math.random() * 900),
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (user: UserAccount) => {
    if (user.role === 'super_admin' && !callerIsSuperAdmin) {
      showToast('Hanya Super Admin yang dapat mengubah akun Super Admin.', 'error');
      return;
    }
    setSelectedUser(user);
    setModalFeedback(null);
    setIsSavingUser(false);
    const isGlobal = user.role === 'super_admin' || user.role === 'admin_pac';
    setFormData({
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      targetUnitId: user.scopeId || user.targetUnitId || (isGlobal ? '' : units[0]?.id || ''),
      email: user.email || '',
      phone: user.phone || '',
      password: '',
      isActive: user.isActive,
    });
    setIsModalOpen(true);
  };

  const handleOpenPasswordModal = (user: UserAccount) => {
    if (user.role === 'super_admin' && !callerIsSuperAdmin) {
      showToast('Hanya Super Admin yang dapat mengganti sandi akun Super Admin.', 'error');
      return;
    }
    setPasswordTargetUser(user);
    setNewPasswordValue('');
    setShowPassword(false);
    setIsPasswordModalOpen(true);
  };

  const handleOpenAccessModal = (user: UserAccount) => {
    if (!callerIsSuperAdmin) {
      showToast('Pembatasan akses per akun hanya dapat diatur oleh Super Admin.', 'error');
      return;
    }
    if (user.role === 'super_admin') {
      showToast('Akun Super Admin memiliki akses penuh sistem.', 'info');
      return;
    }
    const defaultTabs = getDefaultTabsForUser(user);
    const existingRestricted = Array.isArray(user.restrictedTabs)
      ? user.restrictedTabs.map((t) => String(t).trim()).filter(Boolean)
      : [];
    const existingAllowed = Array.isArray(user.allowedTabs)
      ? user.allowedTabs.map((t) => String(t).trim()).filter(Boolean)
      : [];

    // Convert either legacy allowedTabs or restrictedTabs into unchecked tabs list
    let initialRestricted = [...existingRestricted];
    if (existingAllowed.length > 0) {
      const fromAllowed = defaultTabs.filter(
        (tabId) => tabId !== 'dashboard' && !existingAllowed.includes(tabId)
      );
      initialRestricted = Array.from(new Set([...initialRestricted, ...fromAllowed]));
    }

    const perms = user.permissions || {};
    const readOnly = !!perms.readOnly;
    setAccessTargetUser(user);
    setAccessRestrictedTabs(initialRestricted.filter((t) => t !== 'dashboard'));
    setAccessPermissions({
      readOnly,
      canCreate: readOnly ? false : perms.canCreate !== false,
      canEdit: readOnly ? false : perms.canEdit !== false,
      canDelete: readOnly ? false : perms.canDelete !== false,
    });
    setAccessScopeUnitId(user.scopeId || user.targetUnitId || units[0]?.id || '');
    setAccessNotes(user.accessNotes || '');
    setIsAccessModalOpen(true);
  };

  const applyAccessPreset = (preset: 'reset' | 'readonly' | 'sp_members' | 'admin_ops') => {
    if (!accessTargetUser) return;
    const eligibleTabs = getDefaultTabsForUser(accessTargetUser);

    if (preset === 'reset') {
      setAccessRestrictedTabs([]);
      setAccessPermissions({
        readOnly: false,
        canCreate: true,
        canEdit: true,
        canDelete: true,
      });
      setAccessNotes('');
      return;
    }

    if (preset === 'readonly') {
      setAccessPermissions({
        readOnly: true,
        canCreate: false,
        canEdit: false,
        canDelete: false,
      });
      setAccessNotes('Mode Baca Saja (hanya lihat & pantau data tanpa ubah/hapus)');
      return;
    }

    if (preset === 'sp_members') {
      const keep = new Set(['dashboard', 'sp', 'members', 'branches']);
      setAccessRestrictedTabs(eligibleTabs.filter((id) => !keep.has(id)));
      setAccessPermissions({
        readOnly: false,
        canCreate: true,
        canEdit: true,
        canDelete: false,
      });
      setAccessNotes('Fokus pengajuan SP, database anggota, dan profil ranting');
      return;
    }

    if (preset === 'admin_ops') {
      const hideAdminSys = new Set(['settings', 'display-order', 'user-management', 'logs']);
      setAccessRestrictedTabs(eligibleTabs.filter((id) => hideAdminSys.has(id)));
      setAccessPermissions({
        readOnly: false,
        canCreate: true,
        canEdit: true,
        canDelete: true,
      });
      setAccessNotes('Admin operasional harian tanpa pengaturan web & manajemen user');
    }
  };

  const handleToggleAccessTab = (tabId: string) => {
    if (tabId === 'dashboard') return;
    setAccessRestrictedTabs((prev) =>
      prev.includes(tabId) ? prev.filter((id) => id !== tabId) : [...prev, tabId]
    );
  };

  const handleSaveAccess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessTargetUser) return;

    const assignedUnit = units.find((u) => u.id === accessScopeUnitId);
    const branchScoped = isBranchRole(accessTargetUser);

    const ok = updateUserAccess(accessTargetUser.id, {
      allowedTabs: [],
      restrictedTabs: accessRestrictedTabs.filter((id) => id !== 'dashboard'),
      permissions: {
        readOnly: accessPermissions.readOnly,
        canCreate: accessPermissions.readOnly ? false : accessPermissions.canCreate,
        canEdit: accessPermissions.readOnly ? false : accessPermissions.canEdit,
        canDelete: accessPermissions.readOnly ? false : accessPermissions.canDelete,
      },
      accessNotes: accessNotes.trim(),
      ...(branchScoped && assignedUnit
        ? {
            scopeId: assignedUnit.id,
            targetUnitId: assignedUnit.id,
            targetUnitName: assignedUnit.name,
            targetUnitType: assignedUnit.type,
          }
        : {}),
    });

    if (ok) {
      setIsAccessModalOpen(false);
      setAccessTargetUser(null);
    }
  };

  const handleSavePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordTargetUser) return;
    if (!newPasswordValue.trim() || newPasswordValue.length < 4) {
      showToast('Kata sandi minimal 4 karakter', 'warning');
      return;
    }
    changeUserPassword(passwordTargetUser.id, newPasswordValue.trim());
    setIsPasswordModalOpen(false);
  };

  const generateRandomPassword = () => {
    const prefixes = ['pac', 'ranting', 'santri', 'nu', 'pelajar'];
    const randPrefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const randNum = Math.floor(1000 + Math.random() * 9000);
    setNewPasswordValue(`${randPrefix}${randNum}`);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalFeedback(null);

    const cleanUsername = formData.username.trim().replace(/^@+/, '').toLowerCase();
    if (!cleanUsername) {
      setModalFeedback({ type: 'error', message: 'Username tidak boleh kosong.' });
      return;
    }

    const isBranch =
      formData.role === 'operator_ranting' ||
      formData.role === 'user_ranting' ||
      formData.role === 'user_pk';
    const assignedUnit = units.find((u) => u.id === formData.targetUnitId);
    if (isBranch && !assignedUnit) {
      setModalFeedback({
        type: 'error',
        message: 'Unit Penugasan / Ranting wajib dipilih untuk role Ranting atau PK.',
      });
      return;
    }

    const payload: Partial<UserAccount> = {
      username: cleanUsername,
      fullName: formData.fullName.trim(),
      role: formData.role,
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      isActive: formData.isActive,
      scopeId: isBranch ? assignedUnit?.id || formData.targetUnitId : undefined,
      targetUnitId: assignedUnit?.id || (formData.targetUnitId ? formData.targetUnitId : ''),
      targetUnitName: assignedUnit?.name || '',
      targetUnitType: assignedUnit?.type,
      unitPenugasan: assignedUnit?.name || '',
    };
    if (formData.password.trim()) {
      payload.password = formData.password.trim();
    }

    if (selectedUser) {
      setIsSavingUser(true);
      try {
        const res = await updateUser(selectedUser.id, payload);
        if (!res.ok) {
          setModalFeedback({
            type: 'error',
            message: res.error || 'Gagal memperbarui akun pengguna.',
          });
          return;
        }
        setModalFeedback({
          type: 'success',
          message: res.message || `Akun "${cleanUsername}" berhasil diperbarui.`,
        });
        setTimeout(() => {
          setIsModalOpen(false);
          setModalFeedback(null);
        }, 850);
      } finally {
        setIsSavingUser(false);
      }
    } else {
      const cleanPw = formData.password.trim();
      if (cleanPw.length < 4) {
        setModalFeedback({
          type: 'error',
          message: 'Kata sandi minimal 4 karakter.',
        });
        return;
      }
      const dup = users.some(
        (u) => u.username.trim().replace(/^@+/, '').toLowerCase() === cleanUsername
      );
      if (dup) {
        setModalFeedback({
          type: 'error',
          message: `Username "${cleanUsername}" sudah digunakan oleh akun lain.`,
        });
        return;
      }
      addUser({
        ...formData,
        username: cleanUsername,
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        password: cleanPw,
        scopeId: isBranch ? assignedUnit?.id || formData.targetUnitId : undefined,
        targetUnitId: assignedUnit?.id || undefined,
        targetUnitName: assignedUnit?.name,
        targetUnitType: assignedUnit?.type,
        unitPenugasan: assignedUnit?.name,
      });
      setModalFeedback({
        type: 'success',
        message: `Akun "${cleanUsername}" berhasil dibuat.`,
      });
      setTimeout(() => {
        setIsModalOpen(false);
        setModalFeedback(null);
      }, 650);
    }
  };

  const handleToggleStatus = async (user: UserAccount) => {
    if (user.role === 'super_admin' && !callerIsSuperAdmin) {
      showToast('Hanya Super Admin yang dapat mengubah status akun Super Admin.', 'error');
      return;
    }
    await updateUser(user.id, { isActive: !user.isActive });
  };

  const renderAccessSummary = (user: UserAccount) => {
    if (user.role === 'super_admin') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <ShieldCheck className="w-3 h-3" /> Kebal Pembatasan
        </span>
      );
    }

    const restrictedCount = Array.isArray(user.restrictedTabs) ? user.restrictedTabs.length : 0;
    const allowedCount = Array.isArray(user.allowedTabs) ? user.allowedTabs.length : 0;
    const perms = user.permissions;
    const hasCustom = hasCustomAccessRestrictions(user);

    if (!hasCustom) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
          Akses Standar Role
        </span>
      );
    }

    return (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap gap-1">
          {perms?.readOnly && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
              Baca Saja
            </span>
          )}
          {restrictedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
              {restrictedCount} Menu Dibatasi
            </span>
          )}
          {restrictedCount === 0 && allowedCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
              {allowedCount} Menu Diizinkan
            </span>
          )}
          {!perms?.readOnly &&
            (perms?.canCreate === false || perms?.canEdit === false || perms?.canDelete === false) && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-50 text-orange-800 border border-orange-200">
                {[
                  perms?.canCreate === false ? 'Tanpa Tambah' : '',
                  perms?.canEdit === false ? 'Tanpa Edit' : '',
                  perms?.canDelete === false ? 'Tanpa Hapus' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
        </div>
        {user.accessNotes && (
          <p className="text-[10px] text-slate-500 line-clamp-1" title={user.accessNotes}>
            {user.accessNotes}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Manajemen Pengguna &amp; Hak Akses (RBAC)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Buat akun login, atur peran, serta batasi menu dan aksi edit/hapus per Admin atau Ranting/PK
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition self-start sm:self-auto cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Buat Akun Pengguna</span>
        </button>
      </div>

      {/* Super Admin Info Banner */}
      {callerIsSuperAdmin && (
        <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Kontrol Super Admin Aktif:</strong> Klik tombol <strong>Batasi Akses</strong> pada
            baris Admin PAC maupun Operator Ranting/PK untuk menutup menu tertentu, mengunci unit, atau
            mengaktifkan Mode Baca Saja secara per-akun (divalidasi di sisi server &amp; antarmuka).
          </p>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari username atau nama lengkap..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-700 focus:outline-hidden"
          >
            <option value="ALL">Semua Hak Akses (Role)</option>
            <option value="super_admin">Super Admin</option>
            <option value="admin_pac">Admin PAC</option>
            <option value="operator_ranting">Operator Ranting</option>
            <option value="user_ranting">User Ranting</option>
            <option value="user_pk">User PK (Komisariat)</option>
          </select>

          <span className="text-xs font-semibold text-slate-500 ml-auto">
            Total: <strong>{filteredUsers.length}</strong> Akun
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 w-12 text-center">No</th>
                <th className="py-3 px-4">Nama Akun &amp; Username</th>
                <th className="py-3 px-4">Hak Akses (Role)</th>
                <th className="py-3 px-4">Unit Penugasan</th>
                <th className="py-3 px-4">Akses &amp; Pembatasan</th>
                <th className="py-3 px-4">Status Akun</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((user, idx) => {
                let roleColor = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                if (user.role === 'super_admin') {
                  roleColor = 'bg-slate-900 text-white border-slate-900';
                } else if (user.role === 'user_ranting' || user.role === 'operator_ranting') {
                  roleColor = 'bg-teal-100 text-teal-800 border-teal-200';
                } else if (user.role === 'user_pk') {
                  roleColor = 'bg-blue-100 text-blue-800 border-blue-200';
                }

                const protectedSuperAdmin = user.role === 'super_admin' && !callerIsSuperAdmin;

                return (
                  <tr key={user.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{user.fullName}</div>
                      <div className="text-[11px] font-mono text-slate-500">@{user.username}</div>
                      {user.lastLogin && (
                        <div className="text-[10px] text-slate-400 mt-0.5">Login: {user.lastLogin}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${roleColor}`}>
                        {user.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {user.targetUnitName || user.unitPenugasan || <span className="text-slate-400 italic">Akses Global PAC</span>}
                    </td>
                    <td className="py-3 px-4">{renderAccessSummary(user)}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(user)}
                        disabled={protectedSuperAdmin}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold transition ${
                          protectedSuperAdmin ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                        } ${
                          user.isActive
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-red-100 text-red-800 hover:bg-red-200'
                        }`}
                      >
                        {user.isActive ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Aktif
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3 h-3 text-red-600" /> Dinonaktifkan
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {callerIsSuperAdmin && user.role !== 'super_admin' && (
                          <button
                            type="button"
                            onClick={() => handleOpenAccessModal(user)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              hasCustomAccessRestrictions(user)
                                ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            }`}
                            title="Batasi Akses Menu & Izin Edit/Hapus"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">Batasi Akses</span>
                          </button>
                        )}
                        {!protectedSuperAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenPasswordModal(user)}
                              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 transition cursor-pointer"
                              title="Ubah Kata Sandi (Password)"
                            >
                              <Key className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(user)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                              title="Edit Akun"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            {user.role !== 'super_admin' && (
                              <button
                                type="button"
                                onClick={() => setDeleteUserId(user.id)}
                                className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                                title="Hapus Akun"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add / Edit User */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setModalFeedback(null);
        }}
        title={selectedUser ? 'Edit Akun Pengguna' : 'Buat Akun Pengguna Baru'}
        subtitle="Kelola kredensial login, role, dan unit penugasan pimpinan"
        maxWidth="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {modalFeedback && (
            <div
              role={modalFeedback.type === 'error' ? 'alert' : 'status'}
              className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${
                modalFeedback.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {modalFeedback.type === 'error' ? (
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-snug">{modalFeedback.message}</span>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Lengkap Pengguna / Operator *
            </label>
            <input
              type="text"
              required
              value={formData.fullName}
              onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
              placeholder="Contoh: Operator PR Sumber"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Username Unik *
            </label>
            <input
              type="text"
              required
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s+/g, '_') })}
              placeholder="contoh: pr_sumber"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tingkat Hak Akses (Role) *
            </label>
            <select
              value={formData.role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                const nextIsBranch =
                  nextRole === 'operator_ranting' ||
                  nextRole === 'user_ranting' ||
                  nextRole === 'user_pk';
                setFormData((prev) => ({
                  ...prev,
                  role: nextRole,
                  targetUnitId:
                    nextIsBranch && !prev.targetUnitId
                      ? units[0]?.id || ''
                      : prev.targetUnitId,
                }));
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 font-semibold"
            >
              <option value="operator_ranting">Operator Ranting (Terkunci ke scopeId Ranting)</option>
              <option value="user_ranting">User Ranting (Hanya Kelola Ranting Sendiri)</option>
              <option value="user_pk">User PK (Hanya Kelola Komisariat Sendiri)</option>
              <option value="admin_pac">Admin PAC (Hak Kelola Operasional)</option>
              {callerIsSuperAdmin && (
                <option value="super_admin">Super Admin (Akses Penuh Seluruh Sistem)</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Unit Penugasan / Ranting{' '}
              {(formData.role === 'operator_ranting' ||
                formData.role === 'user_ranting' ||
                formData.role === 'user_pk') && <span className="text-rose-600">*</span>}
            </label>
            <select
              value={formData.targetUnitId}
              onChange={(e) => setFormData({ ...formData, targetUnitId: e.target.value })}
              required={
                formData.role === 'operator_ranting' ||
                formData.role === 'user_ranting' ||
                formData.role === 'user_pk'
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 bg-white"
            >
              {(formData.role === 'super_admin' || formData.role === 'admin_pac') && (
                <option value="">Akses Global PAC (Tanpa Unit Spesifik)</option>
              )}
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.type})
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-500 mt-1">
              {formData.role === 'super_admin' || formData.role === 'admin_pac'
                ? 'Opsional untuk Admin PAC / Super Admin. Kosongkan untuk akses global PAC.'
                : 'Akun operator akan dikunci ke data milik unit yang dipilih.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Email</label>
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="email@pelajarnu.id"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kata Sandi (Password) Akun *
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required={!selectedUser}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder={selectedUser ? 'Biarkan kosong jika tidak diubah' : 'Minimal 4 karakter...'}
                className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              Dapat digunakan operator pangkalan untuk login ke sistem.
            </p>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              disabled={isSavingUser}
              onClick={() => {
                setIsModalOpen(false);
                setModalFeedback(null);
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingUser}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
            >
              {isSavingUser ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Pembatasan Akses Per Akun (Khusus Super Admin) */}
      <Modal
        isOpen={isAccessModalOpen}
        onClose={() => setIsAccessModalOpen(false)}
        title="Batasi Akses Akun"
        subtitle={
          accessTargetUser
            ? `${accessTargetUser.fullName} (@${accessTargetUser.username}) · ${accessTargetUser.role.replace('_', ' ').toUpperCase()}`
            : ''
        }
        maxWidth="2xl"
      >
        {accessTargetUser && (
          <form onSubmit={handleSaveAccess} className="space-y-5">
            {/* Quick Presets */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Preset Pembatasan Cepat
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyAccessPreset('reset')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer transition"
                >
                  Reset Standar Role
                </button>
                <button
                  type="button"
                  onClick={() => applyAccessPreset('readonly')}
                  className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-800 cursor-pointer transition"
                >
                  Mode Baca Saja
                </button>
                <button
                  type="button"
                  onClick={() => applyAccessPreset('sp_members')}
                  className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[11px] font-semibold text-amber-800 cursor-pointer transition"
                >
                  Khusus SP &amp; Anggota
                </button>
                {accessTargetUser.role === 'admin_pac' && (
                  <button
                    type="button"
                    onClick={() => applyAccessPreset('admin_ops')}
                    className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-800 cursor-pointer transition"
                  >
                    Operasional Tanpa Pengaturan Web/User
                  </button>
                )}
              </div>
            </div>

            {/* Scope Unit Lock for Branch Accounts */}
            {isBranchRole(accessTargetUser) && (
              <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200/80 space-y-2">
                <label className="block text-xs font-bold text-teal-900">
                  Kunci Unit / Scope Ranting &amp; PK
                </label>
                <select
                  value={accessScopeUnitId}
                  onChange={(e) => setAccessScopeUnitId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-teal-200 bg-white text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.type})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-teal-800/80">
                  Operator hanya bisa melihat dan mengelola data milik unit terpilih di atas.
                </p>
              </div>
            )}

            {/* CRUD Action Permissions */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Izin Aksi Data (CRUD)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-200 bg-rose-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accessPermissions.readOnly}
                    onChange={(e) => {
                      const nextRo = e.target.checked;
                      setAccessPermissions((prev) => ({
                        readOnly: nextRo,
                        canCreate: nextRo ? false : prev.canCreate || true,
                        canEdit: nextRo ? false : prev.canEdit || true,
                        canDelete: nextRo ? false : prev.canDelete || true,
                      }));
                    }}
                    className="mt-0.5 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-rose-900">Mode Baca Saja (Read-Only)</div>
                    <div className="text-[10px] text-rose-700/85">
                      Blokir seluruh aksi tambah, ubah, dan hapus di UI &amp; API server.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 ${
                    accessPermissions.readOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={accessPermissions.readOnly}
                    checked={!accessPermissions.readOnly && accessPermissions.canCreate}
                    onChange={(e) =>
                      setAccessPermissions((prev) => ({ ...prev, canCreate: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Izinkan Tambah Data</div>
                    <div className="text-[10px] text-slate-500">
                      Membuat data anggota, kegiatan, pengurus, atau pengajuan SP baru.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 ${
                    accessPermissions.readOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={accessPermissions.readOnly}
                    checked={!accessPermissions.readOnly && accessPermissions.canEdit}
                    onChange={(e) =>
                      setAccessPermissions((prev) => ({ ...prev, canEdit: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Izinkan Ubah / Verifikasi</div>
                    <div className="text-[10px] text-slate-500">
                      Mengedit profil, data yang sudah ada, atau moderasi status.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 ${
                    accessPermissions.readOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={accessPermissions.readOnly}
                    checked={!accessPermissions.readOnly && accessPermissions.canDelete}
                    onChange={(e) =>
                      setAccessPermissions((prev) => ({ ...prev, canDelete: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Izinkan Hapus Data</div>
                    <div className="text-[10px] text-slate-500">
                      Menghapus baris anggota, pengurus, berkas SP, atau berita.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Dashboard Tab Checklist */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Akses Menu Dashboard (Centang = Diizinkan)
                </div>
                <span className="text-[11px] font-semibold text-amber-700">
                  {accessRestrictedTabs.length} Menu Dibatasi
                </span>
              </div>

              {(['operasional', 'administrasi'] as const).map((cat) => {
                const items = DASHBOARD_TABS.filter((t) => t.category === cat);
                return (
                  <div key={cat} className="space-y-1.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      {cat === 'operasional' ? 'Menu Operasional' : 'Menu Administrasi PAC'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {items.map((tab) => {
                        const lockedByRole = !!tab.adminOnly && isBranchRole(accessTargetUser);
                        const isDashboard = tab.id === 'dashboard';
                        const isChecked = lockedByRole
                          ? false
                          : isDashboard
                          ? true
                          : !accessRestrictedTabs.includes(tab.id);

                        return (
                          <label
                            key={tab.id}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition ${
                              lockedByRole
                                ? 'bg-slate-100/80 border-slate-200 opacity-60 cursor-not-allowed'
                                : isChecked
                                ? 'bg-emerald-50/50 border-emerald-200 cursor-pointer'
                                : 'bg-amber-50/40 border-amber-200 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={lockedByRole || isDashboard}
                              checked={isChecked}
                              onChange={() => handleToggleAccessTab(tab.id)}
                              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-800 truncate">
                                  {tab.label}
                                </span>
                                {lockedByRole && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-bold shrink-0">
                                    <Lock className="w-2.5 h-2.5" /> Khusus Admin PAC
                                  </span>
                                )}
                                {isDashboard && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold shrink-0">
                                    Wajib
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                                {tab.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Access Notes */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Pembatasan (Tampil di Banner Dashboard Akun Ini)
              </label>
              <input
                type="text"
                value={accessNotes}
                onChange={(e) => setAccessNotes(e.target.value)}
                placeholder="Contoh: Akses sementara khusus input berkas SP & anggota periode 2024-2026"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 bg-white"
              />
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Perubahan pembatasan langsung disinkronkan ke sesi server sehingga akun terkait tidak dapat
                membuka menu maupun mengirim API tulis yang dibatasi.
              </span>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAccessModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Simpan Pembatasan Akses
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Ubah Kata Sandi */}
      <Modal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
        title="Ubah Kata Sandi Pengguna"
        subtitle={passwordTargetUser ? `${passwordTargetUser.fullName} (@${passwordTargetUser.username})` : ''}
        maxWidth="md"
      >
        <form onSubmit={handleSavePassword} className="space-y-4">
          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs leading-relaxed">
            Admin PAC dapat menyetel ulang kata sandi baru untuk akun Admin, Ranting, atau Komisariat.
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700">
                Kata Sandi Baru *
              </label>
              <button
                type="button"
                onClick={generateRandomPassword}
                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Acak Sandi</span>
              </button>
            </div>

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={newPasswordValue}
                onChange={(e) => setNewPasswordValue(e.target.value)}
                placeholder="Masukkan kata sandi baru..."
                className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsPasswordModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              Simpan Kata Sandi Baru
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Modal */}
      <ConfirmModal
        isOpen={!!deleteUserId}
        onClose={() => setDeleteUserId(null)}
        onConfirm={() => {
          if (deleteUserId) deleteUser(deleteUserId);
        }}
        title="Hapus Akun Pengguna"
        message="Yakin ingin menghapus akun pengguna ini? Pengguna tidak akan dapat login kembali."
        confirmLabel="Ya, Hapus"
        variant="danger"
      />
    </div>
  );
};
