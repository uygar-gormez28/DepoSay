"use client";

import React, { useState, useMemo } from "react";
import { Plus, Search, Layers, X, ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { Brand } from "@/types";
import { BrandCard } from "./BrandCard";

interface BrandListProps {
  brands: Brand[];
  onUpdateCount: (id: string, delta: number) => void;
  onToggleDelivery: (id: string, include: boolean) => void;
  onToggleMaterial: (id: string) => void;
  onOpenEditModal: (brand: Brand) => void;
  onOpenDeleteModal: (brand: Brand) => void;
  onOpenAddModal: () => void;
}

export function BrandList({
  brands,
  onUpdateCount,
  onToggleDelivery,
  onToggleMaterial,
  onOpenEditModal,
  onOpenDeleteModal,
  onOpenAddModal,
}: BrandListProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");

  // 1. Sort brands by stock count (b.count) according to selected sortOrder
  // Stable sort: preserves relative order when counts are equal
  const sortedBrands = useMemo(() => {
    return brands
      .map((b, index) => ({ b, index }))
      .sort((a, b) => {
        const diff =
          sortOrder === "desc"
            ? (b.b.count || 0) - (a.b.count || 0)
            : (a.b.count || 0) - (b.b.count || 0);
        if (diff !== 0) return diff;
        return a.index - b.index;
      })
      .map((item) => item.b);
  }, [brands, sortOrder]);

  // 2. Filter from the sorted list using Turkish-aware comparison
  // Ensures search results also maintain stock count descending order
  const filteredBrands = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("tr-TR");
    if (!query) return sortedBrands;
    return sortedBrands.filter((b) =>
      b.name.toLocaleLowerCase("tr-TR").includes(query)
    );
  }, [sortedBrands, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Header of Brands Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Title and Badge */}
        <div className="flex items-center gap-2.5">
          <Layers className="w-5 h-5 text-slate-600" />
          <h2 className="text-lg font-bold text-[#0f172a] tracking-tight">
            Markalar
          </h2>
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#dce2eb] text-slate-800 border border-slate-300 font-mono">
            {brands.length} Marka
          </span>
        </div>

        {/* Right Controls: Search, Sort Toggle and Add Button */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Quick Search */}
          {brands.length > 2 && (
            <div className="relative flex-1 sm:flex-initial sm:w-52 min-w-[140px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Marka ara..."
                className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-[#f1f5f9] border border-slate-300 focus:border-[#0f172a] focus:bg-[#f8fafc] focus:outline-none text-slate-900 placeholder-slate-500 shadow-xs transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Sort Order Toggle Button */}
          {brands.length > 1 && (
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#f1f5f9] hover:bg-[#f8fafc] border border-slate-300 text-slate-800 font-semibold text-xs shadow-xs transition-colors cursor-pointer shrink-0 touch-manipulation"
              title="Stok adedine göre sıralama yönünü değiştir"
            >
              {sortOrder === "desc" ? (
                <>
                  <ArrowDownWideNarrow className="w-3.5 h-3.5 text-slate-500" />
                  <span>Çoktan Aza</span>
                </>
              ) : (
                <>
                  <ArrowUpNarrowWide className="w-3.5 h-3.5 text-slate-500" />
                  <span>Azdan Çoka</span>
                </>
              )}
            </button>
          )}

          {/* Add Brand Button */}
          <button
            type="button"
            onClick={onOpenAddModal}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f172a] hover:bg-[#1e293b] text-white font-semibold text-xs sm:text-sm transition-all shadow-sm active:scale-95 cursor-pointer shrink-0 touch-manipulation"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Marka Ekle</span>
          </button>
        </div>
      </div>

      {/* Brands Grid (4 cards on desktop, 2-3 on tablet, 1-2 on mobile) */}
      {brands.length === 0 ? (
        <div className="text-center py-12 px-4 rounded-2xl border border-dashed border-slate-400/70 bg-[#edf1f7]">
          <p className="text-base font-medium text-slate-900">Henüz kayıtlı marka yok.</p>
          <p className="text-xs text-slate-600 mt-1">Takip etmek istediğiniz şişe markalarını ekleyerek sayıma başlayın.</p>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0f172a] text-white font-semibold text-xs shadow-sm hover:bg-[#1e293b] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>İlk Markayı Ekle</span>
          </button>
        </div>
      ) : filteredBrands.length === 0 ? (
        <div className="text-center py-8 rounded-xl border border-slate-300 bg-[#edf1f7] text-slate-600 text-xs">
          &quot;{searchQuery}&quot; ile eşleşen marka bulunamadı.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5 items-stretch">
          {filteredBrands.map((brand) => (
            <BrandCard
              key={brand.id}
              brand={brand}
              onUpdateCount={onUpdateCount}
              onToggleDelivery={onToggleDelivery}
              onToggleMaterial={onToggleMaterial}
              onOpenEditModal={onOpenEditModal}
              onOpenDeleteModal={onOpenDeleteModal}
            />
          ))}
        </div>
      )}
    </div>
  );
}
