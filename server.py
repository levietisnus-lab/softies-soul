#!/usr/bin/env python3
"""
softies.soul — Local Dual-Stack Multi-Threaded Server + Inline CMS Persistence API
Run: python3 server.py [port]
Endpoints:
  GET  /api/content       -> Read saved content/site-content.json
  POST /api/content       -> Save content/site-content.json atomically (+ backup)
  POST /api/upload-image  -> Save uploaded image (base64) into assets/custom/
"""
import base64
import http.server
import json
import os
import re
import shutil
import socket
import sys
import time

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 3030
ROOT = os.path.dirname(os.path.abspath(__file__))
CONTENT_DIR = os.path.join(ROOT, "content")
CONTENT_FILE = os.path.join(CONTENT_DIR, "site-content.json")
BACKUP_FILE = os.path.join(CONTENT_DIR, "site-content.backup.json")
CUSTOM_IMG_DIR = os.path.join(ROOT, "assets", "custom")


class SoftiesHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, format, *args):
        try:
            super().log_message(format, *args)
        except OSError:
            pass

    def end_headers(self):
        path = (self.path or "").split("?")[0].lower()
        if path.endswith((".jpg", ".jpeg", ".png", ".webp", ".ttf", ".otf", ".woff2")):
            self.send_header("Cache-Control", "public, max-age=86400")
        else:
            self.send_header("Cache-Control", "no-cache, must-revalidate")
        super().end_headers()

    def send_json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/content":
            if os.path.exists(CONTENT_FILE):
                try:
                    with open(CONTENT_FILE, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    self.send_json(200, {"exists": True, "data": data})
                except Exception as exc:
                    self.send_json(500, {"error": str(exc)})
            else:
                self.send_json(200, {"exists": False, "data": None})
            return

        if self.path.split("?")[0] == "/api/network-info":
            lan_ip = "127.0.0.1"
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                s.connect(("8.8.8.8", 80))
                lan_ip = s.getsockname()[0]
                s.close()
            except Exception:
                pass
            self.send_json(200, {
                "port": PORT,
                "lanIp": lan_ip,
                "lanUrl": f"http://{lan_ip}:{PORT}",
                "localUrl": f"http://localhost:{PORT}",
            })
            return
        super().do_GET()

    def do_POST(self):
        route = self.path.split("?")[0]
        length = int(self.headers.get("Content-Length", 0))
        if length > 25 * 1024 * 1024:
            self.send_json(413, {"error": "Payload quá lớn (tối đa 25MB)"})
            return

        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception:
            self.send_json(400, {"error": "JSON không hợp lệ"})
            return

        if route == "/api/content":
            try:
                os.makedirs(CONTENT_DIR, exist_ok=True)
                if os.path.exists(CONTENT_FILE):
                    shutil.copy2(CONTENT_FILE, BACKUP_FILE)
                tmp_path = CONTENT_FILE + ".tmp"
                with open(tmp_path, "w", encoding="utf-8") as f:
                    json.dump(payload, f, ensure_ascii=False, indent=2)
                os.replace(tmp_path, CONTENT_FILE)
                self.send_json(200, {"ok": True, "savedAt": int(time.time() * 1000)})
            except Exception as exc:
                self.send_json(500, {"error": str(exc)})
            return

        if route == "/api/upload-image":
            try:
                data_url = payload.get("dataUrl", "")
                filename = payload.get("filename", "image.jpg")
                m = re.match(r"^data:image/(png|jpeg|jpg|webp|gif);base64,(.+)$", data_url, re.DOTALL)
                if not m:
                    self.send_json(400, {"error": "Định dạng ảnh không hợp lệ"})
                    return
                ext = "jpg" if m.group(1) in ("jpeg", "jpg") else m.group(1)
                safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", os.path.splitext(filename)[0]).strip("-")[:40] or "photo"
                out_name = f"{safe_stem}-{int(time.time() * 1000)}.{ext}"
                os.makedirs(CUSTOM_IMG_DIR, exist_ok=True)
                out_path = os.path.join(CUSTOM_IMG_DIR, out_name)
                with open(out_path, "wb") as f:
                    f.write(base64.b64decode(m.group(2)))
                self.send_json(200, {"ok": True, "url": f"assets/custom/{out_name}"})
            except Exception as exc:
                self.send_json(500, {"error": str(exc)})
            return

        if route == "/api/content/reset":
            try:
                if os.path.exists(CONTENT_FILE):
                    shutil.copy2(CONTENT_FILE, BACKUP_FILE)
                    os.remove(CONTENT_FILE)
                self.send_json(200, {"ok": True})
            except Exception as exc:
                self.send_json(500, {"error": str(exc)})
            return

        self.send_json(404, {"error": "Not found"})

    def guess_type(self, path):
        if path.endswith(".js") or path.endswith(".mjs"):
            return "application/javascript; charset=utf-8"
        if path.endswith(".css"):
            return "text/css; charset=utf-8"
        if path.endswith(".ttf"):
            return "font/ttf"
        if path.endswith(".otf"):
            return "font/otf"
        if path.endswith(".woff2"):
            return "font/woff2"
        return super().guess_type(path)


class DualStackThreadingServer(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6
    allow_reuse_address = True
    daemon_threads = True

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


if __name__ == "__main__":
    try:
        httpd = DualStackThreadingServer(("::", PORT), SoftiesHandler)
    except OSError:
        class IPv4Server(http.server.ThreadingHTTPServer):
            allow_reuse_address = True
            daemon_threads = True

        httpd = IPv4Server(("127.0.0.1", PORT), SoftiesHandler)

    with httpd:
        print(f"✨ softies.soul đang chạy tại: http://localhost:{PORT}", flush=True)
        print(f"📁 Thư mục gốc: {ROOT}", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nĐã dừng máy chủ softies.soul.")
