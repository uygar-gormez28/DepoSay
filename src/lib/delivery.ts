import { Brand } from "@/types";

export const TARGET_DELIVERY_COUNT = 200;

export function isBrandIncludedInDelivery(brand: Brand): boolean {
  return brand.includeInDelivery !== false;
}

export function getBrandReservedCount(brand: Brand): number {
  const count = Math.max(0, brand.count || 0);
  if (!isBrandIncludedInDelivery(brand)) return count;
  return Math.max(0, Math.min(count, brand.reservedCount || 0));
}

export function getBrandEligibleDeliveryStock(brand: Brand): number {
  if (!isBrandIncludedInDelivery(brand)) return 0;
  const count = Math.max(0, brand.count || 0);
  return Math.max(0, count - getBrandReservedCount(brand));
}

export function getTotalDeliveryCount(brands: Brand[]): number {
  return brands.reduce((sum, b) => sum + (b.deliveryCount || 0), 0);
}

/**
 * Reconciles delivery allocations across brands following selective-quota rules:
 * 1. Excluded brands (includeInDelivery === false) always have deliveryCount = 0.
 * 2. Reserved bottles (reservedCount) from prior excluded stock stay outside the 200 quota.
 * 3. Sum of deliveryCount <= 200 (exact 200 when eligible stock >= 200).
 * 4. For each included brand: 0 <= deliveryCount <= (count - reserved).
 * 5. Existing allocations are preserved where possible; gaps are filled only from eligible overflow.
 */
export function reconcileDeliveryAllocations(brands: Brand[]): Brand[] {
  const eligibleMap: Record<string, number> = {};
  const reservedMap: Record<string, number> = {};
  const allocMap: Record<string, number> = {};
  let totalEligible = 0;
  let currentAllocSum = 0;

  for (const b of brands) {
    const count = Math.max(0, b.count || 0);
    if (!isBrandIncludedInDelivery(b)) {
      reservedMap[b.id] = 0;
      eligibleMap[b.id] = 0;
      allocMap[b.id] = 0;
      continue;
    }

    const reserved = Math.max(0, Math.min(count, b.reservedCount || 0));
    const eligible = Math.max(0, count - reserved);
    reservedMap[b.id] = reserved;
    eligibleMap[b.id] = eligible;
    totalEligible += eligible;

    const existing =
      typeof b.deliveryCount === "number" ? b.deliveryCount : eligible;
    const clamped = Math.max(0, Math.min(eligible, existing));
    allocMap[b.id] = clamped;
    currentAllocSum += clamped;
  }

  // Case 1: Total eligible stock <= 200 -> every eligible bottle joins delivery
  if (totalEligible <= TARGET_DELIVERY_COUNT) {
    return brands.map((b) => {
      if (!isBrandIncludedInDelivery(b)) {
        return {
          ...b,
          deliveryCount: 0,
          reservedCount: undefined,
        };
      }
      const reserved = reservedMap[b.id];
      return {
        ...b,
        deliveryCount: eligibleMap[b.id],
        reservedCount: reserved > 0 ? reserved : undefined,
      };
    });
  }

  // Case 2: Total eligible stock > 200 -> delivery sum must equal EXACTLY 200
  if (currentAllocSum < TARGET_DELIVERY_COUNT) {
    let deficit = TARGET_DELIVERY_COUNT - currentAllocSum;
    const candidates = [...brands]
      .filter((b) => isBrandIncludedInDelivery(b))
      .sort((a, b) => {
        const availA = eligibleMap[a.id] - allocMap[a.id];
        const availB = eligibleMap[b.id] - allocMap[b.id];
        return availB - availA;
      });

    for (const b of candidates) {
      if (deficit <= 0) break;
      const available = eligibleMap[b.id] - allocMap[b.id];
      if (available > 0) {
        const take = Math.min(available, deficit);
        allocMap[b.id] += take;
        deficit -= take;
      }
    }
  }

  if (currentAllocSum > TARGET_DELIVERY_COUNT) {
    let surplus = currentAllocSum - TARGET_DELIVERY_COUNT;
    const candidates = [...brands]
      .filter((b) => isBrandIncludedInDelivery(b))
      .sort((a, b) => allocMap[b.id] - allocMap[a.id]);

    for (const b of candidates) {
      if (surplus <= 0) break;
      const current = allocMap[b.id];
      if (current > 0) {
        const remove = Math.min(current, surplus);
        allocMap[b.id] -= remove;
        surplus -= remove;
      }
    }
  }

  return brands.map((b) => {
    if (!isBrandIncludedInDelivery(b)) {
      return {
        ...b,
        deliveryCount: 0,
        reservedCount: undefined,
      };
    }
    const reserved = reservedMap[b.id];
    return {
      ...b,
      deliveryCount: allocMap[b.id] ?? 0,
      reservedCount: reserved > 0 ? reserved : undefined,
    };
  });
}

/**
 * Handles +1 or -1 delta for a specific brand respecting includeInDelivery and reservedCount.
 */
export function applyStockDelta(
  brands: Brand[],
  brandId: string,
  delta: number
): Brand[] {
  const brandIndex = brands.findIndex((b) => b.id === brandId);
  if (brandIndex === -1) return brands;

  const currentBrand = brands[brandIndex];
  const oldCount = Math.max(0, currentBrand.count || 0);
  const newCount = Math.max(0, oldCount + delta);
  if (newCount === oldCount) return brands;

  const currentTotalDelivery = getTotalDeliveryCount(brands);

  const updatedBrands = brands.map((b) => {
    if (b.id !== brandId) return { ...b };

    if (!isBrandIncludedInDelivery(b)) {
      return {
        ...b,
        count: newCount,
        deliveryCount: 0,
        reservedCount: undefined,
      };
    }

    const reserved = getBrandReservedCount(b);
    const nextReserved = Math.min(reserved, newCount);
    const eligible = Math.max(0, newCount - nextReserved);
    const oldDelivery = Math.max(0, b.deliveryCount || 0);

    let nextDelivery = oldDelivery;
    if (delta > 0) {
      const room = Math.max(0, TARGET_DELIVERY_COUNT - currentTotalDelivery);
      nextDelivery = Math.min(eligible, oldDelivery + Math.min(delta, room));
    } else {
      const removed = oldCount - newCount;
      if (currentTotalDelivery >= TARGET_DELIVERY_COUNT && eligible >= oldDelivery) {
        nextDelivery = oldDelivery;
      } else {
        nextDelivery = Math.max(0, Math.min(eligible, oldDelivery - removed));
      }
    }

    return {
      ...b,
      count: newCount,
      deliveryCount: nextDelivery,
      reservedCount: nextReserved > 0 ? nextReserved : undefined,
    };
  });

  return reconcileDeliveryAllocations(updatedBrands);
}

/**
 * Toggles whether a brand participates in the 200-bottle delivery quota.
 * When enabling (false -> true), all bottles currently on that card immediately
 * join the 200-bottle delivery group up to the remaining available quota.
 */
export function toggleBrandDeliveryInclusion(
  brands: Brand[],
  brandId: string,
  include: boolean
): Brand[] {
  const otherDeliverySum = brands.reduce(
    (sum, item) => (item.id === brandId ? sum : sum + (item.deliveryCount || 0)),
    0
  );
  const room = Math.max(0, TARGET_DELIVERY_COUNT - otherDeliverySum);

  const updated = brands.map((b) => {
    if (b.id !== brandId) return { ...b };
    if (!include) {
      return {
        ...b,
        includeInDelivery: false,
        deliveryCount: 0,
        reservedCount: undefined,
      };
    }
    const count = Math.max(0, b.count || 0);
    return {
      ...b,
      includeInDelivery: true,
      deliveryCount: Math.min(count, room),
      reservedCount: undefined,
    };
  });

  return reconcileDeliveryAllocations(updated);
}

/**
 * Computes delivery fields when creating a new brand so initial bottles
 * do not displace existing allocations if the 200 quota already has partial/full items.
 */
export function createBrandWithQuota(
  existingBrands: Brand[],
  newBrandBase: Omit<Brand, "deliveryCount" | "reservedCount">
): Brand[] {
  const count = Math.max(0, newBrandBase.count || 0);
  const included = newBrandBase.includeInDelivery !== false;
  const currentTotalDelivery = getTotalDeliveryCount(existingBrands);
  const room = Math.max(0, TARGET_DELIVERY_COUNT - currentTotalDelivery);

  const newBrand: Brand = {
    ...newBrandBase,
    count,
    includeInDelivery: included,
    deliveryCount: included ? Math.min(count, room) : 0,
    reservedCount: undefined,
  };

  return reconcileDeliveryAllocations([...existingBrands, newBrand]);
}

/**
 * Deducts only the current 200-bottle delivery allocations while preserving
 * excluded and reserved bottles.
 */
export function applyDeliveryCompletion(brands: Brand[]): Brand[] {
  if (getTotalDeliveryCount(brands) < TARGET_DELIVERY_COUNT) {
    return brands;
  }

  const afterDelivery = brands.map((b) => {
    const delivered = Math.max(0, b.deliveryCount || 0);
    const nextCount = Math.max(0, (b.count || 0) - delivered);

    if (!isBrandIncludedInDelivery(b)) {
      return {
        ...b,
        count: nextCount,
        deliveryCount: 0,
        reservedCount: undefined,
      };
    }

    const reserved = Math.min(nextCount, Math.max(0, b.reservedCount || 0));
    const nextEligible = Math.max(0, nextCount - reserved);

    return {
      ...b,
      count: nextCount,
      deliveryCount: nextEligible,
      reservedCount: reserved > 0 ? reserved : undefined,
    };
  });

  return reconcileDeliveryAllocations(afterDelivery);
}
