import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  MapPin,
  Phone,
  Mail,
  Send,
  MessageCircle,
  Instagram,
  Facebook,
  Youtube,
  CheckCircle2,
} from 'lucide-react';

export const ContactSection: React.FC = () => {
  const { settings, showToast } = useApp();
  const [formData, setFormData] = useState({
    name: '',
    unitOrSchool: '',
    phone: '',
    message: '',
  });
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.message.trim()) {
      showToast('Harap lengkapi nama dan pesan Anda', 'error');
      return;
    }
    setIsSent(true);
    showToast('Pesan pengaduan berhasil dikirim ke Sekretariat PAC', 'success');
    setFormData({ name: '', unitOrSchool: '', phone: '', message: '' });
    setTimeout(() => setIsSent(false), 4500);
  };

  const title = settings.sectionTitles?.kontakTitle || 'Layanan Sekretariat & Pengaduan';
  const subtitle =
    settings.sectionTitles?.kontakSubtitle ||
    'Konsultasi pengajuan SP, delegasi kaderisasi, dan informasi administrasi PAC IPNU IPPNU Dukun.';

  const waNumber = settings.whatsapp || settings.phone || '6281234567890';
  const cleanWa = waNumber.replace(/[^0-9]/g, '');

  return (
    <section id="kontak" className="py-12 sm:py-16 border-b border-white/60">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="glass-surface rounded-3xl p-5 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43] mb-2">
                  Kontak Sekretariat
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#12211A] leading-snug">
                  {title}
                </h2>
                <p className="text-sm text-[#465950] mt-2 leading-relaxed">{subtitle}</p>
              </div>

              <div className="space-y-3 text-sm text-[#465950]">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-xl glass-icon shrink-0 mt-0.5">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <span className="text-[#12211A] leading-snug pt-1">{settings.address}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl glass-icon shrink-0">
                    <Mail className="w-4 h-4" />
                  </span>
                  <span className="text-[#12211A] truncate">{settings.email}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl glass-icon shrink-0">
                    <Phone className="w-4 h-4" />
                  </span>
                  <span className="text-[#12211A] tabular-nums">{settings.phone}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={`https://wa.me/${cleanWa}?text=Halo%20Sekretariat%20PAC%20IPNU%20IPPNU%20Dukun,%20saya%20ingin%20berkonsultasi`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-btn-primary text-xs font-semibold"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp Sekretariat</span>
                </a>

                {settings.instagram && (
                  <a
                    href={settings.instagram}
                    target="_blank"
                    rel="noreferrer"
                    className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                    aria-label="Instagram"
                  >
                    <Instagram className="w-4 h-4" />
                  </a>
                )}
                {settings.facebook && (
                  <a
                    href={settings.facebook}
                    target="_blank"
                    rel="noreferrer"
                    className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                    aria-label="Facebook"
                  >
                    <Facebook className="w-4 h-4" />
                  </a>
                )}
                {settings.youtube && (
                  <a
                    href={settings.youtube}
                    target="_blank"
                    rel="noreferrer"
                    className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                    aria-label="YouTube"
                  >
                    <Youtube className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              {isSent ? (
                <div className="p-6 glass-tint rounded-2xl flex items-start gap-3 text-sm text-[#12211A]">
                  <span className="w-9 h-9 rounded-xl glass-icon-emerald shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <div>
                    <p className="font-semibold">Pesan terkirim</p>
                    <p className="text-xs text-[#465950] mt-0.5">
                      Pesan atau pengaduan Anda telah diterima Sekretariat PAC Dukun.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#465950] mb-1">
                        Nama *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="Nama lengkap"
                        className="w-full px-3 py-2.5 rounded-xl glass-input text-sm text-[#12211A] placeholder:text-[#6B8075]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#465950] mb-1">
                        Ranting / PK
                      </label>
                      <input
                        type="text"
                        value={formData.unitOrSchool}
                        onChange={(e) => setFormData({ ...formData, unitOrSchool: e.target.value })}
                        placeholder="Asal unit"
                        className="w-full px-3 py-2.5 rounded-xl glass-input text-sm text-[#12211A] placeholder:text-[#6B8075]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#465950] mb-1">
                        No. WhatsApp
                      </label>
                      <input
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="08xx..."
                        className="w-full px-3 py-2.5 rounded-xl glass-input text-sm text-[#12211A] placeholder:text-[#6B8075]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#465950] mb-1">
                      Pesan / Keperluan *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={formData.message}
                      onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                      placeholder="Tuliskan pesan, kendala pengajuan SP, atau pertanyaan administrasi..."
                      className="w-full px-3 py-2.5 rounded-xl glass-input text-sm text-[#12211A] placeholder:text-[#6B8075] resize-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl glass-btn-primary text-sm font-semibold cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>Kirim Pesan</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
