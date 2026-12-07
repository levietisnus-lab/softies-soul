// softies.soul — Virtual Try-On Studio Engine (HTML5 Canvas + Edge Flood-Fill Cutout)
import { PRODUCTS, getProductById, formatVND } from './data.js';

const MODEL_PRESETS = {
  petite: {
    label: 'Dáng mảnh (1m58)',
    shoulderW: 0.25,
    hipW: 0.24,
    torsoScale: 0.92,
    skin: '#f6d7c4',
    hair: '#3e2d2c',
    defaultGarment: { x: 0.5, y: 0.55, scale: 0.72, stretchX: 0.94, rotate: 0 },
  },
  balanced: {
    label: 'Cân đối (1m63)',
    shoulderW: 0.28,
    hipW: 0.27,
    torsoScale: 1.0,
    skin: '#f3d0ba',
    hair: '#2c2226',
    defaultGarment: { x: 0.5, y: 0.54, scale: 0.78, stretchX: 1.0, rotate: 0 },
  },
  tall: {
    label: 'Dáng cao (1m70)',
    shoulderW: 0.29,
    hipW: 0.28,
    torsoScale: 1.06,
    skin: '#efd0bc',
    hair: '#4a3531',
    defaultGarment: { x: 0.5, y: 0.53, scale: 0.82, stretchX: 1.02, rotate: 0 },
  },
};

// Cache processed transparent garment canvases keyed by `${src}|${tint}`
const garmentCache = new Map();

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

/**
 * Loads a studio white-background flat-lay garment, removes ONLY the outer
 * connected white background using edge flood-fill (preserving interior white
 * cotton stripes & buttons!), and applies realistic pastel fabric recoloring.
 */
async function getProcessedGarment(src, tint = 'none') {
  const key = `${src}|${tint}`;
  if (garmentCache.has(key)) return garmentCache.get(key);

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = src;
  });

  const maxDim = 760;
  const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
  const w = Math.round(img.width * ratio);
  const h = Math.round(img.height * ratio);

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Step 1: Edge flood-fill BFS to identify exterior pure-white studio backdrop
  const visited = new Uint8Array(w * h);
  const isBg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qHead = 0, qTail = 0;

  const isNearWhite = (idx) => {
    const p = idx * 4;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    return r > 236 && g > 236 && b > 236 && (maxC - minC) < 18;
  };

  const pushIfWhite = (x, y) => {
    const idx = y * w + x;
    if (!visited[idx] && isNearWhite(idx)) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfWhite(x, 0);
    pushIfWhite(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    pushIfWhite(0, y);
    pushIfWhite(w - 1, y);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushIfWhite(x - 1, y);
    if (x < w - 1) pushIfWhite(x + 1, y);
    if (y > 0) pushIfWhite(x, y - 1);
    if (y < h - 1) pushIfWhite(x, y + 1);
  }

  // Step 2: Apply alpha transparency + soft 1px edge feathering + pastel tinting
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;

      if (isBg[idx]) {
        data[p + 3] = 0;
        continue;
      }

      // Soft anti-aliased edge if touching background
      let bgNeighbors = 0;
      if (x > 0 && isBg[idx - 1]) bgNeighbors++;
      if (x < w - 1 && isBg[idx + 1]) bgNeighbors++;
      if (y > 0 && isBg[idx - w]) bgNeighbors++;
      if (y < h - 1 && isBg[idx + w]) bgNeighbors++;

      if (bgNeighbors > 0) {
        const brightness = (data[p] + data[p + 1] + data[p + 2]) / 3;
        if (brightness > 224) {
          data[p + 3] = Math.max(0, Math.round((250 - brightness) * 6));
        } else {
          data[p + 3] = bgNeighbors >= 2 ? 185 : 225;
        }
      }

      if (tint && tint !== 'none') {
        const [hue, sat, lig] = rgbToHsl(data[p], data[p + 1], data[p + 2]);
        let newRgb = null;

        if (tint === 'sky-blue') {
          // Shift butter-yellow fabric -> dreamy pastel baby blue; blue piping -> blush pink
          const isPiping = hue > 0.45 && hue < 0.72 && sat > 0.08;
          newRgb = isPiping
            ? hslToRgb(0.95, Math.min(0.55, sat + 0.25), Math.min(0.84, lig + 0.02))
            : hslToRgb(0.57, Math.min(0.58, sat * 0.78 + 0.14), Math.min(0.93, lig + 0.02));
        } else if (tint === 'lilac') {
          // Pastel lilac cotton with deep berry piping
          const isPiping = hue > 0.45 && hue < 0.72 && sat > 0.08;
          newRgb = isPiping
            ? hslToRgb(0.96, 0.62, Math.max(0.32, lig * 0.48))
            : hslToRgb(0.81, Math.min(0.45, sat * 0.65 + 0.14), Math.min(0.91, lig + 0.01));
        } else if (tint === 'blush-pink') {
          // Soft blush pastel pink with white/sky piping
          const isPiping = hue > 0.45 && hue < 0.72 && sat > 0.08;
          newRgb = isPiping
            ? hslToRgb(0.57, 0.55, Math.min(0.85, lig + 0.04))
            : hslToRgb(0.95, Math.min(0.62, sat * 0.8 + 0.14), Math.min(0.93, lig + 0.03));
        } else if (tint === 'cloud-white') {
          // Pure milk white cotton with sky-blue piping
          const isPiping = hue > 0.45 && hue < 0.72 && sat > 0.08;
          newRgb = isPiping
            ? hslToRgb(0.57, 0.6, Math.min(0.76, lig))
            : hslToRgb(0.58, 0.06, Math.min(0.97, lig + 0.09));
        } else if (tint === 'petal-pink') {
          // On Roise short set: soften stripes into solid pastel pink with sky-blue piping
          const isRedPiping = (hue > 0.9 || hue < 0.06) && sat > 0.35 && lig < 0.52;
          newRgb = isRedPiping
            ? hslToRgb(0.57, 0.52, 0.68)
            : hslToRgb(0.95, 0.52, Math.min(0.94, lig * 0.86 + 0.12));
        } else if (tint === 'sky-stripe') {
          // Shift red stripes & piping on Roise -> sky baby blue stripes & piping
          const isReddish = (hue > 0.84 || hue < 0.08) && sat > 0.12;
          if (isReddish) {
            newRgb = hslToRgb(0.57, Math.min(0.65, sat * 0.95), Math.min(0.85, lig + 0.06));
          }
        } else if (tint === 'mint') {
          // Botanical soft matcha green with pastel blush piping (Mori Pyjama)
          const isPiping = hue > 0.45 && hue < 0.72 && sat > 0.08;
          newRgb = isPiping
            ? hslToRgb(0.95, 0.55, Math.min(0.85, lig + 0.04))
            : hslToRgb(0.29, Math.min(0.42, sat * 0.65 + 0.12), Math.min(0.9, lig + 0.01));
        }

        if (newRgb) {
          data[p] = newRgb[0];
          data[p + 1] = newRgb[1];
          data[p + 2] = newRgb[2];
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  garmentCache.set(key, off);
  return off;
}

export class VirtualTryOnStudio {
  constructor({ onAddToCart, onToast }) {
    this.onAddToCart = onAddToCart;
    this.onToast = onToast;

    this.backdrop = document.getElementById('tryon-backdrop');
    this.canvas = document.getElementById('tryon-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    this.product = PRODUCTS[0];
    this.selectedColorIndex = 0;
    this.selectedSize = 'M';

    this.bgMode = 'preset'; // 'preset' | 'upload'
    this.presetKey = 'balanced';
    this.userPhoto = null;
    this.garmentCanvas = null;
    this.webcamStream = null;

    this.transform = {
      x: 0.5,
      y: 0.54,
      scale: 0.78,
      stretchX: 1.0,
      rotate: 0,
      opacity: 0.97,
    };

    this.isDragging = false;
    this.dragStart = { x: 0, y: 0, origX: 0.5, origY: 0.54 };

    this.bindEvents();
  }

  bindEvents() {
    if (!this.backdrop || !this.canvas) return;

    document.getElementById('tryon-close')?.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    // Model presets
    document.querySelectorAll('[data-model-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bgMode = 'preset';
        this.presetKey = btn.dataset.modelPreset;
        this.applyDefaultAlignment();
        this.updatePresetUI();
        this.render();
      });
    });

    // Photo upload
    const fileInput = document.getElementById('tryon-photo-input');
    document.getElementById('tryon-upload-btn')?.addEventListener('click', () => {
      fileInput?.click();
    });
    fileInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          this.userPhoto = img;
          this.bgMode = 'upload';
          this.updatePresetUI();
          this.render();
          this.onToast?.('Đã tải ảnh của bạn lên phòng mặc thử! Kéo thả để căn chỉnh bộ đồ nhé ✨');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    // Webcam live capture
    document.getElementById('tryon-webcam-btn')?.addEventListener('click', () => this.startWebcam());
    document.getElementById('tryon-webcam-snap')?.addEventListener('click', () => this.captureWebcam());
    document.getElementById('tryon-webcam-cancel')?.addEventListener('click', () => this.stopWebcam());

    // Transform sliders
    const bindSlider = (id, key, labelId, suffix, div = 1) => {
      const input = document.getElementById(id);
      input?.addEventListener('input', () => {
        const val = parseFloat(input.value);
        this.transform[key] = val / div;
        const lbl = document.getElementById(labelId);
        if (lbl) lbl.textContent = `${val}${suffix}`;
        this.render();
      });
    };

    bindSlider('tryon-scale', 'scale', 'tryon-scale-val', '%', 100);
    bindSlider('tryon-stretch', 'stretchX', 'tryon-stretch-val', '%', 100);
    bindSlider('tryon-rotate', 'rotate', 'tryon-rotate-val', '°', 1);
    bindSlider('tryon-opacity', 'opacity', 'tryon-opacity-val', '%', 100);

    document.getElementById('tryon-reset-btn')?.addEventListener('click', () => {
      this.applyDefaultAlignment();
      this.render();
    });

    document.getElementById('tryon-download-btn')?.addEventListener('click', () => {
      const link = document.createElement('a');
      link.download = `softies-soul-tryon-${this.product.id}.png`;
      link.href = this.canvas.toDataURL('image/png');
      link.click();
      this.onToast?.('Đã lưu ảnh mặc thử softies.soul về máy của bạn! 🌸');
    });

    // Pointer dragging on canvas
    const getNormCoords = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / rect.width,
        y: (e.clientY - rect.top) / rect.height,
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.canvas.setPointerCapture(e.pointerId);
      const pt = getNormCoords(e);
      this.dragStart = {
        x: pt.x,
        y: pt.y,
        origX: this.transform.x,
        origY: this.transform.y,
      };
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const pt = getNormCoords(e);
      this.transform.x = Math.max(0.1, Math.min(0.9, this.dragStart.origX + (pt.x - this.dragStart.x)));
      this.transform.y = Math.max(0.15, Math.min(0.9, this.dragStart.origY + (pt.y - this.dragStart.y)));
      this.render();
    });

    const endDrag = () => { this.isDragging = false; };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    // Wheel zoom on canvas
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.03 : -0.03;
      this.transform.scale = Math.max(0.42, Math.min(1.35, this.transform.scale + delta));
      this.syncSliders();
      this.render();
    }, { passive: false });

    // AI Fit Advisor
    ['fit-height', 'fit-weight', 'fit-pref'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => this.updateFitRecommendation());
    });

    // Add to cart directly from Try-On Studio
    document.getElementById('tryon-add-cart-btn')?.addEventListener('click', () => {
      const color = this.product.colors[this.selectedColorIndex]?.name || this.product.colors[0].name;
      this.onAddToCart?.(this.product.id, this.selectedSize, color, true);
      this.close();
    });
  }

  async open(productId, colorIndex = 0) {
    this.product = getProductById(productId);
    this.selectedColorIndex = colorIndex;
    this.backdrop?.classList.add('open');
    document.body.style.overflow = 'hidden';

    this.renderProductMeta();
    this.renderWardrobeStrip();
    this.applyDefaultAlignment();
    this.updatePresetUI();
    this.updateFitRecommendation();

    await this.loadGarmentForCurrentSelection();
    this.render();
  }

  close() {
    this.stopWebcam();
    this.backdrop?.classList.remove('open');
    document.body.style.overflow = '';
  }

  async loadGarmentForCurrentSelection() {
    const colorObj = this.product.colors[this.selectedColorIndex] || this.product.colors[0];
    const tint = colorObj?.tryOnTint ?? this.product.tryOnTint ?? 'none';
    try {
      this.garmentCanvas = await getProcessedGarment(this.product.tryOnImage, tint);
    } catch (err) {
      console.error('Try-on garment load failed:', err);
      this.garmentCanvas = null;
    }
  }

  applyDefaultAlignment() {
    const preset = MODEL_PRESETS[this.presetKey] || MODEL_PRESETS.balanced;
    const isShort = this.product.tryOnGarmentType === 'short-set';
    this.transform = {
      x: preset.defaultGarment.x,
      y: isShort ? preset.defaultGarment.y - 0.06 : preset.defaultGarment.y,
      scale: isShort ? preset.defaultGarment.scale * 0.84 : preset.defaultGarment.scale,
      stretchX: preset.defaultGarment.stretchX,
      rotate: 0,
      opacity: 0.97,
    };
    this.syncSliders();
  }

  syncSliders() {
    const set = (id, lblId, val, suffix) => {
      const el = document.getElementById(id);
      if (el) el.value = Math.round(val);
      const lbl = document.getElementById(lblId);
      if (lbl) lbl.textContent = `${Math.round(val)}${suffix}`;
    };
    set('tryon-scale', 'tryon-scale-val', this.transform.scale * 100, '%');
    set('tryon-stretch', 'tryon-stretch-val', this.transform.stretchX * 100, '%');
    set('tryon-rotate', 'tryon-rotate-val', this.transform.rotate, '°');
    set('tryon-opacity', 'tryon-opacity-val', this.transform.opacity * 100, '%');
  }

  updatePresetUI() {
    document.querySelectorAll('[data-model-preset]').forEach((btn) => {
      btn.classList.toggle('active', this.bgMode === 'preset' && btn.dataset.modelPreset === this.presetKey);
    });
  }

  renderProductMeta() {
    const titleEl = document.getElementById('tryon-product-title');
    const subEl = document.getElementById('tryon-product-sub');
    const priceEl = document.getElementById('tryon-product-price');
    if (titleEl) titleEl.textContent = this.product.name;
    if (subEl) subEl.textContent = this.product.viSubtitle;
    if (priceEl) priceEl.textContent = formatVND(this.product.price);

    const swatchWrap = document.getElementById('tryon-color-swatches');
    if (swatchWrap) {
      swatchWrap.innerHTML = this.product.colors
        .map(
          (c, idx) => `
          <button type="button" class="color-pill ${idx === this.selectedColorIndex ? 'active' : ''}" data-tryon-color="${idx}">
            <span class="color-dot" style="background:${c.hex}; border-color:${c.piping};"></span>
            <span>${c.name}</span>
          </button>
        `
        )
        .join('');

      swatchWrap.querySelectorAll('[data-tryon-color]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          this.selectedColorIndex = parseInt(btn.dataset.tryonColor, 10);
          this.renderProductMeta();
          await this.loadGarmentForCurrentSelection();
          this.render();
        });
      });
    }
  }

  renderWardrobeStrip() {
    const strip = document.getElementById('tryon-wardrobe-strip');
    if (!strip) return;
    strip.innerHTML = PRODUCTS.map(
      (p) => `
      <button type="button" class="wardrobe-item ${p.id === this.product.id ? 'active' : ''}" title="${p.name}" data-wardrobe-id="${p.id}">
        <img src="${p.images[0]}" alt="${p.name}" style="object-position:${p.imagePosition || 'center 20%'};" />
      </button>
    `
    ).join('');

    strip.querySelectorAll('[data-wardrobe-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.product = getProductById(btn.dataset.wardrobeId);
        this.selectedColorIndex = 0;
        this.renderProductMeta();
        this.renderWardrobeStrip();
        this.applyDefaultAlignment();
        await this.loadGarmentForCurrentSelection();
        this.render();
      });
    });
  }

  updateFitRecommendation() {
    const h = parseFloat(document.getElementById('fit-height')?.value || '162');
    const w = parseFloat(document.getElementById('fit-weight')?.value || '51');
    const pref = document.getElementById('fit-pref')?.value || 'relaxed';

    let score = (w - 42) * 0.7 + (h - 152) * 0.35;
    if (pref === 'oversize') score += 5;
    if (pref === 'fitted') score -= 3;

    let size = 'M';
    let note = 'Vừa vặn mềm mại, cử động tự do và tôn dáng nhẹ nhàng.';
    if (score < 8) {
      size = 'S';
      note = 'Phom gọn gàng thanh thoát cho vóc dáng nhỏ nhắn, vẫn giữ độ rộng thoải mái khi ngủ.';
    } else if (score > 18) {
      size = 'L';
      note = 'Rộng rãi phóng khoáng chuẩn tinh thần softies.soul, ôm ấp dịu nhẹ không bó sát.';
    }

    this.selectedSize = size;
    const resultEl = document.getElementById('fit-result-box');
    if (resultEl) {
      resultEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span>Size gợi ý cho bạn:</span>
          <strong style="font-size:1rem;color:var(--pink-600);background:#fff;padding:2px 12px;border-radius:999px;border:1px solid var(--pink-200);">Size ${size}</strong>
        </div>
        <div style="color:var(--ink-soft);font-size:0.75rem;">${note}</div>
      `;
    }
    const btn = document.getElementById('tryon-add-cart-btn');
    if (btn) btn.textContent = `Thêm Size ${size} Vào Giỏ Hàng`;
  }

  async startWebcam() {
    const overlay = document.getElementById('tryon-webcam-overlay');
    const video = document.getElementById('tryon-webcam-video');
    if (!overlay || !video) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      this.onToast?.('Trình duyệt chưa hỗ trợ Camera — bạn có thể tải ảnh từ máy lên nhé 🌸');
      return;
    }

    try {
      this.webcamStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 720, height: 960 },
        audio: false,
      });
      video.srcObject = this.webcamStream;
      overlay.classList.add('active');
    } catch {
      this.onToast?.('Không thể mở Camera (chưa cấp quyền). Bạn có thể tải ảnh từ máy hoặc chọn dáng mẫu sẵn nhé!');
    }
  }

  captureWebcam() {
    const video = document.getElementById('tryon-webcam-video');
    if (!video) return;
    const snap = document.createElement('canvas');
    snap.width = video.videoWidth || 600;
    snap.height = video.videoHeight || 800;
    const sctx = snap.getContext('2d');
    sctx.translate(snap.width, 0);
    sctx.scale(-1, 1);
    sctx.drawImage(video, 0, 0, snap.width, snap.height);

    const img = new Image();
    img.onload = () => {
      this.userPhoto = img;
      this.bgMode = 'upload';
      this.stopWebcam();
      this.updatePresetUI();
      this.render();
      this.onToast?.('Đã chụp ảnh xong! Kéo chỉnh bộ pijama cho vừa vai bạn nhé ✨');
    };
    img.src = snap.toDataURL('image/png');
  }

  stopWebcam() {
    const overlay = document.getElementById('tryon-webcam-overlay');
    overlay?.classList.remove('active');
    if (this.webcamStream) {
      this.webcamStream.getTracks().forEach((t) => t.stop());
      this.webcamStream = null;
    }
  }

  /**
   * Draws a dreamy soft pastel studio background & realistic stylized model
   * silhouette so users can try on every garment immediately in 1 click.
   */
  drawPresetModel(ctx, W, H) {
    const p = MODEL_PRESETS[this.presetKey] || MODEL_PRESETS.balanced;

    // 1. Pastel blue-white-pink sunlit room backdrop
    const wallGrad = ctx.createLinearGradient(0, 0, W, H);
    wallGrad.addColorStop(0, '#eaf5fe');
    wallGrad.addColorStop(0.52, '#ffffff');
    wallGrad.addColorStop(1, '#fcebf2');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle pastel sheer curtain folds
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const x = (i / 12) * W;
      const cg = ctx.createLinearGradient(x, 0, x + W / 12, 0);
      cg.addColorStop(0, i < 6 ? 'rgba(188,224,250,0.16)' : 'rgba(247,199,218,0.16)');
      cg.addColorStop(0.5, 'rgba(255,255,255,0.02)');
      cg.addColorStop(1, 'rgba(255,255,255,0.15)');
      ctx.fillStyle = cg;
      ctx.fillRect(x, 0, W / 12, H * 0.86);
    }
    ctx.restore();

    // Soft pastel rug / floor
    ctx.fillStyle = '#f8f5f7';
    ctx.fillRect(0, H * 0.85, W, H * 0.15);
    ctx.fillStyle = 'rgba(155, 195, 226, 0.22)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5, H * 0.905, W * 0.26, H * 0.022, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Stylized graceful Vietnamese female figure
    const cx = W * 0.5;
    const headY = H * 0.165;
    const headR = W * 0.068;

    // Back hair
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.ellipse(cx, headY + headR * 0.35, headR * 1.24, headR * 1.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neck & shoulders
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.roundRect(cx - W * 0.028, headY + headR * 0.85, W * 0.056, H * 0.065, 10);
    ctx.fill();

    // Arms (graceful relaxed pose)
    const shY = H * 0.27;
    const shHalf = W * (p.shoulderW * 0.5);
    ctx.strokeStyle = p.skin;
    ctx.lineCap = 'round';
    ctx.lineWidth = W * 0.052;
    ctx.beginPath();
    ctx.moveTo(cx - shHalf, shY + 12);
    ctx.quadraticCurveTo(cx - shHalf - W * 0.05, H * 0.42, cx - shHalf - W * 0.04, H * 0.54);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + shHalf, shY + 12);
    ctx.quadraticCurveTo(cx + shHalf + W * 0.05, H * 0.42, cx + shHalf + W * 0.04, H * 0.54);
    ctx.stroke();

    // Torso base (soft cotton slip underneath)
    ctx.fillStyle = '#fffafb';
    ctx.beginPath();
    ctx.moveTo(cx - shHalf, shY);
    ctx.lineTo(cx + shHalf, shY);
    ctx.quadraticCurveTo(cx + shHalf * 0.85, H * 0.43, cx + W * (p.hipW * 0.52), H * 0.54);
    ctx.lineTo(cx - W * (p.hipW * 0.52), H * 0.54);
    ctx.quadraticCurveTo(cx - shHalf * 0.85, H * 0.43, cx - shHalf, shY);
    ctx.closePath();
    ctx.fill();

    // Legs & feet
    ctx.fillStyle = p.skin;
    const legW = W * 0.068;
    const legGap = W * 0.014;
    ctx.beginPath();
    ctx.roundRect(cx - legGap - legW, H * 0.52, legW, H * 0.37, 20);
    ctx.roundRect(cx + legGap, H * 0.52, legW, H * 0.37, 20);
    ctx.fill();

    // Soft cozy white socks
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(cx - legGap - legW - 2, H * 0.82, legW + 4, H * 0.085, 16);
    ctx.roundRect(cx + legGap - 2, H * 0.82, legW + 4, H * 0.085, 16);
    ctx.fill();

    // Head & soft smiling expression
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.ellipse(cx, headY, headR * 0.92, headR * 1.12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front bangs & hair framing face
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.14, headR * 0.99, Math.PI, Math.PI * 2);
    ctx.fill();

    // Rosy cheeks & gentle eyes
    ctx.fillStyle = 'rgba(238, 158, 192, 0.45)';
    ctx.beginPath();
    ctx.ellipse(cx - headR * 0.42, headY + headR * 0.25, headR * 0.19, headR * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + headR * 0.42, headY + headR * 0.25, headR * 0.19, headR * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#3b2d2f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx - headR * 0.32, headY + headR * 0.05, headR * 0.11, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + headR * 0.32, headY + headR * 0.05, headR * 0.11, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Gentle smile
    ctx.strokeStyle = '#c87382';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, headY + headR * 0.32, headR * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  render() {
    if (!this.ctx || !this.canvas) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, W, H);

    // 1. Background: User Photo or Built-in Pastel Model
    if (this.bgMode === 'upload' && this.userPhoto) {
      const img = this.userPhoto;
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      this.drawPresetModel(ctx, W, H);
    }

    // 2. Garment Overlay (Transparent Cutout)
    if (this.garmentCanvas) {
      const gwBase = W * this.transform.scale * this.transform.stretchX;
      const aspect = this.garmentCanvas.height / this.garmentCanvas.width;
      const ghBase = W * this.transform.scale * aspect;

      ctx.save();
      ctx.translate(W * this.transform.x, H * this.transform.y);
      ctx.rotate((this.transform.rotate * Math.PI) / 180);
      ctx.globalAlpha = this.transform.opacity;
      ctx.shadowColor = 'rgba(42, 62, 84, 0.16)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(this.garmentCanvas, -gwBase / 2, -ghBase / 2, gwBase, ghBase);
      ctx.restore();
    }

    // 3. Soft brand watermark on bottom right for saved snapshots
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.roundRect(W - 168, H - 38, 154, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#5f758c';
    ctx.font = '600 12px "SVN-Poppins", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('softies.soul • Try-On', W - 91, H - 21);
    ctx.restore();
  }
}
