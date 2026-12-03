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
  applyStockDelta,
  reconcileDeliveryAllocations,
  TARGET_DELIVERY_COUNT,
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
    material: MaterialType = "glass"
  ) => {
    const cleanName = name.trim().replace(/\s+/g, " ");
    const normalized = normalizeBrandName(cleanName);

    // Prevent duplicate brand names (Turkish aware)
    const isDuplicate = brands.some(
      (b) => (!editId || b.id !== editId) && normalizeBrandName(b.name) === normalized
    );

    if (isDuplicate) {
      addToast("error", "Bu marka zaten mevcut.");
      return;
    }

    if (editId) {
      const updatedRaw = brands.map((b) =>
        b.id === editId
          ? { ...b, name: cleanName, count: Math.max(0, initialCount), material }
          : b
      );
      const reconciled = reconcileDeliveryAllocations(updatedRaw);
      updateBrands(reconciled);
      addToast("success", `"${cleanName}" markası güncellendi.`);
    } else {
      const newBrand: Brand = {
        id: "brand-" + Date.now().toString(),
        name: cleanName,
        count: Math.max(0, initialCount),
        deliveryCount: 0,
        material,
        createdAt: Date.now(),
      };
      const reconciled = reconcileDeliveryAllocations([...brands, newBrand]);
      updateBrands(reconciled);
      addToast("success", `"${cleanName}" markası eklendi.`);
    }
  };

  const handleDeleteBrand = (brandId: string) => {
    const target = brands.find((b) => b.id === brandId);
    const updatedRaw = brands.filter((b) => b.id !== brandId);
    const reconciled = reconcileDeliveryAllocations(updatedRaw);
    updateBrands(reconciled);
    addToast(
      "info",
      target ? `"${target.name}" markası silindi.` : "Marka silindi."
    );
  };

  // Quick Count Update (+1, -1) with consistent delivery group allocation
  const handleUpdateCount = (brandId: string, delta: number) => {
    const updated = applyStockDelta(brands, brandId, delta);
    updateBrands(updated);
  };

  // Confirm 200 bottle delivery
  const handleConfirmDelivery = () => {
    if (totalCount < TARGET_DELIVERY_COUNT) return;

    const remainingTotal = Math.max(0, totalCount - TARGET_DELIVERY_COUNT);

    const afterDelivery = brands.map((b) => {
      const delivered = b.deliveryCount || 0;
      const nextCount = Math.max(0, b.count - delivered);
      return {
        ...b,
        count: nextCount,
        deliveryCount: nextCount,
      };
    });

    const reconciled = reconcileDeliveryAllocations(afterDelivery);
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

          const newBrand: Brand = {
            id: "brand-" + Date.now().toString() + "-" + Math.random().toString(36).slice(2, 5),
            name: cleanName,
            count: Math.max(0, cmd.initialCount),
            deliveryCount: 0,
            material: cmd.material === "plastic" ? "plastic" : "glass",
            createdAt: Date.now(),
          };
          current = reconcileDeliveryAllocations([...current, newBrand]);
          activities.push({
            id: cmd.id,
            label: `Yeni marka: ${cleanName} (${newBrand.count} adet)`,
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
      <div className="min-h-screen bg-[#101827] flex items-center justify-center text-[#94A3B8]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium">Yükleniyor...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-[#F8FAFC] flex flex-col selection:bg-white selection:text-[#101827]">
      {/* Main Container - Extended width: ~1100-1150px on desktop */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 space-y-6 sm:space-y-7 print:hidden">
        {/* Centered Modern Page Title + Mobile Bridge Pill */}
        <div className="flex flex-col items-center gap-2.5 pt-2 pb-1">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white text-center">
            Şişe Takip
          </h1>
          <button
            type="button"
            onClick={() => setIsMobileBridgeOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#1E293B] hover:bg-[#334155]/60 text-[#F8FAFC] border border-[#334155] transition-colors cursor-pointer"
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
      <footer className="py-6 text-center text-xs text-[#94A3B8] border-t border-[#334155]/60 bg-[#101827]/40 backdrop-blur-xs print:hidden">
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
