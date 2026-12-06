"use client";

import React from "react";
import { Plus, Minus, Edit3, Trash2, Check, PlusCircle } from "lucide-react";
import { Brand } from "@/types";

interface BrandCardProps {
  brand: Brand;
  onUpdateCount: (id: string, delta: number) => void;
  onToggleDelivery: (id: string, include: boolean) => void;
  onToggleMaterial: (id: string) => void;
  onOpenEditModal: (brand: Brand) => void;
  onOpenDeleteModal: (brand: Brand) => void;
}

export function BrandCard({
  brand,
  onUpdateCount,
  onToggleDelivery,
  onToggleMaterial,
  onOpenEditModal,
  onOpenDeleteModal,
}: BrandCardProps) {
  const isPlastic = brand.material === "plastic";
  const isIncluded = brand.includeInDelivery !== false;
  const reserved = isIncluded
    ? Math.max(0, Math.min(brand.count, brand.reservedCount || 0))
    : brand.count;
  const deliveryCount = brand.deliveryCount || 0;
  const postQuotaOverflow = isIncluded
    ? Math.max(0, brand.count - reserved - deliveryCount)
    : 0;

  // Cam = Yeşil, Pet (Düz şişe) = Mavi (beyaz zeminde doygun, yüksek kontrastlı)
  const cardSurfaceClass = isPlastic
    ? "bg-sky-900 border-sky-600 hover:border-sky-500 shadow-md shadow-sky-950/15"
    : "bg-emerald-900 border-emerald-600 hover:border-emerald-500 shadow-md shadow-emerald-950/15";

  const dividerClass = isPlastic ? "border-sky-400/25" : "border-emerald-400/25";

  return (
    <div
      className={`border rounded-xl p-3 sm:p-3.5 flex flex-col justify-between transition-all duration-150 ${cardSurfaceClass}`}
    >
      {/* Top: Brand Name, 200 Quota Pill and Material Badge */}
      <div>
        <div className="flex items-center gap-1.5">
          <h3
            className={`text-xs sm:text-sm font-bold truncate tracking-tight flex-1 min-w-0 ${
              isPlastic ? "text-sky-100" : "text-emerald-100"
            }`}
            title={brand.name}
          >
            {brand.name}
          </h3>

          {isIncluded ? (
            <button
              type="button"
              onClick={() => onToggleDelivery(brand.id, false)}
              title="Teslimat grubuna dahil – çıkarmak için tıklayın"
              className="shrink-0 px-1.5 py-0.5 rounded-md bg-white/15 hover:bg-rose-500/30 border border-white/30 hover:border-rose-300/60 text-[10px] font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer touch-manipulation"
            >
              <Check className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
              <span className="hidden sm:inline">Teslimatta</span>
              <span className="sm:hidden">200</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleDelivery(brand.id, true)}
              title="Karttaki şişeleri teslimat grubuna ekle"
              className="shrink-0 px-1.5 py-0.5 rounded-md bg-amber-400/20 hover:bg-white hover:text-[#101827] border border-dashed border-amber-300/80 text-[10px] font-semibold text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer touch-manipulation"
            >
              <PlusCircle className="w-2.5 h-2.5 shrink-0" />
              <span className="hidden sm:inline">Teslimata Ekle</span>
              <span className="sm:hidden">+Ekle</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleMaterial(brand.id)}
            title="Şişe türünü değiştirmek için tıklayın (Cam ↔ Pet)"
            aria-label={`${brand.name} şişe türünü değiştir`}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 inline-flex items-center gap-0.5 transition-all active:scale-95 cursor-pointer touch-manipulation ${
              isPlastic
                ? "bg-sky-500/25 hover:bg-sky-400/35 text-sky-100 border-sky-400/55"
                : "bg-emerald-500/25 hover:bg-emerald-400/35 text-emerald-100 border-emerald-400/55"
            }`}
          >
            <span>{isPlastic ? "Pet" : "Cam"}</span>
            <span className="opacity-75 text-[9px]">⇄</span>
          </button>
        </div>

        {/* Big Bottle Count */}
        <div className="mt-1 flex items-baseline gap-1">
          <span className="text-xl sm:text-2xl font-extrabold text-white font-mono tracking-tight">
            {brand.count}
          </span>
          <span className="text-[11px] text-slate-300">adet</span>
        </div>

        {/* Allocation Info: Teslimat, Kota Dışı and Fazla */}
        <div className={`mt-2 pt-2 border-t ${dividerClass} space-y-1 text-[11px]`}>
          <div className="flex items-center justify-between text-[#94A3B8]">
            <span>Teslimat:</span>
            {isIncluded ? (
              <span className="font-mono font-semibold text-white">
                {deliveryCount} adet
              </span>
            ) : (
              <span className="font-semibold text-amber-300">Hariç</span>
            )}
          </div>

          {reserved > 0 && (
            <div className="flex items-center justify-between text-[#94A3B8]">
              <span>Kota Dışı:</span>
              <span className="font-mono font-semibold text-[#CBD5E1]">
                {reserved} adet
              </span>
            </div>
          )}

          {postQuotaOverflow > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-[#94A3B8]">Fazla:</span>
              <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-[#101827]/70 border border-[#334155] text-white font-mono font-bold text-[10px]">
                +{postQuotaOverflow}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Quantity Controls */}
      <div className="mt-3">
        {/* Bottom: Action Buttons */}
        <div className={`pt-2.5 border-t ${dividerClass} flex items-center justify-between gap-1.5`}>
          {/* Quantity Controls [-1] [+1] */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => onUpdateCount(brand.id, -1)}
              disabled={brand.count < 1}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center touch-manipulation transition-all ${
                brand.count < 1
                  ? "bg-[#172235]/40 text-[#94A3B8]/30 border border-[#334155]/40 cursor-not-allowed opacity-40"
                  : "bg-[#172235] hover:bg-[#334155] active:bg-[#475569] text-white border border-[#334155] active:scale-95 cursor-pointer shadow-xs"
              }`}
              title="1 adet azalt"
              aria-label={`${brand.name} 1 azalt`}
            >
              <Minus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onUpdateCount(brand.id, 1)}
              className="w-11 h-10 sm:w-12 sm:h-12 rounded-xl bg-white hover:bg-slate-200 active:bg-slate-300 text-[#101827] font-bold flex items-center justify-center shadow-sm active:scale-95 transition-all cursor-pointer touch-manipulation"
              title="1 adet artır"
              aria-label={`${brand.name} 1 artır`}
            >
              <Plus className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>

          {/* Edit and Delete Action Icons */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenEditModal(brand)}
              className="p-1 sm:p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#172235] transition-colors"
              title="Markayı Düzenle"
              aria-label={`${brand.name} düzenle`}
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenDeleteModal(brand)}
              className="p-1 sm:p-1.5 rounded-lg text-[#94A3B8] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
              title="Markayı Sil"
              aria-label={`${brand.name} sil`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
