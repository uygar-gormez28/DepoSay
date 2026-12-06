import { Brand } from '@/types';
import { reconcileDeliveryAllocations } from './delivery';
import { detectMaterialFromName } from './materials';

export const STORAGE_KEY = 'sise_takip_app_brands';
const MATERIAL_MIGRATED_KEY = 'sise_takip_material_migrated_v1';

export function getStoredBrands(): Brand[] {
  if (typeof window === 'undefined') return [];
  try {
    // Eski sahte/mock verileri içeren tüm geçmiş anahtarları temizle
    ['sise_takip_data_v1', 'sise_takip_data_v2'].forEach((oldKey) => {
      if (localStorage.getItem(oldKey)) {
        localStorage.removeItem(oldKey);
      }
    });

    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(MATERIAL_MIGRATED_KEY, 'true');
      return [];
    }

    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const alreadyMigrated = localStorage.getItem(MATERIAL_MIGRATED_KEY) === 'true';

      const normalized: Brand[] = parsed.map((b: Brand) => {
        const hasValidMaterial = b.material === 'glass' || b.material === 'plastic';
        if (!alreadyMigrated) {
          const detected = detectMaterialFromName(b.name || '');
          return {
            ...b,
            material: detected ?? (hasValidMaterial ? b.material : 'glass'),
          };
        }

        if (!hasValidMaterial) {
          return {
            ...b,
            material: detectMaterialFromName(b.name || '') ?? 'glass',
          };
        }

        return b;
      });

      const reconciled = reconcileDeliveryAllocations(normalized);

      if (!alreadyMigrated) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(reconciled));
        localStorage.setItem(MATERIAL_MIGRATED_KEY, 'true');
      }

      return reconciled;
    }

    return [];
  } catch (error) {
    console.error('LocalStorage okuma hatası:', error);
    return [];
  }
}

export function saveStoredBrands(brands: Brand[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(brands));
  } catch (error) {
    console.error('LocalStorage yazma hatası:', error);
  }
}
