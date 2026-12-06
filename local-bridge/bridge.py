#!/usr/bin/env python3
"""
Şişe Takip - Yerel Ağ Python Köprü Sunucusu
-------------------------------------------
Aynı Wi-Fi ağındaki telefonlardan gelen +1/-1 ve yeni marka ekleme
komutlarını yakalar; bilgisayarda açık olan Şişe Takip (Vercel veya yerel)
web sayfasına anında iletir ve güncel stok durumunu telefona yansıtır.

Sıfır harici bağımlılık (yalnızca Python 3 standart kütüphanesi).
"""

from __future__ import annotations

import argparse
from collections import deque
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import socket
import threading
import time
from typing import Any
from urllib.parse import parse_qs, urlparse

DEFAULT_PORT = 8765
PC_LEADER_LEASE_SEC = 10.0
PC_CONNECTED_TTL_SEC = 25.0
MAX_PENDING_COMMANDS = 1000
MAX_SEEN_COMMAND_IDS = 500
MAX_POLL_TIMEOUT_SEC = 25.0

BASE_DIR = Path(__file__).resolve().parent
MOBILE_DIR = BASE_DIR / "mobile"

STATIC_ROUTES: dict[str, tuple[str, str]] = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json; charset=utf-8"),
    "/sw.js": ("sw.js", "application/javascript; charset=utf-8"),
    "/icon.svg": ("icon.svg", "image/svg+xml"),
    "/icon-192.png": ("icon-192.png", "image/png"),
    "/icon-512.png": ("icon-512.png", "image/png"),
}


def detect_lan_ips() -> list[str]:
    """Detects local network IPv4 addresses sorted with private LAN IPs first."""
    candidates: list[str] = []

    def add_ip(ip: str) -> None:
        if not ip or ip.startswith("127.") or ip == "0.0.0.0":
            return
        if ip not in candidates:
            candidates.append(ip)

    # Probe preferred outbound interface via UDP socket (no actual packet sent)
    for target in (("8.8.8.8", 80), ("192.168.1.1", 80), ("10.0.0.1", 80)):
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.settimeout(0.2)
            sock.connect(target)
            add_ip(sock.getsockname()[0])
        except OSError:
            pass
        finally:
            if sock is not None:
                try:
                    sock.close()
                except OSError:
                    pass

    # Fallback / additional interfaces from hostname resolution
    try:
        hostname = socket.gethostname()
        _, _, ip_list = socket.gethostbyname_ex(hostname)
        for ip in ip_list:
            add_ip(ip)
    except OSError:
        pass

    def priority_key(ip: str) -> tuple[int, str]:
        if ip.startswith("192.168."):
            return (0, ip)
        if ip.startswith("10."):
            return (1, ip)
        if ip.startswith("172."):
            parts = ip.split(".")
            if len(parts) > 1 and parts[1].isdigit() and 16 <= int(parts[1]) <= 31:
                return (2, ip)
        if ip.startswith("169.254."):
            return (4, ip)
        return (3, ip)

    candidates.sort(key=priority_key)
    return candidates


class BridgeState:
    """Thread-safe shared state and command queue for PC <-> Mobile sync."""

    def __init__(self, port: int) -> None:
        self.port = port
        self.lock = threading.Lock()
        self.state_cond = threading.Condition(self.lock)
        self.cmd_cond = threading.Condition(self.lock)
        self.shutdown_event = threading.Event()

        self.lan_ips = detect_lan_ips()
        self.lan_url = (
            f"http://{self.lan_ips[0]}:{self.port}"
            if self.lan_ips
            else f"http://127.0.0.1:{self.port}"
        )

        # PC leader tracking
        self.active_pc_id: str | None = None
        self.active_pc_last_seen: float = 0.0
        self.pc_last_seen: float = 0.0

        # Command queue
        self.next_seq: int = 1
        self.pending_commands: list[dict[str, Any]] = []
        self.seen_ids_order: deque[str] = deque()
        self.seen_ids_set: set[str] = set()

        # Latest PC state snapshot
        self.state_version: int = 0
        self.last_acked_seq: int = 0
        self.brands: list[dict[str, Any]] = []
        self.total_count: int = 0
        self.state_updated_at: float = 0.0

    def _refresh_lan_info(self) -> None:
        ips = detect_lan_ips()
        if ips:
            self.lan_ips = ips
            self.lan_url = f"http://{ips[0]}:{self.port}"

    def _is_pc_connected_locked(self, now: float) -> bool:
        return self.pc_last_seen > 0 and (now - self.pc_last_seen) <= PC_CONNECTED_TTL_SEC

    def _touch_pc_leader_locked(self, pc_id: str, now: float, force: bool = False) -> bool:
        if not pc_id:
            return False
        self.pc_last_seen = now
        lease_expired = (
            self.active_pc_id is None
            or (now - self.active_pc_last_seen) > PC_LEADER_LEASE_SEC
        )
        if force or lease_expired or self.active_pc_id == pc_id:
            self.active_pc_id = pc_id
            self.active_pc_last_seen = now
            return True
        return False

    def get_health(self) -> dict[str, Any]:
        with self.lock:
            now = time.time()
            self._refresh_lan_info()
            return {
                "ok": True,
                "lanUrl": self.lan_url,
                "lanIps": self.lan_ips,
                "port": self.port,
                "pcConnected": self._is_pc_connected_locked(now),
                "pendingCount": len(self.pending_commands),
                "stateVersion": self.state_version,
            }

    def sync_state(self, payload: dict[str, Any]) -> dict[str, Any]:
        pc_id = str(payload.get("pcId") or "").strip()
        if not pc_id:
            raise ValueError("pcId zorunludur.")

        brands = payload.get("brands")
        if not isinstance(brands, list):
            raise ValueError("brands listesi zorunludur.")

        total_count = int(payload.get("totalCount") or 0)
        ack_seq_raw = payload.get("ackSeq")
        ack_seq = int(ack_seq_raw) if ack_seq_raw is not None else None
        force = bool(payload.get("force", False))

        with self.lock:
            now = time.time()
            was_connected = self._is_pc_connected_locked(now)
            is_leader = self._touch_pc_leader_locked(pc_id, now, force=force)

            if is_leader and ack_seq is not None and ack_seq > 0:
                if ack_seq > self.last_acked_seq:
                    self.last_acked_seq = ack_seq
                self.pending_commands = [
                    cmd for cmd in self.pending_commands if cmd["seq"] > ack_seq
                ]

            if is_leader:
                self.brands = brands
                self.total_count = total_count
                self.state_updated_at = now
                self.state_version += 1
                self.state_cond.notify_all()
            elif not was_connected:
                self.state_cond.notify_all()

            if not was_connected:
                ts = time.strftime("%H:%M:%S")
                print(f"[{ts}] PC tarayıcısı bağlandı ({len(brands)} marka, {total_count} şişe).", flush=True)

            return {
                "ok": True,
                "isLeader": is_leader,
                "stateVersion": self.state_version,
                "lanUrl": self.lan_url,
                "lanIps": self.lan_ips,
                "pendingCount": len(self.pending_commands),
            }

    def enqueue_command(self, payload: dict[str, Any]) -> tuple[dict[str, Any], bool]:
        cmd_id = str(payload.get("id") or "").strip()
        cmd_type = str(payload.get("type") or "").strip()
        if not cmd_id:
            raise ValueError("Komut id zorunludur.")
        if cmd_type not in ("delta", "add_brand", "toggle_delivery", "toggle_material"):
            raise ValueError("Geçersiz komut tipi.")

        cmd: dict[str, Any] = {
            "id": cmd_id,
            "type": cmd_type,
            "createdAt": time.time(),
        }

        if cmd_type == "delta":
            brand_id = str(payload.get("brandId") or "").strip()
            brand_name = str(payload.get("brandName") or "").strip()
            if not brand_id:
                raise ValueError("brandId zorunludur.")
            try:
                delta = int(payload.get("delta"))
            except (TypeError, ValueError) as exc:
                raise ValueError("Geçerli bir delta değeri girin.") from exc
            if delta == 0 or delta < -100 or delta > 100:
                raise ValueError("delta -100 ile 100 arasında sıfırdan farklı bir sayı olmalıdır.")
            cmd["brandId"] = brand_id
            cmd["brandName"] = brand_name
            cmd["delta"] = delta
        elif cmd_type == "toggle_delivery":
            brand_id = str(payload.get("brandId") or "").strip()
            brand_name = str(payload.get("brandName") or "").strip()
            if not brand_id:
                raise ValueError("brandId zorunludur.")
            cmd["brandId"] = brand_id
            cmd["brandName"] = brand_name
            cmd["includeInDelivery"] = bool(payload.get("includeInDelivery", True))
        elif cmd_type == "toggle_material":
            brand_id = str(payload.get("brandId") or "").strip()
            brand_name = str(payload.get("brandName") or "").strip()
            if not brand_id:
                raise ValueError("brandId zorunludur.")
            raw_mat = str(payload.get("material") or "glass").strip().lower()
            cmd["brandId"] = brand_id
            cmd["brandName"] = brand_name
            cmd["material"] = "plastic" if raw_mat == "plastic" else "glass"
        else:
            name = " ".join(str(payload.get("name") or "").strip().split())
            if not name:
                raise ValueError("Marka adı boş olamaz.")
            try:
                initial_count = max(0, int(payload.get("initialCount") or 0))
            except (TypeError, ValueError) as exc:
                raise ValueError("Geçerli bir başlangıç adedi girin.") from exc
            cmd["name"] = name
            cmd["initialCount"] = initial_count
            raw_material = str(payload.get("material") or "glass").strip().lower()
            cmd["material"] = "plastic" if raw_material == "plastic" else "glass"
            cmd["includeInDelivery"] = bool(payload.get("includeInDelivery", True))

        with self.lock:
            if cmd_id in self.seen_ids_set:
                return (
                    {
                        "ok": True,
                        "duplicate": True,
                        "seq": self.next_seq - 1,
                        "pcConnected": self._is_pc_connected_locked(time.time()),
                        "pendingCount": len(self.pending_commands),
                    },
                    True,
                )

            seq = self.next_seq
            self.next_seq += 1
            cmd["seq"] = seq

            if len(self.seen_ids_order) >= MAX_SEEN_COMMAND_IDS:
                oldest = self.seen_ids_order.popleft()
                self.seen_ids_set.discard(oldest)
            self.seen_ids_order.append(cmd_id)
            self.seen_ids_set.add(cmd_id)

            self.pending_commands.append(cmd)
            if len(self.pending_commands) > MAX_PENDING_COMMANDS:
                self.pending_commands = self.pending_commands[-MAX_PENDING_COMMANDS:]

            self.cmd_cond.notify_all()
            pc_connected = self._is_pc_connected_locked(time.time())
            pending_count = len(self.pending_commands)

        ts = time.strftime("%H:%M:%S")
        if cmd_type == "delta":
            label = cmd.get("brandName") or cmd["brandId"]
            sign = f"+{cmd['delta']}" if cmd["delta"] > 0 else str(cmd["delta"])
            print(f"[{ts}] Mobil -> {label} ({sign})", flush=True)
        elif cmd_type == "toggle_delivery":
            label = cmd.get("brandName") or cmd["brandId"]
            mode = "200'e Dahil Et" if cmd["includeInDelivery"] else "Hariç Tut"
            print(f"[{ts}] Mobil -> {label} ({mode})", flush=True)
        elif cmd_type == "toggle_material":
            label = cmd.get("brandName") or cmd["brandId"]
            mat_label = "Pet" if cmd["material"] == "plastic" else "Cam"
            print(f"[{ts}] Mobil -> {label} (Tür: {mat_label})", flush=True)
        else:
            print(
                f"[{ts}] Mobil -> Yeni Marka: {cmd['name']} ({cmd['initialCount']} adet)",
                flush=True,
            )

        return (
            {
                "ok": True,
                "duplicate": False,
                "seq": seq,
                "pcConnected": pc_connected,
                "pendingCount": pending_count,
            },
            False,
        )

    def poll_commands(self, pc_id: str, after: int, timeout: float) -> dict[str, Any]:
        timeout = max(0.0, min(timeout, MAX_POLL_TIMEOUT_SEC))
        deadline = time.monotonic() + timeout

        with self.cmd_cond:
            while not self.shutdown_event.is_set():
                now = time.time()
                is_leader = self._touch_pc_leader_locked(pc_id, now, force=False)
                if not is_leader:
                    return {
                        "ok": True,
                        "isLeader": False,
                        "commands": [],
                        "lanUrl": self.lan_url,
                        "lanIps": self.lan_ips,
                    }

                matched = [cmd for cmd in self.pending_commands if cmd["seq"] > after]
                if matched:
                    return {
                        "ok": True,
                        "isLeader": True,
                        "commands": matched,
                        "lanUrl": self.lan_url,
                        "lanIps": self.lan_ips,
                    }

                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return {
                        "ok": True,
                        "isLeader": True,
                        "commands": [],
                        "lanUrl": self.lan_url,
                        "lanIps": self.lan_ips,
                    }

                self.cmd_cond.wait(timeout=min(remaining, 1.0))

        return {
            "ok": True,
            "isLeader": True,
            "commands": [],
            "lanUrl": self.lan_url,
            "lanIps": self.lan_ips,
        }

    def poll_state(self, version: int, timeout: float) -> dict[str, Any]:
        timeout = max(0.0, min(timeout, MAX_POLL_TIMEOUT_SEC))
        deadline = time.monotonic() + timeout

        with self.state_cond:
            while not self.shutdown_event.is_set():
                now = time.time()
                if self.state_version != version:
                    return {
                        "ok": True,
                        "version": self.state_version,
                        "ackedSeq": self.last_acked_seq,
                        "pcConnected": self._is_pc_connected_locked(now),
                        "brands": self.brands,
                        "totalCount": self.total_count,
                        "updatedAt": self.state_updated_at,
                        "pendingCount": len(self.pending_commands),
                    }

                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return {
                        "ok": True,
                        "version": self.state_version,
                        "ackedSeq": self.last_acked_seq,
                        "pcConnected": self._is_pc_connected_locked(now),
                        "brands": self.brands,
                        "totalCount": self.total_count,
                        "updatedAt": self.state_updated_at,
                        "pendingCount": len(self.pending_commands),
                    }

                self.state_cond.wait(timeout=min(remaining, 1.0))

        return {
            "ok": True,
            "version": self.state_version,
            "pcConnected": False,
            "brands": self.brands,
            "totalCount": self.total_count,
            "updatedAt": self.state_updated_at,
            "pendingCount": len(self.pending_commands),
        }

    def notify_shutdown(self) -> None:
        self.shutdown_event.set()
        with self.lock:
            self.cmd_cond.notify_all()
            self.state_cond.notify_all()


class BridgeHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, server_address: tuple[str, int], RequestHandlerClass: type[BaseHTTPRequestHandler], state: BridgeState):
        self.state = state
        super().__init__(server_address, RequestHandlerClass)


class BridgeRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Suppress noisy per-request HTTP logs; meaningful events are logged cleanly.
        return

    @property
    def bridge_state(self) -> BridgeState:
        return self.server.state  # type: ignore[attr-defined]

    def _send_cors_headers(self) -> None:
        origin = self.headers.get("Origin")
        self.send_header("Access-Control-Allow-Origin", origin if origin else "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Cache-Control")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")

    def _send_json(self, status: int, data: dict[str, Any]) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_static(self, filename: str, content_type: str) -> None:
        file_path = MOBILE_DIR / filename
        if not file_path.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Dosya bulunamadı."})
            return
        data = file_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self._send_cors_headers()
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-cache" if filename in ("index.html", "sw.js") else "public, max-age=3600")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self) -> dict[str, Any]:
        length_str = self.headers.get("Content-Length")
        if not length_str:
            return {}
        length = int(length_str)
        if length <= 0 or length > 2 * 1024 * 1024:
            raise ValueError("Geçersiz içerik boyutu.")
        raw = self.rfile.read(length)
        parsed = json.loads(raw.decode("utf-8"))
        if not isinstance(parsed, dict):
            raise ValueError("JSON nesnesi bekleniyordu.")
        return parsed

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path in STATIC_ROUTES:
            filename, content_type = STATIC_ROUTES[path]
            self._send_static(filename, content_type)
            return

        if path == "/api/health":
            self._send_json(HTTPStatus.OK, self.bridge_state.get_health())
            return

        if path == "/api/commands/poll":
            qs = parse_qs(parsed.query)
            pc_id = (qs.get("pcId") or [""])[0].strip()
            if not pc_id:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": "pcId zorunludur."})
                return
            try:
                after = int((qs.get("after") or ["0"])[0])
            except ValueError:
                after = 0
            try:
                timeout = float((qs.get("timeout") or ["15"])[0])
            except ValueError:
                timeout = 15.0

            result = self.bridge_state.poll_commands(pc_id=pc_id, after=after, timeout=timeout)
            self._send_json(HTTPStatus.OK, result)
            return

        if path == "/api/state/poll":
            qs = parse_qs(parsed.query)
            try:
                version = int((qs.get("version") or ["-1"])[0])
            except ValueError:
                version = -1
            try:
                timeout = float((qs.get("timeout") or ["15"])[0])
            except ValueError:
                timeout = 15.0

            result = self.bridge_state.poll_state(version=version, timeout=timeout)
            self._send_json(HTTPStatus.OK, result)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Endpoint bulunamadı."})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            payload = self._read_json_body()
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            return

        if path == "/api/sync-state":
            try:
                result = self.bridge_state.sync_state(payload)
                self._send_json(HTTPStatus.OK, result)
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            return

        if path == "/api/command":
            try:
                result, _ = self.bridge_state.enqueue_command(payload)
                self._send_json(HTTPStatus.OK, result)
            except ValueError as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "error": str(exc)})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"ok": False, "error": "Endpoint bulunamadı."})


def main() -> None:
    parser = argparse.ArgumentParser(description="Şişe Takip Yerel Ağ Python Köprü Sunucusu")
    parser.add_argument("--host", default="0.0.0.0", help="Dinlenecek IP (varsayılan: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Port (varsayılan: {DEFAULT_PORT})")
    args = parser.parse_args()

    state = BridgeState(port=args.port)
    server = BridgeHTTPServer((args.host, args.port), BridgeRequestHandler, state)

    print("=" * 60, flush=True)
    print("  Şişe Takip - Yerel Ağ Python Köprüsü Başlatıldı", flush=True)
    print("=" * 60, flush=True)
    print(f"  Mobil Adres (Telefon) : {state.lan_url}", flush=True)
    if len(state.lan_ips) > 1:
        others = ", ".join(f"http://{ip}:{args.port}" for ip in state.lan_ips[1:])
        print(f"  Alternatif IP'ler     : {others}", flush=True)
    print(f"  PC Köprü Adresi       : http://127.0.0.1:{args.port}", flush=True)
    print("-" * 60, flush=True)
    print("  1. PC'de Şişe Takip (Vercel) sayfasını açın.", flush=True)
    print("  2. 'Mobil Bağlantı' butonuna tıklayıp QR kodu telefonla okutun.", flush=True)
    print("  Not: Windows Güvenlik Duvarı sorarsa 'Özel Ağlar'a izin verin.", flush=True)
    print("  Kapatmak için Ctrl+C tuşlarına basın.", flush=True)
    print("=" * 60, flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nKöprü kapatılıyor...", flush=True)
    finally:
        state.notify_shutdown()
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
