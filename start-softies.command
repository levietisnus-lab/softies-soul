#!/bin/bash
cd "$(dirname "$0")"
PORT=3030
URL="http://localhost:${PORT}"

if curl -sf --max-time 2 "${URL}/" >/dev/null 2>&1; then
  echo "✨ softies.soul đang hoạt động tại ${URL} — đang mở trình duyệt..."
  open "${URL}"
  exit 0
fi

# Dọn tiến trình cũ bị treo trên cổng này (nếu có)
OLD_PID=$(lsof -tiTCP:${PORT} -sTCP:LISTEN 2>/dev/null)
if [ -n "$OLD_PID" ]; then
  kill -9 $OLD_PID 2>/dev/null || true
  sleep 0.5
fi

echo "✨ Đang khởi chạy website softies.soul tại ${URL} ..."
(sleep 1 && open "${URL}") &
python3 server.py "${PORT}"
