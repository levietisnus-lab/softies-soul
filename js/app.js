// softies.soul — Main E-Commerce Application, Router, Cart & Checkout
import {
  SITE_TEXT,
  BRAND_INFO,
  HERO_SLIDES,
  COLLECTIONS,
  PRODUCTS,
  FABRIC_STORIES,
  VOUCHERS,
  formatVND,
  getCollectionBySlug,
  getProductById,
} from './data.js';
import { VirtualTryOnStudio } from './tryon.js';
import { DeliveryMapController } from './map.js';
import { VisualSiteEditor } from './editor.js';
import { ImmersiveMotionEngine } from './motion.js';

const STORAGE_CART = 'softies_soul_cart_v1';
const STORAGE_WISHLIST = 'softies_soul_wishlist_v1';
const STORAGE_ORDERS = 'softies_soul_orders_v1';
const STORAGE_THEME = 'softies_soul_theme_v1';

class SoftiesApp {
  constructor() {
    this.cart = this.loadJSON(STORAGE_CART, []);
    this.wishlist = this.loadJSON(STORAGE_WISHLIST, []);
    this.orders = this.loadJSON(STORAGE_ORDERS, []);
    this.appliedVoucher = null;

    this.heroIndex = 0;
    this.heroTimer = null;
    this.activeHomeTab = 'all';
    this.shopFilters = { collection: 'all', category: 'all', sort: 'featured' };

    this.checkoutState = {
      paymentMethod: 'vietqr',
      shippingFee: BRAND_INFO.baseShipFee,
      eta: 'Giao siêu tốc 2–4 giờ nội thành TP.HCM',
      distanceKm: 0,
      orderCode: this.generateOrderCode(),
      lastOrder: null,
    };

    this.appRoot = document.getElementById('app-root');

    this.tryOn = new VirtualTryOnStudio({
      onAddToCart: (productId, size, color, giftWrap) => {
        this.addToCart(productId, size, color, 1, giftWrap);
      },
      onToast: (msg) => this.showToast(msg),
    });

    this.mapController = new DeliveryMapController({
      onLocationChange: (loc) => {
        this.checkoutState.shippingFee = loc.shippingFee;
        this.checkoutState.eta = loc.eta;
        this.checkoutState.distanceKm = loc.distanceKm;
        this.updateCheckoutTotalsDOM();
      },
      onToast: (msg) => this.showToast(msg),
    });

    this.editor = new VisualSiteEditor({
      onRender: () => this.route(true),
      onToast: (msg) => this.showToast(msg),
    });

    this.motion = new ImmersiveMotionEngine();

    this.bindGlobalUI();
    window.addEventListener('hashchange', () => this.route());
    this.updateHeaderBadges();
    this.init();
  }

  async init() {
    await this.editor.loadSavedContent();
    this.route();
  }

  loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore storage quota
    }
  }

  generateOrderCode() {
    const num = Math.floor(100000 + Math.random() * 900000);
    return `SS${num}`;
  }

  showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(10px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  initThemeSwitcher() {
    const valid = ['olive', 'hunter', 'atlantic', 'marian'];
    let initial = document.documentElement.getAttribute('data-theme') || 'olive';
    if (!valid.includes(initial)) initial = 'olive';
    this.applyTheme(initial, false);

    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.setTheme;
        if (!valid.includes(next)) return;
        this.applyTheme(next, true);
      });
    });

    // Keep theme synced across tabs / mobile preview iframe
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_THEME && valid.includes(e.newValue)) {
        this.applyTheme(e.newValue, false);
      }
    });
  }

  applyTheme(theme, notify = false) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch {
      // ignore storage restrictions
    }

    document.querySelectorAll('[data-set-theme]').forEach((btn) => {
      const isActive = btn.dataset.setTheme === theme;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    // Sync Mobile Preview iframe immediately if open
    const iframe = document.getElementById('mobile-preview-iframe');
    try {
      iframe?.contentDocument?.documentElement?.setAttribute('data-theme', theme);
    } catch {
      // cross-origin ignore
    }

    if (notify) {
      const labels = {
        olive: '🌿 Đã chuyển sang bảng màu Olive Green (#4D694E) & Beige Cream (#FFF3D5)',
        hunter: '🌿 Đã chuyển sang bảng màu Hunter Green (#355E3B) & Cream (#FFFDD0)',
        atlantic: '🌊 Đã chuyển sang bảng màu Atlantic Depths (#001166) & Aspen Snow (#F0F0E7)',
        marian: '💙 Đã chuyển sang bảng màu Marian Blue (#2B4593) & Parchment (#E6E2C5)',
      };
      this.showToast(labels[theme] || labels.olive);
    }
  }

  bindGlobalUI() {
    this.initThemeSwitcher();

    // Sticky header scroll effect
    window.addEventListener('scroll', () => {
      document.getElementById('site-header')?.classList.toggle('scrolled', window.scrollY > 18);
    });

    // Mobile menu
    const nav = document.getElementById('main-nav');
    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
      nav?.classList.toggle('mobile-open');
    });
    nav?.addEventListener('click', (e) => {
      if (e.target.tagName === 'A') nav.classList.remove('mobile-open');
    });

    // Cart Drawer
    document.getElementById('open-cart-btn')?.addEventListener('click', () => this.openCart());
    document.getElementById('close-cart-btn')?.addEventListener('click', () => this.closeCart());
    document.getElementById('cart-backdrop')?.addEventListener('click', () => this.closeCart());

    // Search Modal
    const searchBackdrop = document.getElementById('search-backdrop');
    const searchInput = document.getElementById('global-search-input');
    document.getElementById('open-search-btn')?.addEventListener('click', () => {
      searchBackdrop?.classList.add('open');
      setTimeout(() => searchInput?.focus(), 80);
      this.renderSearchResults('');
    });
    document.getElementById('close-search-btn')?.addEventListener('click', () => {
      searchBackdrop?.classList.remove('open');
    });
    searchBackdrop?.addEventListener('click', (e) => {
      if (e.target === searchBackdrop) searchBackdrop.classList.remove('open');
    });
    searchInput?.addEventListener('input', (e) => {
      this.renderSearchResults(e.target.value);
    });

    // Mobile Device Preview Simulator & Delegated App Clicks
    this.bindMobilePreview();
    this.bindDelegatedAppClicks();

    // Quick try-on trigger in nav
    document.getElementById('nav-tryon-link')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.tryOn.open(PRODUCTS[0].id, 0);
    });
  }

  bindMobilePreview() {
    const isInsideMobileFrame = window.location.search.includes('mobilePreview=1');
    if (isInsideMobileFrame) {
      document.body.classList.add('is-mobile-preview-frame');
      document.getElementById('open-mobile-preview-btn')?.remove();
      document.getElementById('header-edit-btn')?.remove();
      return;
    }

    const backdrop = document.getElementById('mobile-preview-backdrop');
    const iframe = document.getElementById('mobile-preview-iframe');
    const bezel = document.getElementById('phone-bezel');
    const lanUrlEl = document.getElementById('mobile-lan-url');

    let curW = 390;
    let curH = 844;
    let rotated = false;

    const applyDeviceSize = () => {
      if (!bezel) return;
      const w = rotated ? curH : curW;
      const h = rotated ? curW : curH;
      const maxH = Math.max(480, window.innerHeight - 165);
      const maxW = Math.max(320, window.innerWidth - 360);
      const scale = Math.min(1, maxH / (h + 28), maxW / (w + 28));
      bezel.style.width = `${w}px`;
      bezel.style.height = `${h}px`;
      bezel.style.transform = `scale(${scale.toFixed(3)})`;
      bezel.classList.toggle('rotated', rotated);
    };

    const isLocalHost =
      ['localhost', '127.0.0.1', '::1', ''].includes(window.location.hostname) ||
      /^(192\.168\.|172\.|10\.)/.test(window.location.hostname);

    if (!isLocalHost && !window.location.search.includes('admin=1')) {
      document.getElementById('header-edit-btn')?.remove();
    }

    const loadFrameUrl = () => {
      if (!iframe) return;
      const hash = window.location.hash || '#home';
      iframe.src = `${window.location.origin}${window.location.pathname}?mobilePreview=1${hash}`;
    };

    const openPreview = async () => {
      if (!backdrop) return;
      backdrop.classList.add('open');
      document.body.style.overflow = 'hidden';
      applyDeviceSize();
      loadFrameUrl();

      try {
        const res = await fetch('/api/network-info');
        if (res.ok) {
          const info = await res.json();
          if (lanUrlEl && info.lanUrl) lanUrlEl.textContent = info.lanUrl;
        }
      } catch {
        // keep default
      }
    };

    const closePreview = () => {
      backdrop?.classList.remove('open');
      document.body.style.overflow = '';
    };

    document.getElementById('open-mobile-preview-btn')?.addEventListener('click', openPreview);
    document.getElementById('close-mobile-preview-btn')?.addEventListener('click', closePreview);
    backdrop?.addEventListener('click', (e) => {
      if (e.target === backdrop) closePreview();
    });

    document.querySelectorAll('#device-preset-pills .device-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        curW = parseInt(btn.dataset.deviceW, 10);
        curH = parseInt(btn.dataset.deviceH, 10);
        rotated = false;
        document.querySelectorAll('#device-preset-pills .device-pill').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        applyDeviceSize();
      });
    });

    document.getElementById('mobile-preview-rotate')?.addEventListener('click', () => {
      rotated = !rotated;
      applyDeviceSize();
    });

    document.getElementById('mobile-preview-reload')?.addEventListener('click', () => {
      loadFrameUrl();
      this.showToast('Đã tải lại giao diện điện thoại 📱');
    });

    document.getElementById('copy-lan-url-btn')?.addEventListener('click', () => {
      const txt = lanUrlEl?.textContent?.trim();
      if (!txt) return;
      navigator.clipboard?.writeText(txt);
      this.showToast(`Đã sao chép link "${txt}" — mở trên Safari/Chrome điện thoại nhé 📱`);
    });

    window.addEventListener('resize', () => {
      if (backdrop?.classList.contains('open')) applyDeviceSize();
    });
  }

  bindDelegatedAppClicks() {

    // Global delegated clicks inside appRoot
    this.appRoot?.addEventListener('click', (e) => {
      const tryOnBtn = e.target.closest('[data-open-tryon]');
      if (tryOnBtn) {
        e.preventDefault();
        e.stopPropagation();
        const pid = tryOnBtn.dataset.openTryon;
        const cidx = parseInt(tryOnBtn.dataset.colorIndex || '0', 10);
        this.tryOn.open(pid, cidx);
        return;
      }

      const quickAdd = e.target.closest('[data-quick-add]');
      if (quickAdd) {
        e.preventDefault();
        e.stopPropagation();
        const prod = getProductById(quickAdd.dataset.quickAdd);
        this.addToCart(prod.id, prod.sizes[0] || 'Freesize', prod.colors[0].name, 1, true);
        return;
      }

      const wishBtn = e.target.closest('[data-toggle-wish]');
      if (wishBtn) {
        e.preventDefault();
        e.stopPropagation();
        this.toggleWishlist(wishBtn.dataset.toggleWish, wishBtn);
        return;
      }

      // In-card horizontal photo carousel (1 — N  ‹ ›) inspired by reference video 00:14–00:18
      const cardNav = e.target.closest('[data-card-slide-dir]');
      if (cardNav) {
        e.preventDefault();
        e.stopPropagation();
        const media = cardNav.closest('.product-media');
        const track = media?.querySelector('.card-slide-track');
        const counter = media?.querySelector('.card-slide-counter');
        if (!track) return;
        const total = parseInt(track.dataset.total || '1', 10);
        const cur = parseInt(track.dataset.index || '0', 10);
        const dir = parseInt(cardNav.dataset.cardSlideDir, 10);
        const next = (cur + dir + total) % total;
        track.dataset.index = String(next);
        track.style.transform = `translate3d(-${next * 100}%, 0, 0)`;
        if (counter) counter.textContent = `${next + 1} — ${total}`;
        return;
      }

      const goProduct = e.target.closest('[data-go-product]');
      if (goProduct) {
        window.location.hash = `#product/${goProduct.dataset.goProduct}`;
        return;
      }

      const goCollection = e.target.closest('[data-go-collection]');
      if (goCollection) {
        window.location.hash = `#collection/${goCollection.dataset.goCollection}`;
      }
    });
  }

  renderSearchResults(query) {
    const wrap = document.getElementById('search-results');
    if (!wrap) return;
    const q = query.trim().toLowerCase();
    const list = q
      ? PRODUCTS.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.viSubtitle.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.fabric.toLowerCase().includes(q)
        )
      : PRODUCTS.slice(0, 4);

    if (!list.length) {
      wrap.innerHTML = `<p style="text-align:center;color:var(--ink-soft);padding:24px;">Không tìm thấy sản phẩm phù hợp với "${query}".</p>`;
      return;
    }

    wrap.innerHTML = list
      .map(
        (p) => `
      <a href="#product/${p.id}" class="search-result-row" style="display:flex;align-items:center;gap:14px;padding:10px;border-radius:14px;border:1px solid var(--border-soft);margin-bottom:8px;background:var(--bg-milk);">
        <img src="${p.images[0]}" alt="${p.name}" style="width:54px;height:68px;object-fit:cover;object-position:${p.imagePosition || 'center 20%'};border-radius:10px;" />
        <div style="flex:1;">
          <div style="font-weight:600;font-size:0.9rem;">${p.name}</div>
          <div style="font-size:0.78rem;color:var(--ink-soft);">${p.viSubtitle}</div>
        </div>
        <div style="font-weight:700;color:var(--pink-600);">${formatVND(p.price)}</div>
      </a>
    `
      )
      .join('');

    wrap.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', () => {
        document.getElementById('search-backdrop')?.classList.remove('open');
      });
    });
  }

  /* ========================================================================
     Cart & Wishlist Management
     ======================================================================== */

  addToCart(productId, size = 'M', color = '', qty = 1, giftWrap = true) {
    const product = getProductById(productId);
    const chosenColor = color || product.colors[0].name;
    const existing = this.cart.find(
      (item) => item.productId === productId && item.size === size && item.color === chosenColor
    );

    if (existing) {
      existing.qty += qty;
      existing.giftWrap = giftWrap;
    } else {
      this.cart.push({
        productId,
        size,
        color: chosenColor,
        qty,
        giftWrap,
      });
    }

    this.saveJSON(STORAGE_CART, this.cart);
    this.updateHeaderBadges();
    this.renderCartDrawer();
    this.openCart();
    this.showToast(`Đã thêm "${product.name}" (Size ${size}) vào giỏ hàng mềm mại ☁️`);
  }

  updateCartQty(index, delta) {
    if (!this.cart[index]) return;
    this.cart[index].qty += delta;
    if (this.cart[index].qty <= 0) {
      this.cart.splice(index, 1);
    }
    this.saveJSON(STORAGE_CART, this.cart);
    this.updateHeaderBadges();
    this.renderCartDrawer();
    if (window.location.hash.startsWith('#checkout')) {
      this.updateCheckoutTotalsDOM();
    }
  }

  removeCartItem(index) {
    this.cart.splice(index, 1);
    this.saveJSON(STORAGE_CART, this.cart);
    this.updateHeaderBadges();
    this.renderCartDrawer();
    if (window.location.hash.startsWith('#checkout')) {
      this.renderCheckoutPage();
    }
  }

  toggleWishlist(productId, btnEl = null) {
    const idx = this.wishlist.indexOf(productId);
    if (idx >= 0) {
      this.wishlist.splice(idx, 1);
      this.showToast('Đã bỏ khỏi danh sách yêu thích.');
    } else {
      this.wishlist.push(productId);
      this.showToast('Đã lưu vào danh sách yêu thích softies.soul 💗');
    }
    this.saveJSON(STORAGE_WISHLIST, this.wishlist);
    this.updateHeaderBadges();
    if (btnEl) btnEl.classList.toggle('wished', this.wishlist.includes(productId));
  }

  computeTotals() {
    const subtotal = this.cart.reduce((sum, item) => {
      const p = getProductById(item.productId);
      return sum + p.price * item.qty;
    }, 0);

    let discount = 0;
    let forceFreeShip = false;

    if (this.appliedVoucher) {
      if (subtotal >= this.appliedVoucher.minOrder) {
        if (this.appliedVoucher.type === 'percent') {
          discount = Math.round((subtotal * this.appliedVoucher.value) / 100);
        } else if (this.appliedVoucher.type === 'fixed') {
          discount = this.appliedVoucher.value;
        } else if (this.appliedVoucher.type === 'freeship') {
          forceFreeShip = true;
        }
      }
    }

    const isFreeShip = subtotal === 0 || subtotal >= BRAND_INFO.freeShipThreshold || forceFreeShip;
    const shipping = isFreeShip ? 0 : this.checkoutState.shippingFee;
    const grandTotal = Math.max(0, subtotal - discount + shipping);

    return { subtotal, discount, shipping, grandTotal, isFreeShip };
  }

  updateHeaderBadges() {
    const cartCount = this.cart.reduce((s, i) => s + i.qty, 0);
    const badge = document.getElementById('cart-count-badge');
    if (badge) {
      badge.textContent = cartCount;
      badge.style.display = cartCount > 0 ? 'inline-flex' : 'none';
    }
    const wishBadge = document.getElementById('wish-count-badge');
    if (wishBadge) {
      wishBadge.textContent = this.wishlist.length;
      wishBadge.style.display = this.wishlist.length > 0 ? 'inline-flex' : 'none';
    }
  }

  openCart() {
    this.renderCartDrawer();
    document.getElementById('cart-backdrop')?.classList.add('open');
    document.getElementById('cart-drawer')?.classList.add('open');
  }

  closeCart() {
    document.getElementById('cart-backdrop')?.classList.remove('open');
    document.getElementById('cart-drawer')?.classList.remove('open');
  }

  renderCartDrawer() {
    const itemsEl = document.getElementById('cart-items-list');
    const freeshipEl = document.getElementById('cart-freeship-bar');
    const footerEl = document.getElementById('cart-footer');
    if (!itemsEl || !footerEl) return;

    const { subtotal, discount, shipping, grandTotal, isFreeShip } = this.computeTotals();
    const remain = Math.max(0, BRAND_INFO.freeShipThreshold - subtotal);
    const pct = Math.min(100, Math.round((subtotal / BRAND_INFO.freeShipThreshold) * 100));

    if (freeshipEl) {
      freeshipEl.innerHTML = isFreeShip && subtotal > 0
        ? `<div>✨ Tuyệt vời! Đơn hàng của bạn đã được <strong>Miễn phí vận chuyển</strong> ☁️</div>
           <div class="freeship-track"><div class="freeship-progress" style="width:100%"></div></div>`
        : `<div>Mua thêm <strong>${formatVND(remain)}</strong> để được <strong>Miễn phí giao hàng</strong> toàn quốc</div>
           <div class="freeship-track"><div class="freeship-progress" style="width:${pct}%"></div></div>`;
    }

    if (!this.cart.length) {
      itemsEl.innerHTML = `
        <div style="text-align:center;padding:42px 16px;">
          <div style="font-size:2.4rem;margin-bottom:10px;">☁️</div>
          <p class="script-accent" style="font-size:1.5rem;color:var(--pink-600);margin-bottom:6px;">Giỏ hàng đang chờ một linh hồn mềm mại</p>
          <p style="font-size:0.84rem;color:var(--ink-soft);margin-bottom:20px;">Hãy chọn một bộ pijama cotton dịu nhẹ để nâng niu giấc ngủ tối nay nhé.</p>
          <button type="button" class="btn btn-primary btn-sm" id="empty-cart-explore">Khám Phá Sản Phẩm</button>
        </div>
      `;
      itemsEl.querySelector('#empty-cart-explore')?.addEventListener('click', () => {
        this.closeCart();
        window.location.hash = '#shop';
      });
      footerEl.innerHTML = '';
      return;
    }

    itemsEl.innerHTML = this.cart
      .map((item, idx) => {
        const p = getProductById(item.productId);
        return `
        <div class="cart-item">
          <img class="cart-item-img" src="${p.images[0]}" alt="${p.name}" style="object-position:${p.imagePosition || 'center 20%'};" />
          <div style="display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
              <a href="#product/${p.id}" style="font-size:0.86rem;font-weight:600;line-height:1.3;" class="cart-item-link">${p.name}</a>
              <button type="button" data-remove-cart="${idx}" style="color:var(--ink-muted);font-size:0.95rem;" title="Xóa">✕</button>
            </div>
            <div style="font-size:0.75rem;color:var(--ink-soft);">${item.color} • Size ${item.size}</div>
            ${item.giftWrap ? `<div style="font-size:0.7rem;color:var(--pink-600);">🎁 Kèm hộp quà & thiệp viết tay</div>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:6px;">
              <div class="cart-qty">
                <button type="button" data-qty-minus="${idx}">−</button>
                <span style="font-size:0.82rem;font-weight:600;">${item.qty}</span>
                <button type="button" data-qty-plus="${idx}">+</button>
              </div>
              <strong style="font-size:0.88rem;color:var(--ink);">${formatVND(p.price * item.qty)}</strong>
            </div>
          </div>
        </div>
      `;
      })
      .join('');

    itemsEl.querySelectorAll('[data-qty-minus]').forEach((b) =>
      b.addEventListener('click', () => this.updateCartQty(parseInt(b.dataset.qtyMinus, 10), -1))
    );
    itemsEl.querySelectorAll('[data-qty-plus]').forEach((b) =>
      b.addEventListener('click', () => this.updateCartQty(parseInt(b.dataset.qtyPlus, 10), 1))
    );
    itemsEl.querySelectorAll('[data-remove-cart]').forEach((b) =>
      b.addEventListener('click', () => this.removeCartItem(parseInt(b.dataset.removeCart, 10)))
    );
    itemsEl.querySelectorAll('.cart-item-link').forEach((a) =>
      a.addEventListener('click', () => this.closeCart())
    );

    footerEl.innerHTML = `
      <div class="voucher-chips">
        ${VOUCHERS.map(
          (v) => `
          <button type="button" class="voucher-chip ${this.appliedVoucher?.code === v.code ? 'applied' : ''}" data-apply-voucher="${v.code}" title="${v.label}">
            ${this.appliedVoucher?.code === v.code ? '✓ ' : '🏷️ '}${v.code}
          </button>
        `
        ).join('')}
      </div>
      <div style="display:grid;gap:6px;font-size:0.84rem;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;color:var(--ink-soft);">
          <span>Tạm tính</span><span>${formatVND(subtotal)}</span>
        </div>
        ${
          discount > 0
            ? `<div style="display:flex;justify-content:space-between;color:var(--pink-600);">
                 <span>Ưu đãi (${this.appliedVoucher.code})</span><span>−${formatVND(discount)}</span>
               </div>`
            : ''
        }
        <div style="display:flex;justify-content:space-between;color:var(--ink-soft);">
          <span>Phí giao hàng dự kiến</span><span>${shipping === 0 ? 'Miễn phí' : formatVND(shipping)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:1rem;font-weight:700;padding-top:8px;border-top:1px dashed var(--border-pink);">
          <span>Tổng cộng</span><span style="color:var(--pink-600);">${formatVND(grandTotal)}</span>
        </div>
      </div>
      <button type="button" class="btn btn-primary" style="width:100%;" id="go-checkout-btn">
        Thanh Toán & Định Vị Giao Hàng →
      </button>
    `;

    footerEl.querySelectorAll('[data-apply-voucher]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.applyVoucher;
        if (this.appliedVoucher?.code === code) {
          this.appliedVoucher = null;
          this.showToast('Đã gỡ mã ưu đãi.');
        } else {
          const found = VOUCHERS.find((v) => v.code === code);
          if (subtotal < found.minOrder) {
            this.showToast(`Mã ${code} áp dụng cho đơn từ ${formatVND(found.minOrder)} nhé!`);
            return;
          }
          this.appliedVoucher = found;
          this.showToast(`Đã áp dụng mã ${code}: ${found.label} ✨`);
        }
        this.renderCartDrawer();
      });
    });

    footerEl.querySelector('#go-checkout-btn')?.addEventListener('click', () => {
      this.closeCart();
      window.location.hash = '#checkout';
    });
  }

  /* ========================================================================
     SPA Router
     ======================================================================== */

  route(preserveScroll = false) {
    clearInterval(this.heroTimer);
    const prevScrollY = window.scrollY;
    const hash = window.location.hash || '#home';
    const [path, param] = hash.replace(/^#/, '').split('/');

    // Update active nav link
    document.querySelectorAll('#main-nav a').forEach((a) => {
      const target = a.getAttribute('href')?.replace('#', '');
      a.classList.toggle('active', target === path || (path === 'collection' && target === 'collections'));
    });

    if (!preserveScroll) {
      window.scrollTo(0, 0);
      this.motion?.syncScrollImmediate(0);
    }

    switch (path) {
      case 'shop':
        this.renderShopPage();
        break;
      case 'collections':
        this.renderCollectionsOverview();
        break;
      case 'collection':
        this.renderCollectionDetail(param || COLLECTIONS[0].slug);
        break;
      case 'product':
        this.renderProductDetail(param || PRODUCTS[0].id);
        break;
      case 'story':
        this.renderStoryPage();
        break;
      case 'checkout':
        this.renderCheckoutPage();
        break;
      case 'home':
      default:
        this.renderHomePage();
        break;
    }

    this.editor?.refreshEditableMarkers();
    if (preserveScroll) {
      window.scrollTo(0, prevScrollY);
      this.motion?.syncScrollImmediate(prevScrollY);
    }
    this.motion?.refreshScene();
  }

  /* ========================================================================
     Shared Product Card Template
     ======================================================================== */

  productCardHTML(p) {
    const pIdx = PRODUCTS.findIndex((item) => item.id === p.id);
    const col = getCollectionBySlug(p.collection);
    const wished = this.wishlist.includes(p.id);
    const slides = p.images.slice(0, 5);
    const hasMulti = slides.length > 1;
    return `
      <article class="product-card" data-reveal="card">
        <div class="product-media" data-go-product="${p.id}">
          <span class="product-badge" data-edit-path="products.${pIdx}.badge">${p.badge}</span>
          <button type="button" class="cms-img-edit-btn" data-edit-img-path="products.${pIdx}.images.0">🖼️ Đổi ảnh</button>
          <button type="button" class="cms-delete-prod-btn" data-cms-delete-product="${p.id}" title="Xóa sản phẩm">🗑️ Xóa</button>
          <button type="button" class="product-wishlist-btn ${wished ? 'wished' : ''}" data-toggle-wish="${p.id}" title="Yêu thích">
            ♥
          </button>
          <div class="card-slide-track" data-index="0" data-total="${slides.length}">
            ${slides
              .map(
                (src, sIdx) => `
              <img class="card-slide-img" src="${src}" alt="${p.name} ${sIdx + 1}" style="object-position:${p.imagePosition || 'center 18%'};" loading="lazy" decoding="async" />
            `
              )
              .join('')}
          </div>
          ${
            hasMulti
              ? `
            <div class="card-carousel-bar">
              <span class="card-slide-counter">1 — ${slides.length}</span>
              <div class="card-slide-arrows">
                <button type="button" class="card-slide-btn" data-card-slide-dir="-1" aria-label="Ảnh trước">‹</button>
                <button type="button" class="card-slide-btn" data-card-slide-dir="1" aria-label="Ảnh tiếp theo">›</button>
              </div>
            </div>
          `
              : ''
          }
          <div class="product-quick-actions">
            <button type="button" class="quick-action-btn quick-tryon" data-open-tryon="${p.id}">
              ✨ Mặc thử
            </button>
            <button type="button" class="quick-action-btn quick-cart" data-quick-add="${p.id}">
              + Giỏ hàng
            </button>
          </div>
        </div>
        <div class="product-info">
          <div class="product-category">${col.name}</div>
          <h3 class="product-name" data-go-product="${p.id}" data-edit-path="products.${pIdx}.name">${p.name}</h3>
          <div class="product-vi-sub" data-edit-path="products.${pIdx}.viSubtitle">${p.viSubtitle}</div>
          <div class="product-meta-row">
            <div class="product-price-box">
              <span class="product-price" data-edit-path="products.${pIdx}.price" data-edit-type="price">${formatVND(p.price)}</span>
              ${p.originalPrice ? `<span class="product-old-price" data-edit-path="products.${pIdx}.originalPrice" data-edit-type="price">${formatVND(p.originalPrice)}</span>` : ''}
            </div>
            <div class="color-dots">
              ${p.colors
                .map((c) => `<span class="color-dot" style="background:${c.hex};border-color:${c.piping};" title="${c.name}"></span>`)
                .join('')}
            </div>
          </div>
        </div>
      </article>
    `;
  }

  /* ========================================================================
     HOME PAGE
     ======================================================================== */

  renderHomePage() {
    const filteredHome =
      this.activeHomeTab === 'all'
        ? PRODUCTS
        : PRODUCTS.filter((p) => p.collection === this.activeHomeTab);

    this.appRoot.innerHTML = `
      <!-- Full-Bleed Pastel Hero Slider -->
      <section class="hero-section" data-chapter="Lookbook">
        ${HERO_SLIDES.map(
          (slide, idx) => `
          <a href="${slide.ctaHash}" class="hero-slide ${idx === this.heroIndex ? 'active' : ''}" data-slide-idx="${idx}" aria-label="${slide.title}">
            <div class="hero-triptych">
              ${slide.panels
                .map(
                  (panel, pIdx) => `
                <div class="hero-triptych-panel">
                  <button type="button" class="cms-img-edit-btn" data-edit-img-path="heroSlides.${idx}.panels.${pIdx}.src">🖼️ Đổi ảnh banner</button>
                  <img src="${panel.src}" alt="${slide.title}" style="object-position:${panel.pos || 'center 20%'};" ${idx === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />
                </div>
              `
                )
                .join('')}
            </div>
          </a>
        `
        ).join('')}
        <button type="button" class="hero-nav-btn hero-prev" id="hero-prev-btn" aria-label="Slide trước">‹</button>
        <button type="button" class="hero-nav-btn hero-next" id="hero-next-btn" aria-label="Slide sau">›</button>
        <div class="hero-dots">
          ${HERO_SLIDES.map(
            (_, idx) => `<button type="button" class="hero-dot ${idx === this.heroIndex ? 'active' : ''}" data-hero-dot="${idx}" aria-label="Slide ${idx + 1}"></button>`
          ).join('')}
        </div>
        <div class="hero-scroll-cue" id="hero-scroll-cue" title="Vuốt xuống để khám phá">
          <span class="scroll-cue-diamond">◇</span>
          <span class="scroll-cue-text">VUỐT XUỐNG</span>
          <span class="scroll-cue-line"></span>
        </div>
      </section>

      <!-- Pure GPU CSS Infinite Kinetic Typography Ribbon (Never lags or clips) -->
      <section class="kinetic-ribbon" aria-hidden="true">
        <div class="kinetic-track marquee-left">
          <div class="kinetic-group">
            <span>SOFTIES.SOUL</span><span class="k-dot">◇</span>
            <span class="k-script">softness for your soul</span><span class="k-dot">◇</span>
            <span>100% ORGANIC COTTON</span><span class="k-dot">◇</span>
            <span class="k-script">homewear &amp; sleepwear</span><span class="k-dot">◇</span>
          </div>
          <div class="kinetic-group">
            <span>SOFTIES.SOUL</span><span class="k-dot">◇</span>
            <span class="k-script">softness for your soul</span><span class="k-dot">◇</span>
            <span>100% ORGANIC COTTON</span><span class="k-dot">◇</span>
            <span class="k-script">homewear &amp; sleepwear</span><span class="k-dot">◇</span>
          </div>
        </div>
        <div class="kinetic-track kinetic-track-sub marquee-right">
          <div class="kinetic-group">
            <span>NHỮNG LINH HỒN MỀM MẠI</span><span class="k-dot">✦</span>
            <span>HOMEWEAR &amp; SLEEPWEAR</span><span class="k-dot">✦</span>
            <span>NUÔI DƯỠNG TÂM HỒN TỪ TỪNG THỚ VẢI</span><span class="k-dot">✦</span>
          </div>
          <div class="kinetic-group">
            <span>NHỮNG LINH HỒN MỀM MẠI</span><span class="k-dot">✦</span>
            <span>HOMEWEAR &amp; SLEEPWEAR</span><span class="k-dot">✦</span>
            <span>NUÔI DƯỠNG TÂM HỒN TỪ TỪNG THỚ VẢI</span><span class="k-dot">✦</span>
          </div>
        </div>
      </section>

      <!-- Gentle Brand Promises Strip -->
      <section class="values-strip">
        <div class="container values-grid">
          ${SITE_TEXT.values
            .map(
              (v, vIdx) => `
            <div class="value-item">
              <div class="value-icon">${v.icon}</div>
              <div>
                <div class="value-title" data-edit-path="siteText.values.${vIdx}.title">${v.title}</div>
                <div class="value-desc" data-edit-path="siteText.values.${vIdx}.desc">${v.desc}</div>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>

      <!-- New Arrivals / Sản Phẩm Nổi Bật -->
      <section class="section" data-chapter="Sản phẩm">
        <div class="container">
          <div class="section-header" data-reveal="text">
            <span class="section-script" data-edit-path="siteText.homeProductsScript">${SITE_TEXT.homeProductsScript}</span>
            <h2 class="section-title" data-edit-path="siteText.homeProductsTitle">${SITE_TEXT.homeProductsTitle}</h2>
            <p class="section-subtitle" data-edit-path="siteText.homeProductsSubtitle" data-edit-multiline="true">${SITE_TEXT.homeProductsSubtitle}</p>
          </div>

          <div class="filter-tabs" id="home-filter-tabs">
            <button type="button" class="filter-tab ${this.activeHomeTab === 'all' ? 'active' : ''}" data-home-tab="all">Tất cả (${PRODUCTS.length})</button>
            ${COLLECTIONS.map(
              (c) => `<button type="button" class="filter-tab ${this.activeHomeTab === c.slug ? 'active' : ''}" data-home-tab="${c.slug}">${c.name}</button>`
            ).join('')}
          </div>

          <div class="product-grid" id="home-product-grid">
            ${filteredHome.map((p) => this.productCardHTML(p)).join('')}
          </div>

          <div style="text-align:center;margin-top:42px;">
            <a href="#shop" class="btn btn-outline btn-lg">Xem Toàn Bộ Cửa Hàng →</a>
          </div>
        </div>
      </section>

      <!-- Editorial Bento Collections Showcase (Inspired by Template Grid) -->
      <section class="section" style="padding-top:16px;" data-chapter="Bộ sưu tập">
        <div class="container">
          <div class="section-header" data-reveal="text">
            <span class="section-script" data-edit-path="siteText.homeCollectionsScript">${SITE_TEXT.homeCollectionsScript}</span>
            <h2 class="section-title" data-edit-path="siteText.homeCollectionsTitle">${SITE_TEXT.homeCollectionsTitle}</h2>
            <p class="section-subtitle" data-edit-path="siteText.homeCollectionsSubtitle" data-edit-multiline="true">${SITE_TEXT.homeCollectionsSubtitle}</p>
          </div>

          <div class="bento-collections">
            ${COLLECTIONS.map(
              (c, cIdx) => `
              <div class="bento-card ${c.bentoSize === 'tall' ? 'bento-tall' : c.bentoSize === 'wide' ? 'bento-wide' : ''}" data-go-collection="${c.slug}" data-reveal="image">
                <button type="button" class="cms-img-edit-btn" data-edit-img-path="collections.${cIdx}.coverImage">🖼️ Đổi ảnh bìa</button>
                <img src="${c.coverImage}" alt="${c.name}" style="object-position:${c.coverPosition || 'center 20%'};" loading="lazy" decoding="async" />
                <div class="bento-overlay">
                  <span class="bento-season" data-edit-path="collections.${cIdx}.season">${c.season}</span>
                  <h3 class="bento-name" data-edit-path="collections.${cIdx}.name">${c.name}</h3>
                  <div class="bento-vi" data-edit-path="collections.${cIdx}.viName">${c.viName}</div>
                  <span class="bento-link">Xem bộ sưu tập →</span>
                </div>
              </div>
            `
            ).join('')}
          </div>
        </div>
      </section>

      <!-- Editorial Alternating [Photo] GIANT WORD [Photo] Strip (Reference Video 00:06–00:12) -->
      <section class="section glide-section" data-chapter="Dòng chảy Lookbook">
        <div class="container">
          <div class="glide-header" data-reveal="text">
            <div>
              <span class="section-script">Lướt ngang qua từng chất liệu &amp; cảm xúc</span>
              <h2 class="section-title" style="text-align:left;margin-bottom:4px;">Dòng Chảy Lookbook Softies</h2>
            </div>
            <div class="glide-header-actions">
              <span class="glide-hint">✋ Kéo ngang bằng chuột / vuốt tay trên ĐT</span>
              <div class="glide-nav-btns">
                <button type="button" class="glide-nav-btn" id="glide-prev-btn" aria-label="Vuốt sang trái">‹</button>
                <button type="button" class="glide-nav-btn" id="glide-next-btn" aria-label="Vuốt sang phải">›</button>
              </div>
            </div>
          </div>
        </div>

        <div class="editorial-strip-viewport">
          <div class="editorial-strip-track">
            ${[
              { word: 'SOFTNESS', product: PRODUCTS[0] },
              { word: 'COTTON', product: PRODUCTS[1] },
              { word: 'DREAMS', product: PRODUCTS[2] },
              { word: 'GENTLE', product: PRODUCTS[7] || PRODUCTS[3] },
              { word: 'PASTEL', product: PRODUCTS[5] || PRODUCTS[4] },
              { word: 'SOUL', product: PRODUCTS[3] },
            ]
              .map(
                (item, idx) => `
              <div class="strip-photo-tile" data-go-product="${item.product.id}">
                <div class="strip-photo-box">
                  <img src="${item.product.images[0]}" alt="${item.product.name}" style="object-position:${item.product.imagePosition || 'center 18%'};" loading="lazy" decoding="async" draggable="false" />
                  <button type="button" class="strip-tryon-btn" data-open-tryon="${item.product.id}">✨ Mặc thử</button>
                </div>
                <div class="strip-tile-meta">
                  <span class="strip-tile-name">${item.product.name}</span>
                  <span class="strip-tile-cta">${formatVND(item.product.price)} →</span>
                </div>
              </div>
              <div class="strip-giant-word ${idx % 2 === 1 ? 'word-pink' : 'word-blue'}">${item.word}</div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="container">
          <div class="glide-progress-track">
            <div class="glide-progress-bar" id="glide-progress-bar"></div>
          </div>
        </div>
      </section>

      <!-- Brand Soul Story & Tactile Fabric Section -->
      <section class="section soul-section" data-chapter="Linh hồn">
        <div class="container soul-layout">
          <div class="soul-visual-collage">
            <div class="soul-photo-main" style="position:relative;" data-reveal="image">
              <button type="button" class="cms-img-edit-btn" data-edit-img-path="siteText.soulMainImg">🖼️ Đổi ảnh</button>
              <img src="${SITE_TEXT.soulMainImg}" alt="softies.soul healing gift box" loading="lazy" decoding="async" />
            </div>
            <div class="soul-photo-stack">
              <div class="soul-photo-small" style="position:relative;" data-reveal="image" data-reveal-delay="120ms">
                <button type="button" class="cms-img-edit-btn" data-edit-img-path="siteText.soulSmallImg">🖼️ Đổi ảnh</button>
                <img src="${SITE_TEXT.soulSmallImg}" alt="Soft pastel cotton palette" loading="lazy" decoding="async" />
              </div>
              <div class="soul-quote-card" data-reveal="text" data-reveal-delay="180ms">
                <p data-edit-path="siteText.soulQuote" data-edit-multiline="true">${SITE_TEXT.soulQuote}</p>
                <div style="margin-top:8px;font-size:0.74rem;font-weight:600;color:var(--pink-600);">— softies.soul manifesto</div>
              </div>
            </div>
          </div>

          <div data-reveal="text">
            <span class="section-script" data-edit-path="siteText.soulScript">${SITE_TEXT.soulScript}</span>
            <h2 class="section-title" style="text-align:left;" data-edit-path="siteText.soulTitle">${SITE_TEXT.soulTitle}</h2>
            <p style="color:var(--ink-soft);font-size:0.93rem;line-height:1.8;" data-edit-path="siteText.soulBody" data-edit-multiline="true">${SITE_TEXT.soulBody}</p>

            <div class="fabric-cards">
              ${FABRIC_STORIES.map(
                (f, fIdx) => `
                <div class="fabric-card" data-reveal="text" data-reveal-delay="${fIdx * 80}ms">
                  <div class="fabric-swatch-circle" style="background:${f.swatch};border:2px solid ${f.border};"></div>
                  <div>
                    <h4><span data-edit-path="fabrics.${fIdx}.name">${f.name}</span> <span class="vi-tag" data-edit-path="fabrics.${fIdx}.viTag">${f.viTag}</span></h4>
                    <p data-edit-path="fabrics.${fIdx}.description" data-edit-multiline="true">${f.description}</p>
                    <div class="fabric-metrics" data-edit-path="fabrics.${fIdx}.metrics">${f.metrics}</div>
                  </div>
                </div>
              `
              ).join('')}
            </div>

            <div style="margin-top:26px;display:flex;gap:12px;flex-wrap:wrap;">
              <a href="#story" class="btn btn-pastel-blue">Đọc Thêm Về softies.soul</a>
              <button type="button" class="btn btn-pastel-pink" data-open-tryon="${PRODUCTS[0].id}">✨ Trải Nghiệm Mặc Thử Ảo</button>
            </div>
          </div>
        </div>
      </section>

      <!-- Editorial Testimonial Switcher (Reference Video 00:21–00:25: Counter 1 — 4 + Thumb Strip) -->
      <section class="section editorial-reviews-section" data-chapter="Cảm nhận">
        <div class="container">
          <div class="editorial-review-grid" data-reveal="text">
            <div class="editorial-review-author">
              <img id="ed-rev-avatar" src="${PRODUCTS[1].images[0]}" alt="Khách hàng softies.soul" class="ed-rev-avatar" />
              <div>
                <div id="ed-rev-name" style="font-weight:700;font-size:0.96rem;">Minh Thư</div>
                <div id="ed-rev-loc" style="font-size:0.76rem;color:var(--ink-muted);">Quận Phú Nhuận, TP.HCM</div>
              </div>
              <div class="ed-rev-counter" id="ed-rev-counter">1 — 4</div>
            </div>
            <blockquote class="editorial-review-quote" id="ed-rev-quote">
              “Mình ghé Pop-up 122 Huỳnh Văn Bánh thử xong chốt liền 2 bộ Buttercup. Chạm vào vải cotton mềm nhẹ như mây, mặc lên thấy dịu lòng hẳn sau một ngày dài đi làm.”
            </blockquote>
          </div>

          <div class="editorial-review-thumbs" id="ed-rev-thumbs">
            ${[
              {
                name: 'Minh Thư',
                loc: 'Quận Phú Nhuận, TP.HCM',
                img: PRODUCTS[1].images[0],
                quote: '“Mình ghé Pop-up 122 Huỳnh Văn Bánh thử xong chốt liền 2 bộ Buttercup. Chạm vào vải cotton mềm nhẹ như mây, mặc lên thấy dịu lòng hẳn sau một ngày dài đi làm.”',
              },
              {
                name: 'Hải Yến',
                loc: 'Hoàn Kiếm, Hà Nội',
                img: PRODUCTS[0].images[0],
                quote: '“Bộ Blueberry Stripe phối xanh phấn với hồng nhạt ngoài đời xinh xỉu! Vải cotton lụa mặc mát rượi, đóng gói thắt nơ ruy băng như một món quà chữa lành vậy.”',
              },
              {
                name: 'Ngọc Hân',
                loc: 'Hải Châu, Đà Nẵng',
                img: PRODUCTS[2].images[0],
                quote: '“Mặc bộ Rosie Pyjama chụp hình buổi sáng ở nhà mà ai cũng hỏi mua ở đâu. Đường may bọc gọn gàng, cúc bọc vải siêu tinh tế và thoáng cực kỳ.”',
              },
              {
                name: 'An Nhiên',
                loc: 'TP. Đà Lạt, Lâm Đồng',
                img: (PRODUCTS[7] || PRODUCTS[3]).images[0],
                quote: '“Dove Dress thêu hoa 2 lớp lót xô mềm mặc đi cà phê hay ở nhà đều nhẹ bẫng. Đúng tinh thần những linh hồn mềm mại mà softies.soul gửi gắm.”',
              },
            ]
              .map(
                (rev, rIdx) => `
              <button type="button" class="ed-rev-thumb ${rIdx === 0 ? 'active' : ''}" data-ed-rev="${rIdx}" data-rev-name="${rev.name}" data-rev-loc="${rev.loc}" data-rev-img="${rev.img}" data-rev-quote="${rev.quote.replace(/"/g, '&quot;')}">
                <img src="${rev.img}" alt="${rev.name}" loading="lazy" decoding="async" />
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      </section>
    `;

    // Bind Hero Slider
    const goSlide = (idx) => {
      this.heroIndex = (idx + HERO_SLIDES.length) % HERO_SLIDES.length;
      document.querySelectorAll('.hero-slide').forEach((s, i) => s.classList.toggle('active', i === this.heroIndex));
      document.querySelectorAll('.hero-dot').forEach((d, i) => d.classList.toggle('active', i === this.heroIndex));
    };

    document.getElementById('hero-prev-btn')?.addEventListener('click', () => goSlide(this.heroIndex - 1));
    document.getElementById('hero-next-btn')?.addEventListener('click', () => goSlide(this.heroIndex + 1));
    document.querySelectorAll('[data-hero-dot]').forEach((dot) => {
      dot.addEventListener('click', () => goSlide(parseInt(dot.dataset.heroDot, 10)));
    });
    this.heroTimer = setInterval(() => goSlide(this.heroIndex + 1), 6200);

    document.getElementById('hero-scroll-cue')?.addEventListener('click', () => {
      this.motion?.scrollToTarget(window.innerHeight * 0.85);
    });

    // Bind Home Filter Tabs
    document.querySelectorAll('[data-home-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.activeHomeTab = tab.dataset.homeTab;
        const list =
          this.activeHomeTab === 'all'
            ? PRODUCTS
            : PRODUCTS.filter((p) => p.collection === this.activeHomeTab);
        document.querySelectorAll('[data-home-tab]').forEach((t) =>
          t.classList.toggle('active', t.dataset.homeTab === this.activeHomeTab)
        );
        const grid = document.getElementById('home-product-grid');
        if (grid) {
          grid.innerHTML = list.map((p) => this.productCardHTML(p)).join('');
          this.editor?.refreshEditableMarkers();
          this.motion?.setupEditorialReveals();
        }
      });
    });

    // Bind Editorial Testimonial Thumbnail Switcher (00:21–00:25)
    document.querySelectorAll('[data-ed-rev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.edRev, 10);
        const quoteEl = document.getElementById('ed-rev-quote');
        const nameEl = document.getElementById('ed-rev-name');
        const locEl = document.getElementById('ed-rev-loc');
        const avEl = document.getElementById('ed-rev-avatar');
        const cntEl = document.getElementById('ed-rev-counter');

        document.querySelectorAll('[data-ed-rev]').forEach((b) => b.classList.toggle('active', b === btn));
        if (quoteEl) {
          quoteEl.classList.remove('quote-wipe-in');
          void quoteEl.offsetWidth;
          quoteEl.textContent = btn.dataset.revQuote;
          quoteEl.classList.add('quote-wipe-in');
        }
        if (nameEl) nameEl.textContent = btn.dataset.revName;
        if (locEl) locEl.textContent = btn.dataset.revLoc;
        if (avEl) avEl.src = btn.dataset.revImg;
        if (cntEl) cntEl.textContent = `${idx + 1} — 4`;
      });
    });
  }

  /* ========================================================================
     SHOP PAGE
     ======================================================================== */

  renderShopPage() {
    const categories = ['all', ...new Set(PRODUCTS.map((p) => p.category))];

    const getFiltered = () => {
      let list = [...PRODUCTS];
      if (this.shopFilters.collection !== 'all') {
        list = list.filter((p) => p.collection === this.shopFilters.collection);
      }
      if (this.shopFilters.category !== 'all') {
        list = list.filter((p) => p.category === this.shopFilters.category);
      }
      if (this.shopFilters.sort === 'price-asc') list.sort((a, b) => a.price - b.price);
      if (this.shopFilters.sort === 'price-desc') list.sort((a, b) => b.price - a.price);
      return list;
    };

    this.appRoot.innerHTML = `
      <section class="section" style="padding-top:44px;">
        <div class="container">
          <div class="section-header" style="margin-bottom:32px;">
            <span class="section-script">softies.soul boutique</span>
            <h1 class="section-title">Tất Cả Sản Phẩm</h1>
            <p class="section-subtitle">Chọn bộ đồ mềm mại nhất để ôm ấp linh hồn bạn đêm nay.</p>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;margin-bottom:28px;padding:16px 20px;background:var(--surface);border-radius:var(--radius-md);border:1px solid var(--border-soft);">
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              ${categories
                .map(
                  (cat) => `<button type="button" class="filter-tab ${this.shopFilters.category === cat ? 'active' : ''}" data-shop-cat="${cat}">${cat === 'all' ? 'Tất cả kiểu dáng' : cat}</button>`
                )
                .join('')}
            </div>

            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <select class="input-field" id="shop-collection-select" style="width:auto;padding:8px 14px;">
                <option value="all">Mọi bộ sưu tập</option>
                ${COLLECTIONS.map(
                  (c) => `<option value="${c.slug}" ${this.shopFilters.collection === c.slug ? 'selected' : ''}>${c.name} — ${c.viName}</option>`
                ).join('')}
              </select>

              <select class="input-field" id="shop-sort-select" style="width:auto;padding:8px 14px;">
                <option value="featured" ${this.shopFilters.sort === 'featured' ? 'selected' : ''}>Nổi bật nhất</option>
                <option value="price-asc" ${this.shopFilters.sort === 'price-asc' ? 'selected' : ''}>Giá tăng dần</option>
                <option value="price-desc" ${this.shopFilters.sort === 'price-desc' ? 'selected' : ''}>Giá giảm dần</option>
              </select>
            </div>
          </div>

          <div class="product-grid" id="shop-product-grid">
            ${getFiltered().map((p) => this.productCardHTML(p)).join('')}
          </div>
        </div>
      </section>
    `;

    const refresh = () => {
      const grid = document.getElementById('shop-product-grid');
      const items = getFiltered();
      if (grid) {
        grid.innerHTML = items.length
          ? items.map((p) => this.productCardHTML(p)).join('')
          : `<div style="grid-column:1/-1;text-align:center;padding:48px;color:var(--ink-soft);">Chưa có sản phẩm nào khớp bộ lọc này.</div>`;
        this.editor?.refreshEditableMarkers();
      }
    };

    document.querySelectorAll('[data-shop-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopFilters.category = btn.dataset.shopCat;
        document.querySelectorAll('[data-shop-cat]').forEach((b) =>
          b.classList.toggle('active', b.dataset.shopCat === this.shopFilters.category)
        );
        refresh();
      });
    });

    document.getElementById('shop-collection-select')?.addEventListener('change', (e) => {
      this.shopFilters.collection = e.target.value;
      refresh();
    });
    document.getElementById('shop-sort-select')?.addEventListener('change', (e) => {
      this.shopFilters.sort = e.target.value;
      refresh();
    });
  }

  /* ========================================================================
     COLLECTIONS OVERVIEW & DEDICATED COLLECTION PAGE
     ======================================================================== */

  renderCollectionsOverview() {
    this.appRoot.innerHTML = `
      <section class="section" style="padding-top:46px;">
        <div class="container">
          <div class="section-header">
            <span class="section-script">Thư viện cảm xúc bằng vải bông</span>
            <h1 class="section-title">Các Bộ Sưu Tập Của softies.soul</h1>
            <p class="section-subtitle">
              Mỗi bộ sưu tập mang một bảng màu pastel, một chất vải và một nhịp điệu chữa lành riêng.
            </p>
          </div>

          <div style="display:grid;gap:28px;">
            ${COLLECTIONS.map((col, idx) => {
              const count = PRODUCTS.filter((p) => p.collection === col.slug).length;
              return `
                <article style="display:grid;grid-template-columns:${idx % 2 === 0 ? '1fr 1.15fr' : '1.15fr 1fr'};gap:32px;align-items:center;padding:28px;border-radius:var(--radius-lg);background:${col.themeBg};border:1px solid var(--border-soft);box-shadow:var(--shadow-xs);">
                  <div style="order:${idx % 2 === 0 ? 1 : 2};border-radius:var(--radius-md);overflow:hidden;aspect-ratio:4/3;box-shadow:var(--shadow-sm);cursor:pointer;position:relative;" data-go-collection="${col.slug}">
                    <button type="button" class="cms-img-edit-btn" data-edit-img-path="collections.${idx}.bannerImage">🖼️ Đổi ảnh</button>
                    <img src="${col.bannerImage}" alt="${col.name}" style="width:100%;height:100%;object-fit:cover;object-position:${col.coverPosition || 'center 22%'};" />
                  </div>
                  <div style="order:${idx % 2 === 0 ? 2 : 1};padding:8px;">
                    <span class="hero-eyebrow" style="margin-bottom:12px;"><span data-edit-path="collections.${idx}.season">${col.season}</span> • ${count} sản phẩm</span>
                    <h2 style="font-size:1.9rem;margin-bottom:4px;" data-edit-path="collections.${idx}.name">${col.name}</h2>
                    <div class="script-accent" style="font-size:1.5rem;color:var(--pink-600);margin-bottom:12px;" data-edit-path="collections.${idx}.viName">${col.viName}</div>
                    <p style="color:var(--ink-soft);font-size:0.92rem;margin-bottom:16px;" data-edit-path="collections.${idx}.story" data-edit-multiline="true">${col.story}</p>
                    <div style="font-size:0.8rem;color:var(--blue-600);font-weight:600;margin-bottom:14px;">☁ Chất liệu: <span data-edit-path="collections.${idx}.fabricHighlight">${col.fabricHighlight}</span></div>
                    <div class="collection-palette" style="margin-top:0;margin-bottom:22px;">
                      <span style="font-size:0.76rem;color:var(--ink-muted);">Bảng màu:</span>
                      ${col.palette.map((hex) => `<span class="palette-swatch" style="background:${hex};"></span>`).join('')}
                    </div>
                    <a href="#collection/${col.slug}" class="btn btn-primary">Bước Vào Bộ Sưu Tập →</a>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      </section>
    `;
  }

  renderCollectionDetail(slug) {
    const col = getCollectionBySlug(slug);
    const cIdx = COLLECTIONS.findIndex((c) => c.slug === col.slug);
    const items = PRODUCTS.filter((p) => p.collection === col.slug);

    this.appRoot.innerHTML = `
      <section class="collection-hero" style="background:${col.themeBg};">
        <button type="button" class="cms-img-edit-btn" data-edit-img-path="collections.${cIdx}.bannerImage">🖼️ Đổi ảnh nền bộ sưu tập</button>
        <img class="collection-hero-bg" src="${col.bannerImage}" alt="${col.name}" style="object-position:${col.coverPosition || 'center 25%'};" />
        <div class="container collection-hero-content">
          <div class="breadcrumb">
            <a href="#home">Trang chủ</a> <span>/</span>
            <a href="#collections">Bộ sưu tập</a> <span>/</span>
            <strong style="color:var(--ink);">${col.name}</strong>
          </div>
          <span class="hero-eyebrow" data-edit-path="collections.${cIdx}.season">${col.season}</span>
          <h1 style="font-size:clamp(2rem,4vw,3rem);line-height:1.18;margin-bottom:6px;" data-edit-path="collections.${cIdx}.name">${col.name}</h1>
          <div class="script-accent" style="font-size:1.75rem;color:var(--pink-600);margin-bottom:14px;" data-edit-path="collections.${cIdx}.viName">${col.viName}</div>
          <p style="color:var(--ink-soft);font-size:0.96rem;line-height:1.8;max-width:620px;" data-edit-path="collections.${cIdx}.story" data-edit-multiline="true">${col.story}</p>
          <div style="margin-top:14px;font-size:0.84rem;font-weight:600;color:var(--blue-600);">☁ Chất liệu chủ đạo: <span data-edit-path="collections.${cIdx}.fabricHighlight">${col.fabricHighlight}</span></div>
          <div class="collection-palette">
            <span style="font-size:0.78rem;color:var(--ink-soft);font-weight:500;">Bảng màu pastel:</span>
            ${col.palette.map((hex) => `<span class="palette-swatch" style="background:${hex};" title="${hex}"></span>`).join('')}
          </div>
        </div>
      </section>

      <section class="section" style="padding-top:46px;">
        <div class="container">
          <div class="collection-switcher">
            ${COLLECTIONS.map(
              (c) => `
              <a href="#collection/${c.slug}" class="filter-tab ${c.slug === col.slug ? 'active' : ''}">
                ${c.name} • ${c.viName}
              </a>
            `
            ).join('')}
          </div>

          <div class="product-grid">
            ${items.map((p) => this.productCardHTML(p)).join('')}
          </div>
        </div>
      </section>
    `;
  }

  /* ========================================================================
     DEDICATED PRODUCT DETAIL PAGE (With Virtual Try-On Inside Each Product)
     ======================================================================== */

  renderProductDetail(productId) {
    const p = getProductById(productId);
    const pIdx = PRODUCTS.findIndex((item) => item.id === p.id);
    const col = getCollectionBySlug(p.collection);
    const related = PRODUCTS.filter((item) => item.id !== p.id).slice(0, 4);

    let selectedColorIdx = 0;
    let selectedSize = p.sizes[0] || 'Freesize';
    let giftWrap = true;

    this.appRoot.innerHTML = `
      <section class="section" style="padding-top:38px;">
        <div class="container">
          <div class="breadcrumb">
            <a href="#home">Trang chủ</a> <span>/</span>
            <a href="#collection/${col.slug}">${col.name}</a> <span>/</span>
            <strong style="color:var(--ink);">${p.name}</strong>
          </div>

          <div class="pdp-grid">
            <!-- Left: Multi-angle Gallery -->
            <div class="pdp-gallery">
              <div class="pdp-main-img-wrap">
                <button type="button" class="cms-img-edit-btn" id="pdp-edit-main-img-btn" data-edit-img-path="products.${pIdx}.images.0">🖼️ Đổi ảnh này</button>
                <img id="pdp-main-image" src="${p.images[0]}" alt="${p.name}" style="object-position:${p.imagePosition || 'center 18%'};" />
                <button type="button" class="pdp-tryon-floating" id="pdp-floating-tryon">
                  ✨ Mặc Thử Bộ Này
                </button>
              </div>
              <div class="pdp-thumbs">
                ${p.images
                  .map(
                    (src, idx) => `
                  <button type="button" class="pdp-thumb ${idx === 0 ? 'active' : ''}" data-thumb-src="${src}" data-thumb-idx="${idx}">
                    <img src="${src}" alt="${p.name} góc ${idx + 1}" style="object-position:${p.imagePosition || 'center 20%'};" />
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>

            <!-- Right: Product Info & Purchase Controls -->
            <div>
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
                <a href="#collection/${col.slug}" style="font-size:0.78rem;font-weight:600;color:var(--blue-600);background:var(--blue-50);padding:4px 12px;border-radius:999px;">
                  ☁ ${col.name}
                </a>
                <span style="font-size:0.8rem;color:var(--pink-600);font-weight:600;">★ ${p.rating.toFixed(1)} (${p.reviewCount} đánh giá)</span>
              </div>

              <h1 style="font-size:clamp(1.65rem,3vw,2.2rem);line-height:1.25;margin-bottom:4px;" data-edit-path="products.${pIdx}.name">${p.name}</h1>
              <div style="font-size:0.95rem;color:var(--ink-soft);margin-bottom:14px;" data-edit-path="products.${pIdx}.viSubtitle">${p.viSubtitle}</div>

              <div style="display:flex;align-items:baseline;gap:12px;margin-bottom:8px;">
                <span style="font-size:1.7rem;font-weight:700;color:var(--pink-600);" data-edit-path="products.${pIdx}.price" data-edit-type="price">${formatVND(p.price)}</span>
                ${p.originalPrice ? `<span style="font-size:1rem;color:var(--ink-muted);text-decoration:line-through;" data-edit-path="products.${pIdx}.originalPrice" data-edit-type="price">${formatVND(p.originalPrice)}</span>` : ''}
                ${p.originalPrice && p.originalPrice > p.price ? `<span style="font-size:0.74rem;font-weight:600;padding:3px 10px;border-radius:999px;background:var(--pink-100);color:var(--pink-600);">Tiết kiệm ${formatVND(p.originalPrice - p.price)}</span>` : ''}
              </div>

              <div class="pdp-soul-box">
                <div style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.12em;color:var(--pink-600);font-weight:600;margin-bottom:4px;">Lời nhắn từ softies.soul</div>
                <p data-edit-path="products.${pIdx}.soulNote" data-edit-multiline="true">${p.soulNote}</p>
              </div>

              <!-- Softness & Breathability Tactile Meters -->
              <div class="softness-meters">
                <div class="meter-box">
                  <div class="meter-label"><span>Độ mềm mịn trên da</span><span>${p.softness}/100</span></div>
                  <div class="meter-bar"><div class="meter-fill" style="width:${p.softness}%"></div></div>
                </div>
                <div class="meter-box">
                  <div class="meter-label"><span>Độ thoáng khí</span><span>${p.breathability}/100</span></div>
                  <div class="meter-bar"><div class="meter-fill" style="width:${p.breathability}%"></div></div>
                </div>
              </div>

              <!-- Color Selection -->
              <div class="option-group">
                <div class="option-label">
                  <span>Màu sắc vải</span>
                  <span id="pdp-selected-color-label" style="color:var(--pink-600);font-weight:500;">${p.colors[0].name}</span>
                </div>
                <div class="color-pills">
                  ${p.colors
                    .map(
                      (c, idx) => `
                    <button type="button" class="color-pill ${idx === 0 ? 'active' : ''}" data-pdp-color="${idx}">
                      <span class="color-dot" style="background:${c.hex};border-color:${c.piping};"></span>
                      <span>${c.name}</span>
                    </button>
                  `
                    )
                    .join('')}
                </div>
              </div>

              <!-- Size Selection -->
              <div class="option-group">
                <div class="option-label">
                  <span>Chọn kích cỡ (${p.fitType})</span>
                  <button type="button" id="pdp-size-advisor-trigger" style="font-size:0.78rem;color:var(--blue-600);text-decoration:underline;">Tư vấn size bằng Mặc Thử Ảo ✨</button>
                </div>
                <div class="size-pills">
                  ${p.sizes
                    .map(
                      (sz) => `<button type="button" class="size-pill ${sz === selectedSize ? 'active' : ''}" data-pdp-size="${sz}">${sz}</button>`
                    )
                    .join('')}
                </div>
                <div style="font-size:0.75rem;color:var(--ink-muted);margin-top:8px;">
                  Size S: 42–50kg • Size M: 50–58kg • Size L: 58–68kg (Phom rộng thoải mái)
                </div>
              </div>

              <!-- Gift Wrap Toggle -->
              <label class="gift-toggle">
                <input type="checkbox" id="pdp-gift-checkbox" checked />
                <span><strong>Gói hộp quà softies.soul miễn phí (+0₫)</strong> — Kèm giấy lụa pastel & thiệp viết tay dịu dàng</span>
              </label>

              <!-- Primary Purchase Buttons -->
              <div class="pdp-actions">
                <button type="button" class="btn btn-primary btn-lg" id="pdp-add-cart-btn">Thêm Vào Giỏ Hàng</button>
                <button type="button" class="btn btn-pastel-pink btn-lg" id="pdp-buy-now-btn">Mua Ngay</button>
              </div>

              <!-- Dedicated Virtual Try-On Button -->
              <button type="button" class="btn btn-lg pdp-tryon-cta" id="pdp-main-tryon-btn">
                ✨ Mở Phòng Mặc Thử Ảo (Tải ảnh của bạn / Camera / Dáng mẫu)
              </button>

              <!-- Fabric & Craftsmanship Details -->
              <div style="padding:20px;background:var(--surface);border-radius:var(--radius-md);border:1px solid var(--border-soft);margin-bottom:22px;">
                <h3 style="font-size:0.96rem;margin-bottom:4px;">Chất liệu & Đường may tinh tế</h3>
                <div style="font-size:0.82rem;color:var(--blue-600);font-weight:600;margin-bottom:10px;">☁ <span data-edit-path="products.${pIdx}.fabric">${p.fabric}</span></div>
                <ul class="pdp-detail-list">
                  ${p.details.map((d, dIdx) => `<li><span data-edit-path="products.${pIdx}.details.${dIdx}">${d}</span></li>`).join('')}
                </ul>
              </div>

              <!-- Customer Reviews -->
              <div style="padding:20px;background:var(--bg-blush-wash);border-radius:var(--radius-md);border:1px solid var(--border-pink);">
                <h3 style="font-size:0.96rem;margin-bottom:12px;">Cảm nhận từ những linh hồn mềm mại (${p.reviews.length})</h3>
                <div style="display:grid;gap:12px;">
                  ${p.reviews
                    .map(
                      (r) => `
                    <div style="background:var(--surface);padding:14px;border-radius:14px;border:1px solid rgba(247,199,218,0.28);">
                      <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:4px;">
                        <strong>${r.author}</strong>
                        <span style="color:var(--pink-500);">${'★'.repeat(r.rating)} <span style="color:var(--ink-muted);">${r.date}</span></span>
                      </div>
                      <p style="font-size:0.83rem;color:var(--ink-soft);">${r.comment}</p>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>
            </div>
          </div>

          <!-- Related Products -->
          <div style="margin-top:76px;">
            <div class="section-header" style="margin-bottom:32px;">
              <span class="section-script">Có thể bạn cũng sẽ phải lòng</span>
              <h2 class="section-title">Gợi Ý Dịu Nhẹ Khác</h2>
            </div>
            <div class="product-grid">
              ${related.map((item) => this.productCardHTML(item)).join('')}
            </div>
          </div>
        </div>
      </section>
    `;

    // Bind gallery thumbnails
    document.querySelectorAll('.pdp-thumb').forEach((thumb) => {
      thumb.addEventListener('click', () => {
        const mainImg = document.getElementById('pdp-main-image');
        if (mainImg) mainImg.src = thumb.dataset.thumbSrc;
        const editImgBtn = document.getElementById('pdp-edit-main-img-btn');
        if (editImgBtn && thumb.dataset.thumbIdx != null) {
          editImgBtn.dataset.editImgPath = `products.${pIdx}.images.${thumb.dataset.thumbIdx}`;
        }
        document.querySelectorAll('.pdp-thumb').forEach((t) => t.classList.remove('active'));
        thumb.classList.add('active');
      });
    });

    // Bind color selection
    document.querySelectorAll('[data-pdp-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedColorIdx = parseInt(btn.dataset.pdpColor, 10);
        document.querySelectorAll('[data-pdp-color]').forEach((b) =>
          b.classList.toggle('active', parseInt(b.dataset.pdpColor, 10) === selectedColorIdx)
        );
        const lbl = document.getElementById('pdp-selected-color-label');
        if (lbl) lbl.textContent = p.colors[selectedColorIdx].name;
      });
    });

    // Bind size selection
    document.querySelectorAll('[data-pdp-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSize = btn.dataset.pdpSize;
        document.querySelectorAll('[data-pdp-size]').forEach((b) =>
          b.classList.toggle('active', b.dataset.pdpSize === selectedSize)
        );
      });
    });

    document.getElementById('pdp-gift-checkbox')?.addEventListener('change', (e) => {
      giftWrap = e.target.checked;
    });

    const openThisTryOn = () => this.tryOn.open(p.id, selectedColorIdx);
    document.getElementById('pdp-main-tryon-btn')?.addEventListener('click', openThisTryOn);
    document.getElementById('pdp-floating-tryon')?.addEventListener('click', openThisTryOn);
    document.getElementById('pdp-size-advisor-trigger')?.addEventListener('click', openThisTryOn);

    document.getElementById('pdp-add-cart-btn')?.addEventListener('click', () => {
      this.addToCart(p.id, selectedSize, p.colors[selectedColorIdx].name, 1, giftWrap);
    });

    document.getElementById('pdp-buy-now-btn')?.addEventListener('click', () => {
      this.addToCart(p.id, selectedSize, p.colors[selectedColorIdx].name, 1, giftWrap);
      this.closeCart();
      window.location.hash = '#checkout';
    });
  }

  /* ========================================================================
     BRAND STORY PAGE
     ======================================================================== */

  renderStoryPage() {
    this.appRoot.innerHTML = `
      <section class="section" style="padding-top:48px;">
        <div class="container">
          <div style="max-width:820px;margin:0 auto 56px;text-align:center;">
            <span class="section-script" style="font-size:2rem;" data-edit-path="siteText.storyScript">${SITE_TEXT.storyScript}</span>
            <h1 class="section-title" style="font-size:clamp(2rem,4vw,2.85rem);" data-edit-path="siteText.storyTitle">${SITE_TEXT.storyTitle}</h1>
            <p style="font-size:1rem;color:var(--ink-soft);line-height:1.9;margin-top:16px;" data-edit-path="siteText.storyIntro" data-edit-multiline="true">${SITE_TEXT.storyIntro}</p>
          </div>

          <div class="soul-layout" style="margin-bottom:64px;">
            <div style="border-radius:var(--radius-lg);overflow:hidden;box-shadow:var(--shadow-md);border:6px solid var(--white);position:relative;">
              <button type="button" class="cms-img-edit-btn" data-edit-img-path="siteText.storyHeroImg">🖼️ Đổi ảnh</button>
              <img src="${SITE_TEXT.storyHeroImg}" alt="softies.soul rack of cotton pyjamas" style="width:100%;aspect-ratio:4/3;object-fit:cover;object-position:center 35%;" />
            </div>
            <div>
              <span class="section-script">Triết lý 3 sắc màu pastel</span>
              <h2 class="section-title" style="text-align:left;font-size:1.75rem;">Xanh Bầu Trời • Trắng Bông Mây • Hồng Dịu Dàng</h2>
              <p style="color:var(--ink-soft);font-size:0.93rem;line-height:1.85;margin-bottom:18px;">
                Bảng màu đặc trưng của softies.soul được pha trộn từ ba sắc thái chữa lành nhất:
              </p>
              <div style="display:grid;gap:12px;">
                <div style="padding:14px 18px;border-radius:16px;background:var(--blue-50);border:1px solid var(--blue-200);">
                  <strong style="color:var(--blue-600);">☁ Xanh Pastel (Sky Whisper):</strong> Sự tĩnh tại, hít thở sâu và khoảng trời rộng mở trong tâm trí.
                </div>
                <div style="padding:14px 18px;border-radius:16px;background:var(--surface);border:1px solid var(--border-soft);">
                  <strong>🤍 Trắng Sữa (Pure Cotton):</strong> Sự tinh khôi, nguyên bản và lành tính trên từng thớ bông tự nhiên.
                </div>
                <div style="padding:14px 18px;border-radius:16px;background:var(--pink-50);border:1px solid var(--pink-200);">
                  <strong style="color:var(--pink-600);">🌸 Hồng Phấn (Petal Hug):</strong> Lòng trắc ẩn, sự ngọt ngào và cái ôm tự yêu thương chính mình.
                </div>
              </div>
            </div>
          </div>

          <div style="background:var(--surface);border-radius:var(--radius-lg);padding:40px 32px;border:1px solid var(--border-soft);text-align:center;">
            <span class="section-script" style="font-size:1.7rem;">Ghé thăm Pop-up của tụi mình</span>
            <h2 style="font-size:1.55rem;margin-bottom:10px;">softies.soul Pop-up — Quận Phú Nhuận, TP. Hồ Chí Minh</h2>
            <p style="color:var(--ink-soft);margin-bottom:22px;">📍 ${BRAND_INFO.atelierAddress} • ☎ ${BRAND_INFO.hotline}</p>
            <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
              <a href="#shop" class="btn btn-primary">Mua Sắm Ngay</a>
              <a href="${BRAND_INFO.instagram}" target="_blank" rel="noopener" class="btn btn-pastel-pink">Instagram @softies.soul</a>
              <a href="${BRAND_INFO.facebook}" target="_blank" rel="noopener" class="btn btn-pastel-blue">Facebook Softies.soul</a>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  /* ========================================================================
     CHECKOUT PAGE: AUTOMATIC GEOLOCATION MAP + 5 PAYMENT METHODS
     ======================================================================== */

  renderCheckoutPage() {
    if (!this.cart.length && !this.checkoutState.lastOrder) {
      this.appRoot.innerHTML = `
        <section class="section">
          <div class="container" style="max-width:620px;text-align:center;padding:48px 24px;background:var(--surface);border-radius:var(--radius-lg);border:1px solid var(--border-soft);box-shadow:var(--shadow-sm);">
            <div style="font-size:3rem;margin-bottom:12px;">☁️</div>
            <h1 class="section-title" style="font-size:1.75rem;">Giỏ hàng của bạn đang trống</h1>
            <p style="color:var(--ink-soft);margin-bottom:24px;">Hãy chọn ít nhất 1 bộ pijama softies.soul trước khi định vị bản đồ và thanh toán nhé.</p>
            <a href="#shop" class="btn btn-primary btn-lg">Quay Lại Cửa Hàng</a>
          </div>
        </section>
      `;
      return;
    }

    const { subtotal, discount, shipping, grandTotal } = this.computeTotals();
    const orderCode = this.checkoutState.orderCode;

    this.appRoot.innerHTML = `
      <section class="section" style="padding-top:38px;">
        <div class="container">
          <div class="breadcrumb">
            <a href="#home">Trang chủ</a> <span>/</span>
            <strong style="color:var(--ink);">Thanh toán & Định vị giao hàng</strong>
          </div>

          <div style="margin-bottom:28px;">
            <span class="section-script">Chỉ còn một bước nữa để nhận món quà mềm mại</span>
            <h1 class="section-title" style="text-align:left;margin-bottom:6px;">Đặt Hàng & Thanh Toán</h1>
          </div>

          <div class="checkout-grid">
            <!-- Left Column: Info + Auto Map + Payment Methods -->
            <div>
              <!-- Step 1: Customer Details -->
              <div class="checkout-card">
                <h2 class="checkout-card-title">
                  <span class="step-badge">1</span> Thông tin người nhận
                </h2>
                <div class="form-grid-2">
                  <div class="form-group">
                    <label for="checkout-name">Họ và tên *</label>
                    <input class="input-field" id="checkout-name" type="text" placeholder="Nguyễn Minh Thư" required />
                  </div>
                  <div class="form-group">
                    <label for="checkout-phone">Số điện thoại *</label>
                    <input class="input-field" id="checkout-phone" type="tel" placeholder="0909 123 456" required />
                  </div>
                </div>
                <div class="form-grid-2">
                  <div class="form-group">
                    <label for="checkout-email">Email nhận hóa đơn</label>
                    <input class="input-field" id="checkout-email" type="email" placeholder="ban@email.com" />
                  </div>
                  <div class="form-group">
                    <label for="checkout-gift-note">Lời nhắn viết tay lên thiệp (Miễn phí)</label>
                    <input class="input-field" id="checkout-gift-note" type="text" placeholder="Chúc bạn luôn ngủ thật ngon nhé..." />
                  </div>
                </div>
              </div>

              <!-- Step 2: Automatic Map Geolocation -->
              <div class="checkout-card">
                <h2 class="checkout-card-title">
                  <span class="step-badge">2</span> Định vị bản đồ giao hàng tự động
                </h2>

                <div class="map-toolbar">
                  <button type="button" class="btn btn-primary btn-sm" id="btn-auto-locate">
                    📍 Định vị vị trí của tôi tự động
                  </button>
                  <div class="map-search-wrap">
                    <input class="input-field" id="map-search-input" type="text" placeholder="Tìm tên đường, chung cư, quận..." style="padding:8px 14px;" />
                    <button type="button" class="btn btn-pastel-blue btn-sm" id="btn-map-search">Tìm</button>
                  </div>
                </div>

                <div class="quick-cities">
                  <span style="font-size:0.75rem;color:var(--ink-muted);align-self:center;">Chọn nhanh:</span>
                  <button type="button" class="city-pill" data-quick-city="hcm">Quận 1, TP.HCM</button>
                  <button type="button" class="city-pill" data-quick-city="hanoi">Hoàn Kiếm, Hà Nội</button>
                  <button type="button" class="city-pill" data-quick-city="danang">Hải Châu, Đà Nẵng</button>
                  <button type="button" class="city-pill" data-quick-city="dalat">TP. Đà Lạt</button>
                </div>

                <div id="checkout-map"></div>

                <div class="map-status-banner">
                  <span id="map-status-text">Chạm vào bản đồ, kéo ghim tim hoặc bấm <strong>Định vị tự động</strong> để điền địa chỉ.</span>
                  <span id="map-distance-metric" style="font-weight:600;color:var(--blue-600);"></span>
                </div>

                <div class="form-group">
                  <label for="checkout-address">Địa chỉ giao hàng chi tiết (Tự điền từ bản đồ) *</label>
                  <input class="input-field" id="checkout-address" type="text" placeholder="Số nhà, tên đường, phường/xã, quận/huyện..." required />
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label for="checkout-city">Tỉnh / Thành phố</label>
                  <input class="input-field" id="checkout-city" type="text" placeholder="TP. Hồ Chí Minh" />
                </div>
              </div>

              <!-- Step 3: Payment Methods -->
              <div class="checkout-card">
                <h2 class="checkout-card-title">
                  <span class="step-badge">3</span> Phương thức thanh toán
                </h2>

                <div class="payment-methods" id="payment-methods-list">
                  <!-- VietQR -->
                  <div class="payment-option ${this.checkoutState.paymentMethod === 'vietqr' ? 'selected' : ''}" data-pay="vietqr">
                    <div class="payment-option-head">
                      <span class="payment-radio"></span>
                      <div style="flex:1;">
                        <strong>Chuyển khoản Ngân hàng (VietQR 24/7)</strong>
                        <div style="font-size:0.77rem;color:var(--ink-soft);">Quét mã QR tự động điền số tiền & nội dung • Xác nhận tức thì</div>
                      </div>
                      <span style="font-size:0.72rem;font-weight:700;padding:4px 10px;border-radius:999px;background:var(--blue-100);color:var(--blue-600);">Khuyên dùng</span>
                    </div>
                    <div class="payment-details-panel">
                      <div class="qr-payment-box">
                        <div class="qr-canvas-box">
                          <canvas id="qr-vietqr-canvas" width="136" height="136"></canvas>
                        </div>
                        <div style="font-size:0.82rem;display:grid;gap:5px;">
                          <div>Ngân hàng: <strong>Vietcombank — CN Sài Gòn</strong></div>
                          <div>Chủ tài khoản: <strong>SOFTIES SOUL STUDIO</strong></div>
                          <div>Số tài khoản: <strong>1028 456 8899</strong> <button type="button" class="city-pill" data-copy="10284568899">Sao chép</button></div>
                          <div>Số tiền: <strong class="checkout-live-total" style="color:var(--pink-600);">${formatVND(grandTotal)}</strong></div>
                          <div>Nội dung CK: <strong>${orderCode}</strong> <button type="button" class="city-pill" data-copy="${orderCode}">Sao chép</button></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- MoMo -->
                  <div class="payment-option ${this.checkoutState.paymentMethod === 'momo' ? 'selected' : ''}" data-pay="momo">
                    <div class="payment-option-head">
                      <span class="payment-radio"></span>
                      <div style="flex:1;">
                        <strong>Ví điện tử MoMo</strong>
                        <div style="font-size:0.77rem;color:var(--ink-soft);">Quét mã thanh toán nhanh bằng ứng dụng MoMo</div>
                      </div>
                      <span style="font-size:0.74rem;font-weight:700;color:#b0006d;background:#fce4f2;padding:4px 10px;border-radius:999px;">MoMo</span>
                    </div>
                    <div class="payment-details-panel">
                      <div class="qr-payment-box">
                        <div class="qr-canvas-box" style="border-color:#f3a8d3;">
                          <canvas id="qr-momo-canvas" width="136" height="136"></canvas>
                        </div>
                        <div style="font-size:0.82rem;display:grid;gap:5px;">
                          <div>Ví nhận: <strong>0908 424 889 (softies.soul)</strong></div>
                          <div>Số tiền: <strong class="checkout-live-total" style="color:#b0006d;">${formatVND(grandTotal)}</strong></div>
                          <div>Lời nhắn: <strong>${orderCode}</strong></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- ZaloPay / VNPay -->
                  <div class="payment-option ${this.checkoutState.paymentMethod === 'vnpay' ? 'selected' : ''}" data-pay="vnpay">
                    <div class="payment-option-head">
                      <span class="payment-radio"></span>
                      <div style="flex:1;">
                        <strong>VNPay QR / ZaloPay</strong>
                        <div style="font-size:0.77rem;color:var(--ink-soft);">Hỗ trợ hơn 35 ứng dụng ngân hàng & ví điện tử Việt Nam</div>
                      </div>
                      <span style="font-size:0.74rem;font-weight:700;color:var(--blue-600);background:var(--blue-100);padding:4px 10px;border-radius:999px;">VNPay</span>
                    </div>
                    <div class="payment-details-panel">
                      <div class="qr-payment-box">
                        <div class="qr-canvas-box">
                          <canvas id="qr-vnpay-canvas" width="136" height="136"></canvas>
                        </div>
                        <div style="font-size:0.82rem;">
                          Mở ứng dụng Ngân hàng hoặc ZaloPay, chọn <strong>Quét QR VNPay</strong> và xác nhận mã đơn <strong>${orderCode}</strong>.
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- Credit / ATM Card -->
                  <div class="payment-option ${this.checkoutState.paymentMethod === 'card' ? 'selected' : ''}" data-pay="card">
                    <div class="payment-option-head">
                      <span class="payment-radio"></span>
                      <div style="flex:1;">
                        <strong>Thẻ Quốc tế / ATM Nội địa (Visa, Mastercard, Napas)</strong>
                        <div style="font-size:0.77rem;color:var(--ink-soft);">Bảo mật 3D-Secure, không tính phí chuyển đổi</div>
                      </div>
                      <span style="font-size:0.82rem;">💳</span>
                    </div>
                    <div class="payment-details-panel">
                      <div class="form-group">
                        <label>Số thẻ</label>
                        <input class="input-field" id="card-number" type="text" maxlength="19" placeholder="4242 4242 4242 4242" />
                      </div>
                      <div class="form-grid-2">
                        <div class="form-group" style="margin-bottom:0;">
                          <label>Ngày hết hạn (MM/YY)</label>
                          <input class="input-field" id="card-exp" type="text" maxlength="5" placeholder="08/29" />
                        </div>
                        <div class="form-group" style="margin-bottom:0;">
                          <label>Mã CVV</label>
                          <input class="input-field" id="card-cvv" type="password" maxlength="4" placeholder="•••" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <!-- COD -->
                  <div class="payment-option ${this.checkoutState.paymentMethod === 'cod' ? 'selected' : ''}" data-pay="cod">
                    <div class="payment-option-head">
                      <span class="payment-radio"></span>
                      <div style="flex:1;">
                        <strong>Thanh toán khi nhận hàng (COD)</strong>
                        <div style="font-size:0.77rem;color:var(--ink-soft);">Kiểm tra hộp quà & chất vải cotton rồi mới thanh toán tiền mặt</div>
                      </div>
                      <span style="font-size:0.82rem;">🎀</span>
                    </div>
                    <div class="payment-details-panel">
                      <div style="font-size:0.82rem;color:var(--ink-soft);">
                        Bạn được mở hộp kiểm tra chất vải mềm mại của softies.soul trước khi thanh toán cho shipper nhé!
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Right Column: Sticky Order Summary -->
            <div style="position:sticky;top:96px;">
              <div class="checkout-card">
                <h2 class="checkout-card-title">Đơn hàng của bạn (${this.cart.reduce((s, i) => s + i.qty, 0)} sản phẩm)</h2>

                <div style="display:grid;gap:12px;margin-bottom:18px;max-height:280px;overflow-y:auto;">
                  ${this.cart
                    .map((item) => {
                      const p = getProductById(item.productId);
                      return `
                      <div style="display:flex;gap:12px;align-items:center;">
                        <img src="${p.images[0]}" alt="${p.name}" style="width:58px;height:74px;border-radius:12px;object-fit:cover;object-position:${p.imagePosition || 'center 20%'};" />
                        <div style="flex:1;">
                          <div style="font-size:0.84rem;font-weight:600;line-height:1.3;">${p.name}</div>
                          <div style="font-size:0.74rem;color:var(--ink-soft);">${item.color} • Size ${item.size} × ${item.qty}</div>
                        </div>
                        <strong style="font-size:0.86rem;">${formatVND(p.price * item.qty)}</strong>
                      </div>
                    `;
                    })
                    .join('')}
                </div>

                <!-- Voucher selector -->
                <div class="voucher-chips">
                  ${VOUCHERS.map(
                    (v) => `
                    <button type="button" class="voucher-chip ${this.appliedVoucher?.code === v.code ? 'applied' : ''}" data-checkout-voucher="${v.code}">
                      ${this.appliedVoucher?.code === v.code ? '✓ ' : '🏷️ '}${v.code}
                    </button>
                  `
                  ).join('')}
                </div>

                <div style="display:grid;gap:8px;font-size:0.86rem;padding-top:14px;border-top:1px solid var(--border-soft);margin-bottom:18px;">
                  <div style="display:flex;justify-content:space-between;color:var(--ink-soft);">
                    <span>Tạm tính</span><span id="sum-subtotal">${formatVND(subtotal)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;color:var(--pink-600);">
                    <span>Ưu đãi</span><span id="sum-discount">${discount > 0 ? '−' + formatVND(discount) : '0₫'}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;color:var(--ink-soft);">
                    <span>Phí vận chuyển</span><span id="sum-shipping">${shipping === 0 ? 'Miễn phí' : formatVND(shipping)}</span>
                  </div>
                  <div style="font-size:0.75rem;color:var(--blue-600);" id="sum-eta">🚚 ${this.checkoutState.eta}</div>
                  <div style="display:flex;justify-content:space-between;font-size:1.15rem;font-weight:700;padding-top:10px;border-top:1px dashed var(--border-pink);">
                    <span>Tổng thanh toán</span>
                    <span id="sum-grandtotal" style="color:var(--pink-600);">${formatVND(grandTotal)}</span>
                  </div>
                </div>

                <button type="button" class="btn btn-primary btn-lg" style="width:100%;" id="btn-place-order">
                  Hoàn Tất Đặt Hàng • ${orderCode}
                </button>
                <p style="text-align:center;font-size:0.73rem;color:var(--ink-muted);margin-top:10px;">
                  Đổi trả miễn phí trong 7 ngày • Bảo mật thông tin tuyệt đối
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;

    // Initialize Interactive Leaflet Map
    this.mapController.init();

    // Draw crisp custom QR codes for VietQR / MoMo / VNPay
    this.drawStyledQR('qr-vietqr-canvas', `VIETQR|10284568899|${grandTotal}|${orderCode}`, '#2a3e54', '#5ea5db');
    this.drawStyledQR('qr-momo-canvas', `MOMO|0908424889|${grandTotal}|${orderCode}`, '#9c1765', '#e46ba6');
    this.drawStyledQR('qr-vnpay-canvas', `VNPAY|SOFTIES|${grandTotal}|${orderCode}`, '#1f4e8c', '#5ea5db');

    // Bind Payment Method Selection
    document.querySelectorAll('[data-pay]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
        this.checkoutState.paymentMethod = card.dataset.pay;
        document.querySelectorAll('[data-pay]').forEach((c) =>
          c.classList.toggle('selected', c.dataset.pay === this.checkoutState.paymentMethod)
        );
      });
    });

    // Copy buttons
    document.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(btn.dataset.copy);
        this.showToast(`Đã sao chép "${btn.dataset.copy}" ✨`);
      });
    });

    // Checkout voucher pills
    document.querySelectorAll('[data-checkout-voucher]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.checkoutVoucher;
        const found = VOUCHERS.find((v) => v.code === code);
        if (this.appliedVoucher?.code === code) {
          this.appliedVoucher = null;
        } else if (subtotal >= found.minOrder) {
          this.appliedVoucher = found;
          this.showToast(`Áp dụng mã ${code} thành công ✨`);
        } else {
          this.showToast(`Mã ${code} áp dụng cho đơn từ ${formatVND(found.minOrder)}.`);
          return;
        }
        this.renderCheckoutPage();
      });
    });

    // Card formatting
    document.getElementById('card-number')?.addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();
    });

    // Place Order
    document.getElementById('btn-place-order')?.addEventListener('click', () => this.submitOrder());
  }

  updateCheckoutTotalsDOM() {
    const { subtotal, discount, shipping, grandTotal } = this.computeTotals();
    const set = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    set('sum-subtotal', formatVND(subtotal));
    set('sum-discount', discount > 0 ? '−' + formatVND(discount) : '0₫');
    set('sum-shipping', shipping === 0 ? 'Miễn phí' : formatVND(shipping));
    set('sum-eta', `🚚 ${this.checkoutState.eta}`);
    set('sum-grandtotal', formatVND(grandTotal));
    document.querySelectorAll('.checkout-live-total').forEach((el) => {
      el.textContent = formatVND(grandTotal);
    });
  }

  drawStyledQR(canvasId, seedText, darkColor, accentColor) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const cells = 21;
    const cell = Math.floor(size / cells);
    const pad = Math.floor((size - cells * cell) / 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    // Deterministic hash for clean scannable-look QR matrix
    let hash = 2166136261;
    for (let i = 0; i < seedText.length; i++) {
      hash ^= seedText.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    const drawFinder = (gx, gy) => {
      ctx.fillStyle = darkColor;
      ctx.fillRect(pad + gx * cell, pad + gy * cell, 7 * cell, 7 * cell);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pad + (gx + 1) * cell, pad + (gy + 1) * cell, 5 * cell, 5 * cell);
      ctx.fillStyle = accentColor;
      ctx.fillRect(pad + (gx + 2) * cell, pad + (gy + 2) * cell, 3 * cell, 3 * cell);
    };

    drawFinder(0, 0);
    drawFinder(cells - 7, 0);
    drawFinder(0, cells - 7);

    ctx.fillStyle = darkColor;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const inFinder =
          (x < 8 && y < 8) || (x >= cells - 8 && y < 8) || (x < 8 && y >= cells - 8);
        const inCenter = x >= 8 && x <= 12 && y >= 8 && y <= 12;
        if (inFinder || inCenter) continue;
        hash = Math.imul(hash ^ (x * 31 + y * 17), 16777619);
        if ((hash >>> 0) % 100 < 48) {
          ctx.fillRect(pad + x * cell, pad + y * cell, cell - 0.5, cell - 0.5);
        }
      }
    }

    // Center softies heart emblem
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(size / 2 - 14, size / 2 - 14, 28, 28, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♥', size / 2, size / 2 + 1);
  }

  submitOrder() {
    const name = document.getElementById('checkout-name')?.value?.trim();
    const phone = document.getElementById('checkout-phone')?.value?.trim();
    const address = document.getElementById('checkout-address')?.value?.trim();
    const giftNote = document.getElementById('checkout-gift-note')?.value?.trim() || 'Chúc bạn luôn dịu dàng và ngủ thật sâu giấc cùng softies.soul ☁️';

    if (!name || !phone || !address) {
      this.showToast('Vui lòng điền Họ tên, Số điện thoại và Địa chỉ (hoặc bấm Định vị tự động) nhé!');
      return;
    }

    const totals = this.computeTotals();
    const paymentLabels = {
      vietqr: 'Chuyển khoản VietQR 24/7',
      momo: 'Ví điện tử MoMo',
      vnpay: 'VNPay QR / ZaloPay',
      card: 'Thẻ Quốc tế / ATM Nội địa',
      cod: 'Thanh toán khi nhận hàng (COD)',
    };

    const order = {
      code: this.checkoutState.orderCode,
      date: new Date().toLocaleString('vi-VN'),
      customer: { name, phone, address },
      giftNote,
      paymentMethod: paymentLabels[this.checkoutState.paymentMethod],
      eta: this.checkoutState.eta,
      items: [...this.cart],
      totals,
    };

    this.orders.unshift(order);
    this.saveJSON(STORAGE_ORDERS, this.orders);
    this.checkoutState.lastOrder = order;
    this.checkoutState.orderCode = this.generateOrderCode();

    this.cart = [];
    this.appliedVoucher = null;
    this.saveJSON(STORAGE_CART, this.cart);
    this.updateHeaderBadges();
    this.renderOrderConfirmation(order);
  }

  renderOrderConfirmation(order) {
    this.appRoot.innerHTML = `
      <section class="section">
        <div class="container" style="max-width:740px;">
          <div style="background:var(--surface);border-radius:var(--radius-lg);padding:42px 34px;border:1.5px solid var(--border-soft);box-shadow:var(--shadow-md);text-align:center;">
            <div style="width:68px;height:68px;border-radius:50%;background:var(--olive);color:var(--cream);font-size:1.9rem;display:inline-flex;align-items:center;justify-content:center;margin-bottom:16px;box-shadow:var(--shadow-sm);">✓</div>
            <span class="section-script" style="font-size:1.9rem;">Cảm ơn một linh hồn thật dịu dàng</span>
            <h1 class="section-title" style="font-size:1.95rem;margin-bottom:8px;">Đặt Hàng Thành Công!</h1>
            <p style="color:var(--ink-soft);margin-bottom:24px;">
              Mã đơn hàng của bạn là <strong style="color:var(--pink-600);">#${order.code}</strong>. softies.soul đang gấp gọn chiếc pijama mềm mại và gói hộp quà gửi đến bạn.
            </p>

            <div style="background:var(--surface-2);border-radius:var(--radius-md);padding:22px;text-align:left;border:1px solid var(--border-soft);display:grid;gap:10px;font-size:0.86rem;margin-bottom:22px;">
              <div><strong>Người nhận:</strong> ${order.customer.name} — ${order.customer.phone}</div>
              <div><strong>Địa chỉ đã ghim:</strong> 📍 ${order.customer.address}</div>
              <div><strong>Thời gian dự kiến:</strong> 🚚 ${order.eta}</div>
              <div><strong>Thanh toán:</strong> 💳 ${order.paymentMethod}</div>
              <div><strong>Tổng thanh toán:</strong> <strong style="color:var(--pink-600);font-size:1rem;">${formatVND(order.totals.grandTotal)}</strong></div>
            </div>

            <div class="pdp-soul-box" style="text-align:center;margin-bottom:26px;">
              <div style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.14em;color:var(--blue-600);font-weight:600;margin-bottom:4px;">💌 Thiệp viết tay kèm hộp quà</div>
              <p>“${order.giftNote}”</p>
            </div>

            <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
              <a href="#home" class="btn btn-primary btn-lg">Về Trang Chủ</a>
              <a href="#collections" class="btn btn-white btn-lg">Xem Thêm Bộ Sưu Tập</a>
            </div>
          </div>
        </div>
      </section>
    `;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.softiesApp = new SoftiesApp();
});
