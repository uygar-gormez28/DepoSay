"use client";

import React, { useState, useRef, useEffect } from "react";
import { CheckCircle2, Clock, PackageCheck, Layers, Plus, FileText } from "lucide-react";
import { Brand } from "@/types";
import { TARGET_DELIVERY_COUNT } from "@/lib/delivery";

interface SummaryCardProps {
  brands: Brand[];
  totalCount: number;
  onUpdateCount: (brandId: string, delta: number) => void;
  onOpenDeliveryModal: () => void;
  onOpenDeliveryListModal: () => void;
}

export function SummaryCard({
  brands,
  totalCount,
  onUpdateCount,
  onOpenDeliveryModal,
  onOpenDeliveryListModal,
}: SummaryCardProps) {
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const handleChipIncrement = (brandId: string) => {
    onUpdateCount(brandId, 1);
    setLastAddedId(brandId);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setLastAddedId((current) => (current === brandId ? null : current));
    }, 260);
  };
  const deliveryBrands = brands
    .filter((b) => (b.deliveryCount || 0) > 0)
    .sort((a, b) => (b.deliveryCount || 0) - (a.deliveryCount || 0));

  const totalInDelivery = deliveryBrands.reduce(
    (sum, b) => sum + (b.deliveryCount || 0),
    0
  );

  const remaining = Math.max(0, TARGET_DELIVERY_COUNT - totalInDelivery);
  const isReady = totalInDelivery >= TARGET_DELIVERY_COUNT;
  const nonDeliveryStock = Math.max(0, totalCount - totalInDelivery);

  const percentage = Math.min(100, Math.round((totalInDelivery / TARGET_DELIVERY_COUNT) * 100));

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0f1c2e] p-5 sm:p-6 shadow-lg shadow-slate-900/10 transition-all">
      {/* Top Header Row: Metrics on Left, Action on Right */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        {/* Left: Comprehensive Stock & Delivery Overview */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          {/* 1. Toplam Stok (Sınırsız Bütün Markalar Toplamı) */}
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] block">
              Toplam Stok
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-mono">
                {totalCount}
              </span>
              <span className="text-xs text-[#94A3B8]">adet</span>
            </div>
          </div>

          <div className="h-10 w-px bg-[#334155] hidden sm:block" />

          {/* 2. 200'lük Teslimat Grubu Kotası */}
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] block">
              Teslimat Grubu
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-2xl sm:text-3xl font-extrabold text-[#F8FAFC] font-mono">
                {totalInDelivery}
              </span>
              <span className="text-xs text-[#94A3B8] font-medium">
                / {TARGET_DELIVERY_COUNT}
              </span>
            </div>
          </div>

          <div className="h-10 w-px bg-[#334155] hidden sm:block" />

          {/* 3. Sonraki Teslimatlar İçin Stok VEYA Kalan Miktar */}
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] block">
              {isReady ? "Sonraki Teslimatlar İçin" : "200'e Kalan"}
            </span>
            <div className="flex flex-col gap-0.5 mt-1">
              {isReady ? (
                <div className="flex items-baseline gap-1">
                  <span className="text-xl sm:text-2xl font-bold text-white font-mono">
                    +{nonDeliveryStock}
                  </span>
                  <span className="text-xs text-[#94A3B8]">adet hazır</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-xs text-[#94A3B8]">
                    <Clock className="w-3.5 h-3.5 text-[#94A3B8]" />
                    <span>
                      <strong className="text-white font-mono">{remaining}</strong> adet gerekiyor
                    </span>
                  </div>
                  {nonDeliveryStock > 0 && (
                    <span className="text-[11px] text-[#94A3B8]/80">
                      ({nonDeliveryStock} adet kota dışı stokta)
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Status Pill & Delivery Action Buttons */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 self-start lg:self-center shrink-0">
          {isReady && (
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#172235] text-[#F8FAFC] border border-[#334155]">
              <CheckCircle2 className="w-3.5 h-3.5 text-white" />
              <span>Kotaya Ulaşıldı</span>
            </div>
          )}

          {/* Liste Al Button */}
          <button
            type="button"
            onClick={onOpenDeliveryListModal}
            disabled={totalInDelivery === 0}
            className={`px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all border ${
              totalInDelivery > 0
                ? "bg-[#172235] hover:bg-[#334155] text-white border-[#334155] active:scale-95 cursor-pointer shadow-xs"
                : "bg-[#172235]/40 text-[#94A3B8]/40 border-[#334155]/40 cursor-not-allowed opacity-50"
            }`}
            title="Teslimat listesini görüntüle, yazdır veya kopyala"
          >
            <FileText className="w-4 h-4 text-[#94A3B8]" />
            <span>Liste Al</span>
          </button>

          {/* 200 Şişe Teslim Et Button */}
          <button
            type="button"
            onClick={onOpenDeliveryModal}
            disabled={!isReady}
            className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
              isReady
                ? "bg-white hover:bg-slate-100 text-[#101827] shadow-lg shadow-black/20 active:scale-95 cursor-pointer"
                : "bg-[#172235] text-[#94A3B8]/60 border border-[#334155]/60 cursor-not-allowed opacity-50"
            }`}
          >
            <PackageCheck className="w-4 h-4" />
            <span>200 Şişe Teslim Et</span>
          </button>
        </div>
      </div>

      {/* Slim Modern Progress Bar */}
      <div className="mt-4 w-full h-2 bg-[#172235] rounded-full overflow-hidden border border-[#334155]">
        <div
          className="h-full rounded-full transition-all duration-500 ease-out bg-white"
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Bottom Section: Delivery Group Allocation Breakdown */}
      {deliveryBrands.length > 0 && (
        <div className="mt-4 pt-3.5 border-t border-[#334155] text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 mb-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] flex flex-wrap items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>
                Teslimat Grubuna Ayrılan Markalar ({totalInDelivery} / {TARGET_DELIVERY_COUNT})
              </span>
              <span className="normal-case tracking-normal font-normal text-[#94A3B8]/80">
                (Eklemek için markaya tıklayın)
              </span>
            </span>
            {isReady && nonDeliveryStock > 0 && (
              <span className="text-[11px] text-[#94A3B8]">
                Kalan {nonDeliveryStock} şişe sonraki teslimatlar / kota dışı için korunuyor
              </span>
            )}
          </div>

          {/* Clickable Delivery Brand Chips (+1) */}
          <div className="flex flex-wrap items-center gap-2">
            {deliveryBrands.map((b) => {
              const isPlastic = b.material === "plastic";
              const reserved = Math.max(0, Math.min(b.count, b.reservedCount || 0));
              const brandOverflow = Math.max(0, b.count - reserved - (b.deliveryCount || 0));
              const isFlashing = lastAddedId === b.id;

              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleChipIncrement(b.id)}
                  title={`${b.name} +1 adet ekle`}
                  aria-label={`${b.name} 1 adet ekle`}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#172235] hover:bg-[#334155] border text-xs transition-all active:scale-95 cursor-pointer touch-manipulation ${
                    isFlashing
                      ? "border-emerald-400/70 ring-1 ring-emerald-400/30"
                      : isPlastic
                      ? "border-sky-400/40 hover:border-sky-300/70"
                      : "border-emerald-400/40 hover:border-emerald-300/70"
                  }`}
                >
                  <span
                    className={
                      isPlastic
                        ? "text-sky-300 font-semibold"
                        : "text-emerald-300 font-semibold"
                    }
                  >
                    {b.name}:
                  </span>
                  <span className="font-mono font-bold text-white">
                    {b.deliveryCount} adet
                  </span>
                  {brandOverflow > 0 && (
                    <span className="px-1.5 py-0.2 rounded bg-[#1E293B] border border-[#334155] font-mono font-semibold text-[10px] text-[#94A3B8]">
                      +{brandOverflow}
                    </span>
                  )}
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-white/10 text-white">
                    <Plus className="w-3 h-3 stroke-[2.5]" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
