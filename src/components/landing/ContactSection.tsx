import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Send, MessageCircle, CheckCircle2 } from 'lucide-react';

export const ContactSection: React.FC = () => {
  const { settings, showToast } = useApp();
  const [formData, setFormData] = useState({
    name: '',
    unitOrSchool: '',
    phone: '',
    topic: 'Pengajuan SP',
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
    setFormData({
      name: '',
      unitOrSchool: '',
      phone: '',
      topic: 'Pengajuan SP',
      message: '',
    });
    setTimeout(() => setIsSent(false), 4500);
  };

  const title =
    settings.sectionTitles?.kontakTitle || 'Pusat Layanan & Pengaduan Administrasi';
  const subtitle =
    settings.sectionTitles?.kontakSubtitle ||
    'Sampaikan konsultasi pengajuan SP, pendataan anggota, atau kendala administrasi langsung kepada Sekretariat PAC Dukun.';

  const waNumber = settings.whatsapp || settings.phone || '6281234567890';
  const cleanWa = waNumber.replace(/[^0-9]/g, '');

  return (
    <section id="kontak" className="py-5 sm:py-16 border-b border-white/60">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="glass-surface rounded-2xl sm:rounded-3xl p-3 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-8 items-start">
            <div className="lg:col-span-5 space-y-1.5 sm:space-y-4">
              <div className="flex items-start justify-between gap-2 sm:block">
                <div className="min-w-0">
                  <p className="text-[9.5px] sm:text-xs font-semibold uppercase tracking-wider text-[#0F6B43] mb-0.5 sm:mb-1.5">
                    Pusat Layanan
                  </p>
                  <h2 className="text-sm sm:text-2xl font-bold text-[#12211A] leading-tight sm:leading-snug">
                    {title}
                  </h2>
                </div>
                <a
                  href={`https://wa.me/${cleanWa}?text=Halo%20Sekretariat%20PAC%20IPNU%20IPPNU%20Dukun,%20saya%20ingin%20berkonsultasi`}
                  target="_blank"
                  rel="noreferrer"
                  className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full glass-btn-primary text-[10px] font-semibold shrink-0 whitespace-nowrap mt-0.5"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>WA</span>
                </a>
              </div>

              <p className="text-[10.5px] sm:text-sm text-[#465950] leading-snug sm:leading-relaxed line-clamp-1 sm:line-clamp-none">
                {subtitle}
              </p>

              <div className="hidden sm:block pt-1">
                <a
                  href={`https://wa.me/${cleanWa}?text=Halo%20Sekretariat%20PAC%20IPNU%20IPPNU%20Dukun,%20saya%20ingin%20berkonsultasi`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-btn-primary text-xs font-semibold"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WA Sekretariat</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              {isSent ? (
                <div className="p-3 sm:p-6 glass-tint rounded-xl sm:rounded-2xl flex items-start gap-2.5 sm:gap-3 text-xs sm:text-sm text-[#12211A]">
                  <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl glass-icon-emerald shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                  </span>
                  <div>
                    <p className="font-semibold">Pesan terkirim</p>
                    <p className="text-[10.5px] sm:text-xs text-[#465950] mt-0.5">
                      Pesan atau pengaduan Anda telah diterima Sekretariat PAC Dukun.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-2 sm:space-y-3.5">
                  <div className="grid grid-cols-2 gap-2 sm:gap-3.5">
                    <div>
                      <label className="block text-[9.5px] sm:text-xs font-medium text-[#465950] mb-0.5 sm:mb-1">
                        Nama Lengkap *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="Nama pengirim"
                        className="w-full px-2 py-1 sm:px-3 sm:py-2.5 rounded-lg sm:rounded-xl glass-input text-[11px] sm:text-sm text-[#12211A] placeholder:text-[#6B8075]"
                      />
                    </div>
                    <div>
                      <label className="block text-[9.5px] sm:text-xs font-medium text-[#465950] mb-0.5 sm:mb-1">
                        Ranting / PK
                      </label>
                      <input
                        type="text"
                        value={formData.unitOrSchool}
                        onChange={(e) => setFormData({ ...formData, unitOrSchool: e.target.value })}
                        placeholder="Asal pangkalan"
                        className="w-full px-2 py-1 sm:px-3 sm:py-2.5 rounded-lg sm:rounded-xl glass-input text-[11px] sm:text-sm text-[#12211A] placeholder:text-[#6B8075]"
                      />
                    </div>
                    <div>
                      <label className="block text-[9.5px] sm:text-xs font-medium text-[#465950] mb-0.5 sm:mb-1">
                        No. WhatsApp
                      </label>
                      <input
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="08xx..."
                        className="w-full px-2 py-1 sm:px-3 sm:py-2.5 rounded-lg sm:rounded-xl glass-input text-[11px] sm:text-sm text-[#12211A] placeholder:text-[#6B8075]"
                      />
                    </div>
                    <div>
                      <label className="block text-[9.5px] sm:text-xs font-medium text-[#465950] mb-0.5 sm:mb-1">
                        Topik Layanan
                      </label>
                      <select
                        value={formData.topic}
                        onChange={(e) => setFormData({ ...formData, topic: e.target.value })}
                        className="w-full px-2 py-1 sm:px-3 sm:py-2.5 rounded-lg sm:rounded-xl glass-input text-[11px] sm:text-sm text-[#12211A]"
                      >
                        <option value="Pengajuan SP">Pengajuan &amp; Verifikasi SP</option>
                        <option value="Database Anggota">Pendataan Anggota &amp; NIA</option>
                        <option value="Kaderisasi & Acara">Kaderisasi &amp; Agenda</option>
                        <option value="Pengaduan Lainnya">Pengaduan Lainnya</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[9.5px] sm:text-xs font-medium text-[#465950] mb-0.5 sm:mb-1">
                      Pesan / Pengaduan *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={formData.message}
                      onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                      placeholder="Tuliskan pesan atau kendala administrasi..."
                      className="w-full px-2 py-1 sm:px-3 sm:py-2.5 min-h-[44px] sm:min-h-[84px] rounded-lg sm:rounded-xl glass-input text-[11px] sm:text-sm text-[#12211A] placeholder:text-[#6B8075] resize-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 py-1.5 sm:px-5 sm:py-2.5 rounded-full sm:rounded-xl glass-btn-primary text-[11px] sm:text-sm font-semibold cursor-pointer"
                    >
                      <Send className="w-3 h-3 sm:w-4 sm:h-4" />
                      <span>Kirim Pengaduan</span>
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
