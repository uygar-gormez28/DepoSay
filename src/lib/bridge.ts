import { MaterialType } from "@/types";

export const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8765";
export const BRIDGE_ENABLED_KEY = "sise_takip_bridge_enabled";
export const BRIDGE_URL_KEY = "sise_takip_bridge_url";

export type BridgeStatus =
  | "disabled"
  | "connecting"
  | "connected"
  | "disconnected"
  | "standby";

export interface BridgeDeltaCommand {
  id: string;
  seq: number;
  type: "delta";
  brandId: string;
  brandName?: string;
  delta: number;
  createdAt?: number;
}

export interface BridgeAddBrandCommand {
  id: string;
  seq: number;
  type: "add_brand";
  name: string;
  initialCount: number;
  material?: MaterialType;
  includeInDelivery?: boolean;
  createdAt?: number;
}

export interface BridgeToggleDeliveryCommand {
  id: string;
  seq: number;
  type: "toggle_delivery";
  brandId: string;
  brandName?: string;
  includeInDelivery: boolean;
  createdAt?: number;
}

export interface BridgeToggleMaterialCommand {
  id: string;
  seq: number;
  type: "toggle_material";
  brandId: string;
  brandName?: string;
  material: MaterialType;
  createdAt?: number;
}

export type BridgeCommand =
  | BridgeDeltaCommand
  | BridgeAddBrandCommand
  | BridgeToggleDeliveryCommand
  | BridgeToggleMaterialCommand;

export interface BridgeActivity {
  id: string;
  label: string;
  timeText: string;
}

export function normalizeBridgeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_BRIDGE_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getStoredBridgeEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = localStorage.getItem(BRIDGE_ENABLED_KEY);
    return val === null ? true : val === "true";
  } catch {
    return true;
  }
}

export function saveStoredBridgeEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BRIDGE_ENABLED_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

export function getStoredBridgeUrl(): string {
  if (typeof window === "undefined") return DEFAULT_BRIDGE_URL;
  try {
    const val = localStorage.getItem(BRIDGE_URL_KEY);
    return val ? normalizeBridgeUrl(val) : DEFAULT_BRIDGE_URL;
  } catch {
    return DEFAULT_BRIDGE_URL;
  }
}

export function saveStoredBridgeUrl(url: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BRIDGE_URL_KEY, normalizeBridgeUrl(url));
  } catch {
    // ignore storage errors
  }
}
