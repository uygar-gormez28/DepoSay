"use client";

import React, { useState, useEffect } from "react";
import QRCode from "qrcode";
import {
  X,
  Smartphone,
  Copy,
  Check,
  RefreshCw,
  Wifi,
  WifiOff,
  Activity,
  Terminal,
} from "lucide-react";
import { BridgeActivity, BridgeStatus, DEFAULT_BRIDGE_URL } from "@/lib/bridge";

interface MobileBridgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  enabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  bridgeUrl: string;
  onChangeBridgeUrl: (url: string) => void;
  status: BridgeStatus;
  lanUrl: string;
  lanIps: string[];
  receivedCount: number;
  recentActivities: BridgeActivity[];
  onForceReconnect: () => void;
}

export function MobileBridgeModal({
  isOpen,
  onClose,
  enabled,
  onToggleEnabled,
  bridgeUrl,
  onChangeBridgeUrl,
  status,
  lanUrl,
  lanIps,
  receivedCount,
  recentActivities,
  onForceReconnect,
}: MobileBridgeModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [urlInput, setUrlInput] = useState(bridgeUrl);

  useEffect(() => {
    setUrlInput(bridgeUrl);
  }, [bridgeUrl, isOpen]);

  useEffect(() => {
    if (!isOpen || !lanUrl || status !== "connected") {
      setQrDataUrl("");
      return;
    }

    let cancelled = false;
    QRCode.toDataURL(lanUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: "#101827",
        light: "#FFFFFF",
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, lanUrl, status]);

  if (!isOpen) return null;

  const handleCopyLanUrl = async () => {
    if (!lanUrl) return;
    try {
      await navigator.clipboard.writeText(lanUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    onChangeBridgeUrl(urlInput || DEFAULT_BRIDGE_URL);
  };

  const statusConfig: Record<
    BridgeStatus,
    { label: string; dotClass: string; badgeClass: string }
  > = {
    connected: {
      label: "Köprü Bağlı",
      dotClass: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]",
      badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    connecting: {
      label: "Bağlanıyor...",
      dotClass: "bg-amber-400 animate-pulse",
      badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    standby: {
      label: "Başka Sekme Aktif",
      dotClass: "bg-amber-400",
      badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    disconnected: {
      label: "Köprü Kapalı",
      dotClass: "bg-rose-400",
      badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    },
    disabled: {
      label: "Devre Dışı",
      dotClass: "bg-slate-400",
      badgeClass: "border-[#334155] bg-[#172235] text-[#94A3B8]",
    },
  };

  const currentStatus = statusConfig[status];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 print:hidden"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#1E293B] border border-[#334155] rounded-2xl shadow-2xl p-5 sm:p-6 relative animate-in zoom-in-95 duration-150">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-[#94A3B8] hover:text-white rounded-lg hover:bg-[#172235] transition-colors"
          aria-label="Kapat"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-4 pr-8">
          <div className="w-10 h-10 rounded-xl bg-[#172235] border border-[#334155] flex items-center justify-center text-white shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white">
              Mobil Bağlantı (Yerel Ağ)
            </h3>
            <p className="text-xs text-[#94A3B8]">
              Aynı Wi-Fi üzerinden telefonla anlık şişe sayımı yapın
            </p>
          </div>
        </div>

        {/* Enable Toggle & Status Row */}
        <div className="p-3.5 rounded-xl bg-[#172235] border border-[#334155] flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-semibold border ${currentStatus.badgeClass}`}
            >
              <span className={`w-2 h-2 rounded-full ${currentStatus.dotClass}`} />
              <span>{currentStatus.label}</span>
            </span>
            {receivedCount > 0 && (
              <span className="text-xs text-[#94A3B8] font-mono">
                {receivedCount} işlem alındı
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onToggleEnabled(!enabled)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              enabled
                ? "bg-white text-[#101827] border-white hover:bg-slate-100"
                : "bg-[#1E293B] text-[#94A3B8] border-[#334155] hover:text-white"
            }`}
          >
            {enabled ? "Köprü Açık" : "Köprüyü Aç"}
          </button>
        </div>

        {/* Connected View: QR Code + LAN URL + Recent Activity */}
        {enabled && status === "connected" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#172235] border border-[#334155] flex flex-col sm:flex-row items-center gap-4">
              {qrDataUrl ? (
                <div className="p-2 bg-white rounded-xl shrink-0 shadow-md">
                  <img
                    src={qrDataUrl}
                    alt="Mobil Uygulama QR Kodu"
                    className="w-40 h-40 block"
                  />
                </div>
              ) : (
                <div className="w-44 h-44 rounded-xl bg-[#1E293B] border border-[#334155] flex items-center justify-center text-xs text-[#94A3B8] shrink-0">
                  QR hazırlanıyor...
                </div>
              )}

              <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-semibold text-emerald-300">
                  <Wifi className="w-4 h-4" />
                  <span>Telefon Kamerasıyla Okutun</span>
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Telefonunuzda açılan sayfayı{" "}
                  <strong className="text-white">Ana Ekrana Ekle</strong>{" "}
                  diyerek tam ekran mobil uygulama olarak kullanabilirsiniz.
                </p>

                <div className="flex items-center gap-1.5">
                  <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#101827] border border-[#334155] text-xs font-mono text-white truncate">
                    {lanUrl}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyLanUrl}
                    className="px-2.5 py-1.5 rounded-lg bg-[#1E293B] hover:bg-[#334155] border border-[#334155] text-xs text-white flex items-center gap-1 shrink-0 cursor-pointer"
                    title="Adresi Kopyala"
                  >
                    {copiedUrl ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#94A3B8]" />
                    )}
                    <span>{copiedUrl ? "Kopyalandı" : "Kopyala"}</span>
                  </button>
                </div>

                {lanIps.length > 1 && (
                  <p className="text-[11px] text-[#94A3B8]">
                    Alternatif IP&apos;ler:{" "}
                    {lanIps.slice(1).map((ip) => `http://${ip}:8765`).join(", ")}
                  </p>
                )}
              </div>
            </div>

            {recentActivities.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#172235] border border-[#334155] space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  <Activity className="w-3.5 h-3.5" />
                  <span>Mobilden Gelen Son İşlemler</span>
                </div>
                <div className="space-y-1.5">
                  {recentActivities.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-[#1E293B]/80"
                    >
                      <span className="text-white font-medium truncate mr-2">
                        {act.label}
                      </span>
                      <span className="text-[11px] font-mono text-[#94A3B8] shrink-0">
                        {act.timeText}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Standby View: Another Tab is Leader */}
        {enabled && status === "standby" && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3 text-xs">
            <p className="text-amber-200 leading-relaxed">
              Şu anda aynı bilgisayarda açık başka bir Şişe Takip sekmesi köprü
              kontrolünü elinde tutuyor. Mükerrer eklemeyi önlemek için bu sekme
              beklemede.
            </p>
            <button
              type="button"
              onClick={onForceReconnect}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-[#101827] font-semibold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Kontrolü Bu Sekmeye Al</span>
            </button>
          </div>
        )}

        {/* Disconnected / Connecting / Disabled Setup Guide */}
        {(!enabled || status === "disconnected" || status === "connecting") && (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-[#172235] border border-[#334155] space-y-2.5 text-xs text-[#94A3B8]">
              <div className="flex items-center gap-2 text-white font-semibold">
                {status === "disconnected" ? (
                  <WifiOff className="w-4 h-4 text-rose-400" />
                ) : (
                  <Terminal className="w-4 h-4 text-white" />
                )}
                <span>Python Yerel Ağ Köprüsü Nasıl Başlatılır?</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  Proje klasöründeki{" "}
                  <code className="px-1.5 py-0.5 rounded bg-[#101827] text-white font-mono">
                    local-bridge/baslat.bat
                  </code>{" "}
                  dosyasına çift tıklayın (veya terminalde{" "}
                  <code className="px-1.5 py-0.5 rounded bg-[#101827] text-white font-mono">
                    python local-bridge/bridge.py
                  </code>{" "}
                  çalıştırın).
                </li>
                <li>
                  Tarayıcı yerel ağ erişim izni sorarsa{" "}
                  <strong className="text-white">İzin Ver</strong>&apos;e tıklayın.
                </li>
                <li>
                  Bağlantı kurulduğunda burada QR kod otomatik görünecektir.
                </li>
              </ol>
            </div>

            <form
              onSubmit={handleSaveUrl}
              className="p-3.5 rounded-xl bg-[#172235] border border-[#334155] space-y-2"
            >
              <label
                htmlFor="bridgeUrlInput"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]"
              >
                Yerel Köprü Adresi
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="bridgeUrlInput"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder={DEFAULT_BRIDGE_URL}
                  className="flex-1 px-3 py-2 rounded-lg bg-[#101827] border border-[#334155] focus:border-white focus:outline-none text-xs font-mono text-white"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 text-[#101827] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Tekrar Bağlan</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Footer */}
        <div className="flex justify-end pt-4 mt-4 border-t border-[#334155]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#172235] hover:bg-[#334155] text-[#94A3B8] hover:text-white text-xs sm:text-sm font-medium transition-colors"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
