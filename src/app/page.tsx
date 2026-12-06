"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Smartphone } from "lucide-react";
import { SummaryCard } from "@/components/SummaryCard";
import { BrandList } from "@/components/BrandList";
import { AddEditBrandModal, normalizeBrandName } from "@/components/AddEditBrandModal";
import { DeleteConfirmModal } from "@/components/DeleteConfirmModal";
import { DeliveryModal } from "@/components/DeliveryModal";
import { DeliveryListModal } from "@/components/DeliveryListModal";
import { MobileBridgeModal } from "@/components/MobileBridgeModal";
import { ToastContainer } from "@/components/Toast";
import { Brand, MaterialType, Toast } from "@/types";
import { getStoredBrands, saveStoredBrands, STORAGE_KEY } from "@/lib/storage";
import {
  applyDeliveryCompletion,
  applyStockDelta,
  createBrandWithQuota,
  getTotalDeliveryCount,
  reconcileDeliveryAllocations,
  TARGET_DELIVERY_COUNT,
  toggleBrandDeliveryInclusion,
} from "@/lib/delivery";
import { BridgeActivity, BridgeCommand } from "@/lib/bridge";
import { ApplyBridgeCommandsResult, useLocalBridge } from "@/lib/useLocalBridge";

export default function Home() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [isMounted, setIsMounted] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Modals state
  const [isAddEditOpen, setIsAddEditOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deletingBrand, setDeletingBrand] = useState<Brand | null>(null);

  const [isDeliveryOpen, setIsDeliveryOpen] = useState(false);
  const [isDeliveryListOpen, setIsDeliveryListOpen] = useState(false);
  const [isMobileBridgeOpen, setIsMobileBridgeOpen] = useState(false);

  const brandsRef = useRef<Brand[]>([]);

  // Load from localStorage on mount (prevents hydration mismatch)
  useEffect(() => {
    const loaded = getStoredBrands();
    brandsRef.current = loaded;
    setBrands(loaded);
    setIsMounted(true);
  }, []);

  // Keep state synced if another browser tab modifies localStorage
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const synced = getStoredBrands();
        brandsRef.current = synced;
        setBrands(synced);
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Save to localStorage when brands change (only after initial mount)
  const updateBrands = useCallback((newBrands: Brand[]) => {
    brandsRef.current = newBrands;
    setBrands(newBrands);
    saveStoredBrands(newBrands);
  }, []);

  const addToast = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      const id = Date.now().toString() + Math.random().toString(36).substring(2, 6);
      setToasts((prev) => [...prev, { id, type, message }]);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Total bottle count (All brands total, unlimited)
  const totalCount = useMemo(() => {
    return brands.reduce((sum, b) => sum + (b.count || 0), 0);
  }, [brands]);

  // Handlers for Brand CRUD
  const handleSaveBrand = (
    name: string,
    initialCount: number,
    editId?: string,
    material: MaterialType = "glass",
    includeInDelivery = true
  ) => {
    const cleanName = name.trim().replace(/\s+/g, " ");
    const normalized = normalizeBrandName(cleanName);
    const currentBrands = brandsRef.current;

    // Prevent duplicate brand names (Turkish aware)
    const isDuplicate = currentBrands.some(
      (b) => (!editId || b.id !== editId) && normalizeBrandName(b.name) === normalized
    );

    if (isDuplicate) {
      addToast("error", "Bu marka zaten mevcut.");
      return;
    }

    if (editId) {
      const nextCount = Math.max(0, initialCount);
      const updatedRaw = currentBrands.map((b) => {
        if (b.id !== editId) return b;
        const wasIncluded = b.includeInDelivery !== false;

        if (!includeInDelivery) {
          return {
            ...b,
            name: cleanName,
            count: nextCount,
            material,
            includeInDelivery: false,
            deliveryCount: 0,
            reservedCount: undefined,
          };
        }

        if (!wasIncluded && includeInDelivery) {
          const otherDeliverySum = currentBrands.reduce(
            (sum, item) => (item.id === editId ? sum : sum + (item.deliveryCount || 0)),
            0
          );
          const room = Math.max(0, TARGET_DELIVERY_COUNT - otherDeliverySum);
          return {
            ...b,
            name: cleanName,
            count: nextCount,
            material,
            includeInDelivery: true,
            deliveryCount: Math.min(nextCount, room),
            reservedCount: undefined,
          };
        }

        const reserved = Math.min(b.reservedCount || 0, nextCount);
        return {
          ...b,
          name: cleanName,
          count: nextCount,
          material,
          includeInDelivery: true,
          reservedCount: reserved > 0 ? reserved : undefined,
        };
      });
      const reconciled = reconcileDeliveryAllocations(updatedRaw);
      updateBrands(reconciled);
      addToast("success", `"${cleanName}" markası güncellendi.`);
    } else {
      const reconciled = createBrandWithQuota(currentBrands, {
        id: "brand-" + Date.now().toString(),
        name: cleanName,
        count: Math.max(0, initialCount),
        material,
        includeInDelivery,
        createdAt: Date.now(),
      });
      updateBrands(reconciled);
      addToast("success", `"${cleanName}" markası eklendi.`);
    }
  };

  const handleDeleteBrand = (brandId: string) => {
    const currentBrands = brandsRef.current;
    const target = currentBrands.find((b) => b.id === brandId);
    const updatedRaw = currentBrands.filter((b) => b.id !== brandId);
    const reconciled = reconcileDeliveryAllocations(updatedRaw);
    updateBrands(reconciled);
    addToast(
      "info",
      target ? `"${target.name}" markası silindi.` : "Marka silindi."
    );
  };

  // Quick Count Update (+1, -1) with consistent delivery group allocation
  const handleUpdateCount = (brandId: string, delta: number) => {
    const updated = applyStockDelta(brandsRef.current, brandId, delta);
    updateBrands(updated);
  };

  // Toggle whether a brand participates in the 200-bottle delivery quota
  const handleToggleDelivery = (brandId: string, include: boolean) => {
    const currentBrands = brandsRef.current;
    const target = currentBrands.find((b) => b.id === brandId);
    const updated = toggleBrandDeliveryInclusion(currentBrands, brandId, include);
    updateBrands(updated);

    if (!target) return;
    if (include) {
      const updatedTarget = updated.find((b) => b.id === brandId);
      const added = updatedTarget?.deliveryCount || 0;
      if (added > 0) {
        addToast(
          "success",
          `"${target.name}" teslimat grubuna eklendi (+${added} adet).`
        );
      } else if (target.count > 0) {
        addToast(
          "info",
          `200 kotası dolu olduğu için "${target.name}" sonraki teslimat sırasına alındı.`
        );
      } else {
        addToast("success", `"${target.name}" teslimat grubuna dahil edildi.`);
      }
    } else {
      addToast("info", `"${target.name}" teslimat grubundan çıkarıldı.`);
    }
  };

  // One-click Cam <-> Pet toggle directly from card badge
  const handleToggleMaterial = (brandId: string) => {
    const currentBrands = brandsRef.current;
    const target = currentBrands.find((b) => b.id === brandId);
    if (!target) return;

    const nextMaterial: MaterialType =
      target.material === "plastic" ? "glass" : "plastic";

    const updated = currentBrands.map((b) =>
      b.id === brandId ? { ...b, material: nextMaterial } : b
    );
    updateBrands(updated);
    addToast(
      "info",
      `"${target.name}" türü ${nextMaterial === "plastic" ? "Pet (Mavi)" : "Cam (Yeşil)"} olarak değiştirildi.`
    );
  };

  // Confirm 200 bottle delivery
  const handleConfirmDelivery = () => {
    const currentBrands = brandsRef.current;
    if (getTotalDeliveryCount(currentBrands) < TARGET_DELIVERY_COUNT) return;

    const currentTotal = currentBrands.reduce((sum, b) => sum + (b.count || 0), 0);
    const remainingTotal = Math.max(0, currentTotal - TARGET_DELIVERY_COUNT);
    const reconciled = applyDeliveryCompletion(currentBrands);
    updateBrands(reconciled);

    addToast(
      "success",
      `200 şişe teslim edildi. Kalan stok: ${remainingTotal} adet.`
    );
  };

  // Apply incoming mobile commands from local Python bridge
  const handleApplyBridgeCommands = useCallback(
    (commands: BridgeCommand[]): ApplyBridgeCommandsResult => {
      let current = brandsRef.current;
      const activities: BridgeActivity[] = [];

      for (const cmd of commands) {
        const timeText = new Date().toLocaleTimeString("tr-TR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });

        if (cmd.type === "delta") {
          let target = current.find((b) => b.id === cmd.brandId);
          if (!target && cmd.brandName) {
            const normTarget = normalizeBrandName(cmd.brandName);
            target = current.find((b) => normalizeBrandName(b.name) === normTarget);
          }
          if (!target) continue;

          current = applyStockDelta(current, target.id, cmd.delta);
          const sign = cmd.delta > 0 ? `+${cmd.delta}` : String(cmd.delta);
          activities.push({
            id: cmd.id,
            label: `${target.name} (${sign})`,
            timeText,
          });
        } else if (cmd.type === "add_brand") {
          const cleanName = cmd.name.trim().replace(/\s+/g, " ");
          if (!cleanName) continue;
          const norm = normalizeBrandName(cleanName);
          const isDuplicate = current.some(
            (b) => normalizeBrandName(b.name) === norm
          );
          if (isDuplicate) continue;

          const includeInDelivery = cmd.includeInDelivery !== false;
          current = createBrandWithQuota(current, {
            id: "brand-" + Date.now().toString() + "-" + Math.random().toString(36).slice(2, 5),
            name: cleanName,
            count: Math.max(0, cmd.initialCount),
            material: cmd.material === "plastic" ? "plastic" : "glass",
            includeInDelivery,
            createdAt: Date.now(),
          });
          activities.push({
            id: cmd.id,
            label: `Yeni marka: ${cleanName} (${Math.max(0, cmd.initialCount)} adet)`,
            timeText,
          });
        } else if (cmd.type === "toggle_delivery") {
          let target = current.find((b) => b.id === cmd.brandId);
          if (!target && cmd.brandName) {
            const normTarget = normalizeBrandName(cmd.brandName);
            target = current.find((b) => normalizeBrandName(b.name) === normTarget);
          }
          if (!target) continue;

          current = toggleBrandDeliveryInclusion(
            current,
            target.id,
            Boolean(cmd.includeInDelivery)
          );
          activities.push({
            id: cmd.id,
            label: `${target.name} (${cmd.includeInDelivery ? "200'e Dahil" : "Hariç"})`,
            timeText,
          });
        } else if (cmd.type === "toggle_material") {
          let target = current.find((b) => b.id === cmd.brandId);
          if (!target && cmd.brandName) {
            const normTarget = normalizeBrandName(cmd.brandName);
            target = current.find((b) => normalizeBrandName(b.name) === normTarget);
          }
          if (!target) continue;

          const nextMat: MaterialType =
            cmd.material === "plastic" ? "plastic" : "glass";
          current = current.map((b) =>
            b.id === target.id ? { ...b, material: nextMat } : b
          );
          activities.push({
            id: cmd.id,
            label: `${target.name} (${nextMat === "plastic" ? "Pet" : "Cam"})`,
            timeText,
          });
        }
      }

      brandsRef.current = current;
      setBrands(current);
      saveStoredBrands(current);

      const nextTotal = current.reduce((sum, b) => sum + (b.count || 0), 0);
      return {
        brands: current,
        totalCount: nextTotal,
        activities,
      };
    },
    []
  );

  const bridge = useLocalBridge({
    brands,
    totalCount,
    isMounted,
    onApplyCommands: handleApplyBridgeCommands,
  });

  if (!isMounted) {
    return (
      <div className="min-h-screen bg-[#e5e9f0] flex items-center justify-center text-slate-600">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#0f172a] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium">Yükleniyor...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#e5e9f0] text-[#0f172a] flex flex-col selection:bg-[#0f172a] selection:text-white">
      {/* Main Container - Extended width: ~1100-1150px on desktop */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 space-y-6 sm:space-y-7 print:hidden">
        {/* Centered Modern Page Title + Mobile Bridge Pill */}
        <div className="flex flex-col items-center gap-2.5 pt-2 pb-1">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0f172a] text-center">
            Şişe Takip
          </h1>
          <button
            type="button"
            onClick={() => setIsMobileBridgeOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#0f1c2e] hover:bg-[#1e293b] text-white border border-slate-800 shadow-sm transition-colors cursor-pointer"
            title="Yerel ağ üzerinden telefon bağlantısı ve QR kod"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                bridge.status === "connected"
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                  : bridge.status === "connecting" || bridge.status === "standby"
                  ? "bg-amber-400"
                  : "bg-slate-400"
              }`}
            />
            <Smartphone className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>
              {bridge.status === "connected"
                ? "Mobil Bağlı"
                : bridge.status === "standby"
                ? "Mobil Beklemede"
                : "Mobil Bağlantı"}
            </span>
          </button>
        </div>

        {/* Top Section: Wide Delivery & Total Stock Panel */}
        <SummaryCard
          brands={brands}
          totalCount={totalCount}
          onUpdateCount={handleUpdateCount}
          onOpenDeliveryModal={() => setIsDeliveryOpen(true)}
          onOpenDeliveryListModal={() => setIsDeliveryListOpen(true)}
        />

        {/* Bottom Section: 4-Column Grid Brand Cards */}
        <BrandList
          brands={brands}
          onUpdateCount={handleUpdateCount}
          onToggleDelivery={handleToggleDelivery}
          onToggleMaterial={handleToggleMaterial}
          onOpenEditModal={(b) => {
            setEditingBrand(b);
            setIsAddEditOpen(true);
          }}
          onOpenDeleteModal={(b) => {
            setDeletingBrand(b);
            setIsDeleteOpen(true);
          }}
          onOpenAddModal={() => {
            setEditingBrand(null);
            setIsAddEditOpen(true);
          }}
        />
      </main>

      {/* Footer */}
      <footer className="py-6 text-center text-xs text-slate-600 border-t border-slate-300 bg-[#dce2eb] print:hidden">
        <p>DOA Depozito Şişe Takip &bull; Veriler tarayıcınızda (localStorage) saklanır</p>
      </footer>

      {/* Modals */}
      <AddEditBrandModal
        isOpen={isAddEditOpen}
        onClose={() => {
          setIsAddEditOpen(false);
          setEditingBrand(null);
        }}
        onSave={handleSaveBrand}
        editingBrand={editingBrand}
        existingBrands={brands}
      />

      <DeleteConfirmModal
        isOpen={isDeleteOpen}
        onClose={() => {
          setIsDeleteOpen(false);
          setDeletingBrand(null);
        }}
        brand={deletingBrand}
        onConfirm={handleDeleteBrand}
      />

      <DeliveryModal
        isOpen={isDeliveryOpen}
        onClose={() => setIsDeliveryOpen(false)}
        brands={brands}
        onConfirmDelivery={handleConfirmDelivery}
      />

      <DeliveryListModal
        isOpen={isDeliveryListOpen}
        onClose={() => setIsDeliveryListOpen(false)}
        brands={brands}
        onToast={addToast}
      />

      <MobileBridgeModal
        isOpen={isMobileBridgeOpen}
        onClose={() => setIsMobileBridgeOpen(false)}
        enabled={bridge.enabled}
        onToggleEnabled={bridge.setEnabled}
        bridgeUrl={bridge.bridgeUrl}
        onChangeBridgeUrl={bridge.setBridgeUrl}
        status={bridge.status}
        lanUrl={bridge.lanUrl}
        lanIps={bridge.lanIps}
        receivedCount={bridge.receivedCount}
        recentActivities={bridge.recentActivities}
        onForceReconnect={bridge.forceReconnect}
      />

      {/* Toast Notifications */}
      <div className="print:hidden">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </div>
  );
}
