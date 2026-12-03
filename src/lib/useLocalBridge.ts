"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Brand } from "@/types";
import {
  BridgeActivity,
  BridgeCommand,
  BridgeStatus,
  DEFAULT_BRIDGE_URL,
  getStoredBridgeEnabled,
  getStoredBridgeUrl,
  normalizeBridgeUrl,
  saveStoredBridgeEnabled,
  saveStoredBridgeUrl,
} from "./bridge";

export interface ApplyBridgeCommandsResult {
  brands: Brand[];
  totalCount: number;
  activities: BridgeActivity[];
}

interface UseLocalBridgeOptions {
  brands: Brand[];
  totalCount: number;
  isMounted: boolean;
  onApplyCommands: (commands: BridgeCommand[]) => ApplyBridgeCommandsResult;
}

export function useLocalBridge({
  brands,
  totalCount,
  isMounted,
  onApplyCommands,
}: UseLocalBridgeOptions) {
  const [enabled, setEnabledState] = useState<boolean>(true);
  const [bridgeUrl, setBridgeUrlState] = useState<string>(DEFAULT_BRIDGE_URL);
  const [status, setStatus] = useState<BridgeStatus>("disabled");
  const [lanUrl, setLanUrl] = useState<string>("");
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [receivedCount, setReceivedCount] = useState<number>(0);
  const [recentActivities, setRecentActivities] = useState<BridgeActivity[]>([]);
  const [reconnectTick, setReconnectTick] = useState<number>(0);

  const pcIdRef = useRef<string>("");
  if (!pcIdRef.current) {
    pcIdRef.current =
      "pc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  const processedIdsRef = useRef<Set<string>>(new Set());
  const lastAckedSeqRef = useRef<number>(0);
  const forceNextSyncRef = useRef<boolean>(false);

  // Latest state refs to avoid tearing down long-poll loop when brands change
  const brandsRef = useRef<Brand[]>(brands);
  const totalCountRef = useRef<number>(totalCount);
  const onApplyRef = useRef(onApplyCommands);

  brandsRef.current = brands;
  totalCountRef.current = totalCount;
  onApplyRef.current = onApplyCommands;

  // Load persisted bridge preferences after mount
  useEffect(() => {
    setEnabledState(getStoredBridgeEnabled());
    setBridgeUrlState(getStoredBridgeUrl());
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    saveStoredBridgeEnabled(next);
    if (!next) {
      setStatus("disabled");
    }
  }, []);

  const setBridgeUrl = useCallback((next: string) => {
    const normalized = normalizeBridgeUrl(next);
    setBridgeUrlState(normalized);
    saveStoredBridgeUrl(normalized);
    setReconnectTick((t) => t + 1);
  }, []);

  const forceReconnect = useCallback(() => {
    forceNextSyncRef.current = true;
    setReconnectTick((t) => t + 1);
  }, []);

  const syncStateToBridge = useCallback(
    async (
      targetUrl: string,
      nextBrands: Brand[],
      nextTotal: number,
      ackSeq?: number,
      force = false,
      signal?: AbortSignal
    ) => {
      const res = await fetch(`${targetUrl}/api/sync-state`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pcId: pcIdRef.current,
          brands: nextBrands,
          totalCount: nextTotal,
          ackSeq,
          force,
        }),
        signal,
      });

      if (!res.ok) {
        throw new Error(`Sync HTTP ${res.status}`);
      }

      const data = await res.json();
      if (data.lanUrl) setLanUrl(data.lanUrl);
      if (Array.isArray(data.lanIps)) setLanIps(data.lanIps);
      return Boolean(data.isLeader);
    },
    []
  );

  // Main long-poll connection loop
  useEffect(() => {
    if (!isMounted) return;
    if (!enabled) {
      setStatus("disabled");
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const runLoop = async () => {
      setStatus("connecting");
      let firstSync = true;

      while (!cancelled && !controller.signal.aborted) {
        try {
          if (firstSync || forceNextSyncRef.current) {
            const force = forceNextSyncRef.current;
            forceNextSyncRef.current = false;
            const isLeader = await syncStateToBridge(
              bridgeUrl,
              brandsRef.current,
              totalCountRef.current,
              lastAckedSeqRef.current > 0 ? lastAckedSeqRef.current : undefined,
              force,
              controller.signal
            );
            if (cancelled) return;
            firstSync = false;
            setStatus(isLeader ? "connected" : "standby");
          }

          const pollUrl = `${bridgeUrl}/api/commands/poll?pcId=${encodeURIComponent(
            pcIdRef.current
          )}&after=${lastAckedSeqRef.current}&timeout=15`;

          const res = await fetch(pollUrl, {
            cache: "no-store",
            signal: controller.signal,
          });
          if (!res.ok) {
            throw new Error(`Poll HTTP ${res.status}`);
          }

          const data = await res.json();
          if (cancelled) return;

          if (data.lanUrl) setLanUrl(data.lanUrl);
          if (Array.isArray(data.lanIps)) setLanIps(data.lanIps);

          if (!data.isLeader) {
            setStatus("standby");
            await new Promise((r) => setTimeout(r, 2500));
            continue;
          }

          setStatus("connected");

          const incoming: BridgeCommand[] = Array.isArray(data.commands)
            ? data.commands
            : [];

          if (incoming.length > 0) {
            const unseen = incoming.filter((cmd) => {
              if (processedIdsRef.current.has(cmd.id)) return false;
              processedIdsRef.current.add(cmd.id);
              return true;
            });

            if (processedIdsRef.current.size > 1000) {
              const recent = Array.from(processedIdsRef.current).slice(-500);
              processedIdsRef.current = new Set(recent);
            }

            const maxSeq = incoming.reduce(
              (max, cmd) => Math.max(max, Number(cmd.seq) || 0),
              lastAckedSeqRef.current
            );

            let nextBrands = brandsRef.current;
            let nextTotal = totalCountRef.current;

            if (unseen.length > 0) {
              const applied = onApplyRef.current(unseen);
              nextBrands = applied.brands;
              nextTotal = applied.totalCount;
              brandsRef.current = nextBrands;
              totalCountRef.current = nextTotal;

              if (applied.activities.length > 0) {
                setReceivedCount((c) => c + applied.activities.length);
                setRecentActivities((prev) =>
                  [...applied.activities.reverse(), ...prev].slice(0, 5)
                );
              }
            }

            lastAckedSeqRef.current = maxSeq;

            await syncStateToBridge(
              bridgeUrl,
              nextBrands,
              nextTotal,
              maxSeq,
              false,
              controller.signal
            );
          }
        } catch (err) {
          if (cancelled || controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setStatus("disconnected");
          firstSync = true;
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    };

    runLoop();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isMounted, enabled, bridgeUrl, reconnectTick, syncStateToBridge]);

  // Push PC-side state changes (e.g. +, -, edit, delete, 200 delivery) immediately
  useEffect(() => {
    if (!isMounted || !enabled || status !== "connected") return;

    const controller = new AbortController();
    syncStateToBridge(
      bridgeUrl,
      brands,
      totalCount,
      lastAckedSeqRef.current > 0 ? lastAckedSeqRef.current : undefined,
      false,
      controller.signal
    ).catch(() => {
      // Main loop will handle connectivity recovery
    });

    return () => {
      controller.abort();
    };
  }, [brands, totalCount, isMounted, enabled, status, bridgeUrl, syncStateToBridge]);

  return {
    enabled,
    setEnabled,
    bridgeUrl,
    setBridgeUrl,
    status,
    lanUrl,
    lanIps,
    receivedCount,
    recentActivities,
    forceReconnect,
  };
}
