"use client";

import React, { useState, useEffect } from "react";
import { X, Tag, Check, AlertCircle } from "lucide-react";
import { Brand, MaterialType } from "@/types";

interface AddEditBrandModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    name: string,
    initialCount: number,
    editId?: string,
    material?: MaterialType,
    includeInDelivery?: boolean
  ) => void;
  editingBrand: Brand | null;
  existingBrands: Brand[];
}

/**
 * Normalizes brand name for strict Turkish-aware case-insensitive and whitespace comparison:
 * "  SULTAN   SU " -> "sultan su"
 * "İZMİR" -> "izmir"
 * "ILGAZ" -> "ılgaz"
 */
export function normalizeBrandName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr-TR");
}

const KNOWN_PLASTIC_KEYWORDS = [
  "fuska",
  "erikli",
  "hayat",
  "damla",
  "saka",
  "hamidiye",
  "abant",
  "buzdağı",
  "pınar su",
  "nestle",
  "pure life",
  "taşkesti",
  "assu",
  "munzur",
  "korusu",
  "sırma su",
  "özkaynak su",
  "pet",
  "plastik",
];

const KNOWN_GLASS_KEYWORDS = [
  "beypazarı",
  "avşar",
  "ayşar",
  "kızılay",
  "kınık",
  "niğde",
  "uludağ",
  "inişdibi",
  "freşa",
  "sarıkız",
  "cam",
];

export function detectMaterialFromName(name: string): MaterialType | null {
  const norm = normalizeBrandName(name);
  if (!norm) return null;

  if (KNOWN_PLASTIC_KEYWORDS.some((kw) => norm.includes(kw))) {
    return "plastic";
  }
  if (KNOWN_GLASS_KEYWORDS.some((kw) => norm.includes(kw))) {
    return "glass";
  }
  return null;
}

export function AddEditBrandModal({
  isOpen,
  onClose,
  onSave,
  editingBrand,
  existingBrands,
}: AddEditBrandModalProps) {
  const [name, setName] = useState("");
  const [initialCount, setInitialCount] = useState<number>(0);
  const [material, setMaterial] = useState<MaterialType>("glass");
  const [includeInDelivery, setIncludeInDelivery] = useState<boolean>(true);
  const [materialTouched, setMaterialTouched] = useState<boolean>(false);
  const [inclusionTouched, setInclusionTouched] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (editingBrand) {
      setName(editingBrand.name);
      setInitialCount(editingBrand.count);
      setMaterial(editingBrand.material === "plastic" ? "plastic" : "glass");
      setIncludeInDelivery(editingBrand.includeInDelivery !== false);
      setMaterialTouched(true);
      setInclusionTouched(true);
    } else {
      setName("");
      setInitialCount(0);
      setMaterial("glass");
      setIncludeInDelivery(true);
      setMaterialTouched(false);
      setInclusionTouched(false);
    }
    setError(null);
  }, [editingBrand, isOpen]);

  if (!isOpen) return null;

  const handleNameChange = (value: string) => {
    setName(value);
    if (error) setError(null);

    if (!editingBrand && !materialTouched) {
      const detected = detectMaterialFromName(value);
      if (detected) {
        setMaterial(detected);
        if (!inclusionTouched) {
          setIncludeInDelivery(detected === "glass");
        }
      }
    }
  };

  const handleSelectMaterial = (nextMaterial: MaterialType) => {
    setMaterial(nextMaterial);
    setMaterialTouched(true);
    if (!editingBrand && !inclusionTouched) {
      setIncludeInDelivery(nextMaterial === "glass");
    }
  };

  const handleSelectInclusion = (include: boolean) => {
    setIncludeInDelivery(include);
    setInclusionTouched(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().replace(/\s+/g, " ");

    if (!cleanName) {
      setError("Lütfen bir marka adı girin.");
      return;
    }

    const normalizedInput = normalizeBrandName(cleanName);

    // Duplicate check using normalized Turkish comparison
    const isDuplicate = existingBrands.some((b) => {
      if (editingBrand && b.id === editingBrand.id) return false;
      return normalizeBrandName(b.name) === normalizedInput;
    });

    if (isDuplicate) {
      setError("Bu marka zaten mevcut.");
      return;
    }

    const countNum = Math.max(0, Number(initialCount) || 0);
    onSave(cleanName, countNum, editingBrand?.id, material, includeInDelivery);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="w-full max-w-md bg-[#1E293B] border border-[#334155] rounded-2xl shadow-2xl overflow-hidden p-6 relative animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
      >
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
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[#172235] border border-[#334155] flex items-center justify-center text-white">
            <Tag className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">
              {editingBrand ? "Markayı Düzenle" : "Yeni Marka Ekle"}
            </h3>
            <p className="text-xs text-[#94A3B8]">
              {editingBrand
                ? "Marka bilgilerini ve teslimat kotasını güncelleyin"
                : "Takip etmek istediğiniz şişe markasını girin"}
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
              Marka Adı <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Örn: Beypazarı veya Fuska..."
                autoFocus
                maxLength={40}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#172235] border border-[#334155] focus:border-white focus:outline-none text-white text-sm placeholder-[#94A3B8]"
              />
            </div>
            {error && (
              <p className="mt-1.5 text-xs text-rose-400 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
              {editingBrand ? "Mevcut Şişe Adedi" : "Başlangıç Şişe Adedi (Opsiyonel)"}
            </label>
            <div className="relative">
              <input
                type="number"
                min="0"
                step="1"
                value={initialCount === 0 ? "" : initialCount}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setInitialCount(isNaN(val) ? 0 : Math.max(0, val));
                }}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#172235] border border-[#334155] focus:border-white focus:outline-none text-white text-sm placeholder-[#94A3B8]"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-[#94A3B8]">
                adet
              </span>
            </div>
          </div>

          {/* Cam / Pet (Plastik) Toggle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
              Şişe Türü
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#172235] border border-[#334155]">
              <button
                type="button"
                onClick={() => handleSelectMaterial("glass")}
                className={`py-2 px-3 rounded-lg text-xs transition-all cursor-pointer border ${
                  material === "glass"
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50 font-semibold"
                    : "border-transparent text-[#94A3B8] hover:text-emerald-200 font-medium"
                }`}
              >
                Cam
              </button>
              <button
                type="button"
                onClick={() => handleSelectMaterial("plastic")}
                className={`py-2 px-3 rounded-lg text-xs transition-all cursor-pointer border ${
                  material === "plastic"
                    ? "bg-sky-500/20 text-sky-300 border-sky-500/50 font-semibold"
                    : "border-transparent text-[#94A3B8] hover:text-sky-200 font-medium"
                }`}
              >
                Pet (Plastik)
              </button>
            </div>
          </div>

          {/* 200'lük Teslimat Kotası Sorusu */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
              Güncel 200&apos;lük teslimat kotasına dahil edilsin mi?
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#172235] border border-[#334155]">
              <button
                type="button"
                onClick={() => handleSelectInclusion(true)}
                className={`py-2 px-2.5 rounded-lg text-xs transition-all cursor-pointer ${
                  includeInDelivery
                    ? "bg-white text-[#101827] font-semibold shadow-sm"
                    : "text-[#94A3B8] hover:text-white font-medium"
                }`}
              >
                Evet, 200&apos;e Dahil Et
              </button>
              <button
                type="button"
                onClick={() => handleSelectInclusion(false)}
                className={`py-2 px-2.5 rounded-lg text-xs transition-all cursor-pointer border ${
                  !includeInDelivery
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold"
                    : "border-transparent text-[#94A3B8] hover:text-amber-200 font-medium"
                }`}
              >
                Hayır, Hariç Tut
              </button>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#334155]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-[#172235] hover:bg-[#334155] text-[#94A3B8] hover:text-white text-sm font-medium transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-[#101827] font-semibold text-sm transition-colors shadow-md"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{editingBrand ? "Güncelle" : "Kaydet"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
