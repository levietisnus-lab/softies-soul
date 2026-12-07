// softies.soul — Automatic Geolocation Map & Delivery Estimator (Leaflet + OSM Nominatim)
import { BRAND_INFO, formatVND } from './data.js';

const QUICK_LOCATIONS = {
  hcm: {
    label: 'Quận 1, TP.HCM',
    lat: 10.7769,
    lng: 106.7009,
    address: '88 Đồng Khởi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
  },
  hanoi: {
    label: 'Hoàn Kiếm, Hà Nội',
    lat: 21.0285,
    lng: 105.8542,
    address: '15 Phố Tràng Tiền, Quận Hoàn Kiếm, Hà Nội',
  },
  danang: {
    label: 'Hải Châu, Đà Nẵng',
    lat: 16.0678,
    lng: 108.2208,
    address: '120 Bạch Đằng, Quận Hải Châu, Đà Nẵng',
  },
  dalat: {
    label: 'TP. Đà Lạt',
    lat: 11.9404,
    lng: 108.4583,
    address: '24 Nguyễn Thị Minh Khai, Phường 1, TP. Đà Lạt, Lâm Đồng',
  },
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export class DeliveryMapController {
  constructor({ onLocationChange, onToast }) {
    this.onLocationChange = onLocationChange;
    this.onToast = onToast;
    this.map = null;
    this.marker = null;
    this.atelierMarker = null;
    this.currentCoords = { ...BRAND_INFO.atelierCoords };
    this.currentAddress = '';
    this.currentDistanceKm = 0;
    this.currentShippingFee = BRAND_INFO.baseShipFee;
    this.currentEta = 'Giao nhanh 2–4 giờ nội thành TP.HCM';
  }

  init() {
    const mapEl = document.getElementById('checkout-map');
    if (!mapEl) return;

    // Destroy previous instance if re-rendering checkout page
    if (this.map) {
      this.map.remove();
      this.map = null;
    }

    if (typeof window.L === 'undefined') {
      mapEl.innerHTML = `
        <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;background:var(--blue-50);color:var(--ink-soft);">
          <p style="font-weight:600;margin-bottom:6px;">Bản đồ tương tác đang ở chế độ ngoại tuyến</p>
          <p style="font-size:0.82rem;">Bạn vẫn có thể bấm "Định vị tự động" hoặc nhập địa chỉ giao hàng trực tiếp bên dưới.</p>
        </div>
      `;
      this.bindControls();
      return;
    }

    const L = window.L;
    this.map = L.map(mapEl, { zoomControl: true }).setView(
      [this.currentCoords.lat, this.currentCoords.lng],
      14
    );

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(this.map);

    // Custom soft pastel pin icons
    const deliveryIcon = L.divIcon({
      className: 'softies-map-pin',
      html: `<div style="width:36px;height:36px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:linear-gradient(135deg,#5ea5db,#dc7ca4);border:3px solid #fff;box-shadow:0 6px 16px rgba(42,62,84,0.3);display:flex;align-items:center;justify-content:center;"><span style="transform:rotate(45deg);color:#fff;font-size:14px;">♥</span></div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 36],
    });

    const atelierIcon = L.divIcon({
      className: 'softies-atelier-pin',
      html: `<div style="padding:4px 10px;border-radius:999px;background:#fff;border:2px solid #5ea5db;color:#2a3e54;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 4px 12px rgba(94,165,219,0.28);">☁ softies.soul Atelier</div>`,
      iconSize: [140, 26],
      iconAnchor: [70, 13],
    });

    this.atelierMarker = L.marker(
      [BRAND_INFO.atelierCoords.lat, BRAND_INFO.atelierCoords.lng],
      { icon: atelierIcon, interactive: false }
    ).addTo(this.map);

    this.marker = L.marker([this.currentCoords.lat, this.currentCoords.lng], {
      icon: deliveryIcon,
      draggable: true,
    }).addTo(this.map);

    this.marker.on('dragend', () => {
      const pos = this.marker.getLatLng();
      this.setPosition(pos.lat, pos.lng, true);
    });

    this.map.on('click', (e) => {
      this.setPosition(e.latlng.lat, e.latlng.lng, true);
    });

    setTimeout(() => this.map?.invalidateSize(), 250);
    this.bindControls();

    // Auto-attempt gentle location status update
    this.updateShippingMetrics(this.currentCoords.lat, this.currentCoords.lng);
  }

  bindControls() {
    document.getElementById('btn-auto-locate')?.addEventListener('click', () => {
      this.autoLocate();
    });

    document.getElementById('btn-map-search')?.addEventListener('click', () => {
      this.searchAddress();
    });

    document.getElementById('map-search-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.searchAddress();
      }
    });

    document.querySelectorAll('[data-quick-city]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const city = QUICK_LOCATIONS[btn.dataset.quickCity];
        if (!city) return;
        this.setPosition(city.lat, city.lng, false, city.address);
        this.onToast?.(`Đã ghim vị trí giao hàng tại ${city.label} 📍`);
      });
    });
  }

  autoLocate() {
    const statusEl = document.getElementById('map-status-text');
    const btn = document.getElementById('btn-auto-locate');

    if (!navigator.geolocation) {
      this.onToast?.('Trình duyệt không hỗ trợ định vị GPS. Bạn hãy chọn trực tiếp trên bản đồ nhé!');
      return;
    }

    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Đang tìm vị trí của bạn qua GPS...';

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (btn) btn.disabled = false;
        const { latitude, longitude } = pos.coords;
        await this.setPosition(latitude, longitude, true);
        this.onToast?.('Đã tự động định vị địa chỉ giao hàng của bạn! ✨');
      },
      (err) => {
        if (btn) btn.disabled = false;
        console.warn('Geolocation declined/failed:', err);
        if (statusEl) {
          statusEl.textContent =
            'Chưa thể lấy GPS tự động — bạn có thể bấm trực tiếp lên bản đồ hoặc chọn nhanh khu vực bên dưới.';
        }
        this.onToast?.('Vui lòng cho phép quyền Vị trí trên trình duyệt hoặc chạm lên bản đồ để ghim địa chỉ 📍');
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
    );
  }

  async searchAddress() {
    const query = document.getElementById('map-search-input')?.value?.trim();
    if (!query) return;

    const statusEl = document.getElementById('map-status-text');
    if (statusEl) statusEl.textContent = `Đang tìm "${query}" trên bản đồ...`;

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query)}`;
      const res = await fetch(url);
      const list = await res.json();
      if (list && list.length > 0) {
        const item = list[0];
        this.setPosition(parseFloat(item.lat), parseFloat(item.lon), false, item.display_name);
        this.onToast?.('Đã tìm thấy và ghim địa chỉ trên bản đồ! 📍');
      } else {
        if (statusEl) statusEl.textContent = 'Không tìm thấy địa chỉ chính xác — bạn hãy kéo ghim trên bản đồ nhé.';
        this.onToast?.('Không tìm thấy địa chỉ này, thử nhập tên đường + quận/thành phố nhé!');
      }
    } catch {
      if (statusEl) statusEl.textContent = 'Không kết nối được dịch vụ tìm địa chỉ, hãy nhập tay vào ô địa chỉ bên dưới.';
    }
  }

  async setPosition(lat, lng, shouldReverseGeocode = true, presetAddress = null) {
    this.currentCoords = { lat, lng };
    if (this.map && this.marker) {
      this.marker.setLatLng([lat, lng]);
      this.map.flyTo([lat, lng], 15, { duration: 0.9 });
    }

    this.updateShippingMetrics(lat, lng);

    if (presetAddress) {
      this.applyAddressToForm(presetAddress);
      return;
    }

    if (shouldReverseGeocode) {
      const statusEl = document.getElementById('map-status-text');
      if (statusEl) statusEl.textContent = 'Đang dịch tọa độ thành địa chỉ giao hàng...';
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&accept-language=vi&lat=${lat}&lon=${lng}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data?.display_name) {
          this.applyAddressToForm(data.display_name, data.address);
        } else {
          this.applyAddressToForm(`Tọa độ ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
        }
      } catch {
        this.applyAddressToForm(`Tọa độ ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      }
    }
  }

  applyAddressToForm(fullAddress, addressParts = null) {
    this.currentAddress = fullAddress;
    const addrInput = document.getElementById('checkout-address');
    const cityInput = document.getElementById('checkout-city');
    if (addrInput) addrInput.value = fullAddress;

    if (cityInput && addressParts) {
      const city =
        addressParts.city ||
        addressParts.state ||
        addressParts.province ||
        addressParts.county ||
        '';
      if (city) cityInput.value = city;
    } else if (cityInput && fullAddress.includes(',')) {
      const parts = fullAddress.split(',').map((s) => s.trim());
      cityInput.value = parts[parts.length - 1] === 'Việt Nam' ? parts[parts.length - 2] || '' : parts[parts.length - 1];
    }

    const statusEl = document.getElementById('map-status-text');
    if (statusEl) {
      statusEl.innerHTML = `<strong>📍 Đã ghim:</strong> ${fullAddress}`;
    }

    this.onLocationChange?.({
      coords: this.currentCoords,
      address: this.currentAddress,
      distanceKm: this.currentDistanceKm,
      shippingFee: this.currentShippingFee,
      eta: this.currentEta,
    });
  }

  updateShippingMetrics(lat, lng) {
    const dist = haversineKm(
      BRAND_INFO.atelierCoords.lat,
      BRAND_INFO.atelierCoords.lng,
      lat,
      lng
    );
    this.currentDistanceKm = Math.round(dist * 10) / 10;

    if (dist <= 12) {
      this.currentShippingFee = 22000;
      this.currentEta = 'Giao siêu tốc 2–4 giờ nội thành TP.HCM';
    } else if (dist <= 50) {
      this.currentShippingFee = 28000;
      this.currentEta = 'Giao dự kiến 1–2 ngày';
    } else {
      this.currentShippingFee = 35000;
      this.currentEta = 'Giao nhanh toàn quốc 2–3 ngày';
    }

    const metricEl = document.getElementById('map-distance-metric');
    if (metricEl) {
      metricEl.textContent = `Cách Atelier ${this.currentDistanceKm} km • ${this.currentEta} (${formatVND(this.currentShippingFee)})`;
    }

    this.onLocationChange?.({
      coords: this.currentCoords,
      address: this.currentAddress,
      distanceKm: this.currentDistanceKm,
      shippingFee: this.currentShippingFee,
      eta: this.currentEta,
    });
  }
}
