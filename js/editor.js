// softies.soul — Direct Visual Inline Editor (Edit, Save to Disk, Undo, Redo, Image Upload)
import {
  SITE_TEXT,
  BRAND_INFO,
  HERO_SLIDES,
  COLLECTIONS,
  PRODUCTS,
  FABRIC_STORIES,
  formatVND,
} from './data.js';

const LOCAL_DRAFT_KEY = 'softies_soul_cms_snapshot_v1';
const MAX_HISTORY = 80;

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getByPath(root, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), root);
}

function setByPath(root, path, value) {
  const parts = path.split('.');
  let cur = root;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function parsePriceVND(text, fallback = 0) {
  const digits = String(text || '').replace(/[^\d]/g, '');
  if (!digits) return fallback;
  const num = parseInt(digits, 10);
  return Number.isFinite(num) ? num : fallback;
}

export class VisualSiteEditor {
  constructor({ onRender, onToast }) {
    this.onRender = onRender;
    this.onToast = onToast;

    // Immutable baseline defaults for Reset
    this.defaults = this.captureLiveSnapshot();

    // History stacks for Undo / Redo
    this.undoStack = [];
    this.redoStack = [];
    this.editMode = false;
    this.isDirty = false;
    this.isSaving = false;
    this.lastSavedAt = null;
    this.pendingImageTarget = null;

    this.mountToolbar();
    this.bindKeyboardShortcuts();
    this.bindInlineInteractions();
  }

  captureLiveSnapshot() {
    return deepClone({
      siteText: SITE_TEXT,
      brand: BRAND_INFO,
      heroSlides: HERO_SLIDES,
      collections: COLLECTIONS,
      products: PRODUCTS,
      fabrics: FABRIC_STORIES,
    });
  }

  applySnapshotToLiveData(snapshot) {
    if (!snapshot) return;
    if (snapshot.siteText) {
      Object.assign(SITE_TEXT, deepClone(snapshot.siteText));
    }
    if (snapshot.brand) {
      Object.assign(BRAND_INFO, deepClone(snapshot.brand));
    }
    if (Array.isArray(snapshot.heroSlides)) {
      HERO_SLIDES.splice(0, HERO_SLIDES.length, ...deepClone(snapshot.heroSlides));
    }
    if (Array.isArray(snapshot.collections)) {
      COLLECTIONS.splice(0, COLLECTIONS.length, ...deepClone(snapshot.collections));
    }
    if (Array.isArray(snapshot.products)) {
      PRODUCTS.splice(0, PRODUCTS.length, ...deepClone(snapshot.products));
    }
    if (Array.isArray(snapshot.fabrics)) {
      FABRIC_STORIES.splice(0, FABRIC_STORIES.length, ...deepClone(snapshot.fabrics));
    }
    this.applyStaticChromeDOM();
  }

  isLocalEnvironment() {
    const h = window.location.hostname;
    return (
      ['localhost', '127.0.0.1', '::1', ''].includes(h) ||
      /^(192\.168\.|172\.|10\.)/.test(h)
    );
  }

  /**
   * Loads saved content from local Python server (/api/content) on localhost,
   * or static content/site-content.json on GitHub Pages, falling back to localStorage.
   */
  async loadSavedContent() {
    let loaded = null;
    try {
      if (this.isLocalEnvironment()) {
        const res = await fetch('/api/content', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json?.exists && json?.data) loaded = json.data;
        }
      } else {
        const res = await fetch('content/site-content.json', { cache: 'no-store' });
        if (res.ok) loaded = await res.json();
      }
    } catch {
      // Fallback to localStorage below
    }

    if (!loaded) {
      try {
        const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
        if (raw) loaded = JSON.parse(raw);
      } catch {
        loaded = null;
      }
    }

    if (loaded) {
      // Merge gently so newly added default keys still exist
      const merged = this.mergeWithDefaults(loaded);
      this.applySnapshotToLiveData(merged);
    } else {
      this.applyStaticChromeDOM();
    }
  }

  mergeWithDefaults(saved) {
    const base = deepClone(this.defaults);
    if (saved.siteText) base.siteText = { ...base.siteText, ...saved.siteText };
    if (saved.brand) base.brand = { ...base.brand, ...saved.brand };
    if (Array.isArray(saved.heroSlides) && saved.heroSlides.length) base.heroSlides = saved.heroSlides;
    if (Array.isArray(saved.collections) && saved.collections.length) base.collections = saved.collections;
    if (Array.isArray(saved.products) && saved.products.length) base.products = saved.products;
    if (Array.isArray(saved.fabrics) && saved.fabrics.length) base.fabrics = saved.fabrics;
    return base;
  }

  applyStaticChromeDOM() {
    const setText = (selector, value) => {
      document.querySelectorAll(selector).forEach((el) => {
        if (document.activeElement !== el) el.textContent = value;
      });
    };
    setText('[data-edit-path="siteText.announcement"]', SITE_TEXT.announcement);
    setText('[data-edit-path="siteText.logoMain"]', SITE_TEXT.logoMain);
    setText('[data-edit-path="siteText.logoSub"]', SITE_TEXT.logoSub);
    setText('[data-edit-path="siteText.footerBio"]', SITE_TEXT.footerBio);
    setText('[data-edit-path="brand.atelierAddress"]', BRAND_INFO.atelierAddress);
    setText('[data-edit-path="brand.hotline"]', BRAND_INFO.hotline);
  }

  /* ========================================================================
     Undo / Redo / Commit Mutation Engine
     ======================================================================== */

  commitMutation(mutatorFn, label = 'Đã sửa nội dung') {
    const before = this.captureLiveSnapshot();
    const next = deepClone(before);
    mutatorFn(next);

    if (JSON.stringify(before) === JSON.stringify(next)) {
      return false;
    }

    this.undoStack.push(before);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.isDirty = true;

    this.applySnapshotToLiveData(next);
    this.updateToolbarUI();
    this.onRender?.();
    this.refreshEditableMarkers();
    if (label) this.onToast?.(label);
    return true;
  }

  undo() {
    if (!this.undoStack.length) {
      this.onToast?.('Không còn thao tác trước đó để hoàn tác.');
      return;
    }
    const current = this.captureLiveSnapshot();
    const prev = this.undoStack.pop();
    this.redoStack.push(current);
    this.isDirty = true;

    this.applySnapshotToLiveData(prev);
    this.updateToolbarUI();
    this.onRender?.();
    this.refreshEditableMarkers();
    this.onToast?.(`↩ Đã hoàn tác (còn ${this.undoStack.length} bước)`);
  }

  redo() {
    if (!this.redoStack.length) {
      this.onToast?.('Không còn thao tác tiếp theo để tiến tới.');
      return;
    }
    const current = this.captureLiveSnapshot();
    const next = this.redoStack.pop();
    this.undoStack.push(current);
    this.isDirty = true;

    this.applySnapshotToLiveData(next);
    this.updateToolbarUI();
    this.onRender?.();
    this.refreshEditableMarkers();
    this.onToast?.(`↪ Đã tiến tới (còn ${this.redoStack.length} bước)`);
  }

  async saveToDisk() {
    if (this.isSaving) return;
    // Commit any currently focused contenteditable element first
    if (document.activeElement?.hasAttribute?.('data-edit-path')) {
      document.activeElement.blur();
    }

    this.isSaving = true;
    this.updateToolbarUI();

    const snapshot = this.captureLiveSnapshot();
    try {
      localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore quota
    }

    try {
      const res = await fetch('/api/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      this.isDirty = false;
      this.lastSavedAt = new Date(json.savedAt || Date.now()).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      this.onToast?.('💾 Đã lưu vĩnh viễn vào content/site-content.json trên máy của bạn!');
    } catch (err) {
      console.error('Save failed:', err);
      this.onToast?.('⚠️ Chưa kết nối được API lưu file — đã tạm lưu vào trình duyệt (localStorage).');
    } finally {
      this.isSaving = false;
      this.updateToolbarUI();
    }
  }

  async resetToDefaults() {
    if (!window.confirm('Khôi phục toàn bộ nội dung về bản gốc ban đầu của softies.soul? (Bạn vẫn có thể bấm Hoàn tác trước khi Lưu)')) {
      return;
    }
    this.commitMutation((draft) => {
      const fresh = deepClone(this.defaults);
      Object.assign(draft, fresh);
    }, '↺ Đã khôi phục nội dung gốc (bấm Lưu để ghi đè file hoặc Hoàn tác để quay lại)');
  }

  toggleEditMode(forceState = null) {
    this.editMode = forceState !== null ? Boolean(forceState) : !this.editMode;
    document.body.classList.toggle('cms-edit-mode', this.editMode);
    this.updateToolbarUI();
    this.refreshEditableMarkers();

    if (this.editMode) {
      this.onToast?.('✏️ Đã bật chế độ Sửa trực tiếp! Bấm vào chữ để sửa, bấm nút 🖼️ trên ảnh để đổi ảnh.');
    } else {
      this.onToast?.('👁️ Đã chuyển về chế độ Xem bình thường.');
    }
  }

  /* ========================================================================
     Floating Studio Toolbar & Add-Product Modal
     ======================================================================== */

  mountToolbar() {
    if (window.location.search.includes('mobilePreview=1')) return;
    if (!this.isLocalEnvironment() && !window.location.search.includes('admin=1')) return;
    if (document.getElementById('cms-toolbar')) return;

    const bar = document.createElement('div');
    bar.id = 'cms-toolbar';
    bar.className = 'cms-toolbar';
    bar.innerHTML = `
      <input type="file" id="cms-image-file-input" accept="image/*" hidden />
      <button type="button" class="cms-btn cms-btn-toggle" id="cms-toggle-btn" title="Bật/Tắt chế độ sửa trực tiếp">
        <span id="cms-toggle-label">✏️ Sửa trực tiếp</span>
      </button>
      <button type="button" class="cms-btn" id="cms-mobile-preview-btn" title="Xem giao diện trên Điện thoại">
        📱 Xem ĐT
      </button>
      <div class="cms-controls-group" id="cms-controls-group">
        <button type="button" class="cms-btn" id="cms-undo-btn" title="Hoàn tác (⌘Z)" disabled>
          ↩ Hoàn tác <span class="cms-count" id="cms-undo-count">0</span>
        </button>
        <button type="button" class="cms-btn" id="cms-redo-btn" title="Tiến tới (⌘⇧Z)" disabled>
          ↪ Tiến tới <span class="cms-count" id="cms-redo-count">0</span>
        </button>
        <button type="button" class="cms-btn cms-btn-add" id="cms-add-product-btn" title="Thêm sản phẩm mới">
          ＋ Sản phẩm
        </button>
        <button type="button" class="cms-btn cms-btn-save" id="cms-save-btn" title="Lưu thay đổi vào máy (⌘S)">
          💾 Lưu
        </button>
        <button type="button" class="cms-btn cms-btn-reset" id="cms-reset-btn" title="Khôi phục nội dung mặc định">
          ↺ Gốc
        </button>
        <span class="cms-status-pill" id="cms-status-pill">Đã đồng bộ</span>
      </div>
    `;
    document.body.appendChild(bar);

    // Quick Add-Product Modal
    const modal = document.createElement('div');
    modal.id = 'cms-add-modal-backdrop';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="search-modal" style="max-width:540px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <div>
            <h3 style="font-size:1.1rem;">＋ Thêm Sản Phẩm Mới</h3>
            <div style="font-size:0.78rem;color:var(--ink-soft);">Sản phẩm sẽ hiển thị ngay và lưu trực tiếp vào thư mục Fashion site</div>
          </div>
          <button type="button" class="modal-close" id="cms-add-close">✕</button>
        </div>

        <form id="cms-add-product-form" style="display:grid;gap:12px;">
          <div class="form-grid-2">
            <div>
              <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:4px;">Tên sản phẩm *</label>
              <input class="input-field" id="cms-new-name" type="text" placeholder="Cloudy Dress" required />
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:4px;">Giá bán (VNĐ) *</label>
              <input class="input-field" id="cms-new-price" type="number" min="10000" step="10000" value="560000" required />
            </div>
          </div>
          <div>
            <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:4px;">Mô tả ngắn tiếng Việt *</label>
            <input class="input-field" id="cms-new-sub" type="text" placeholder="Váy ngủ Cotton Xô Muslin 2 lớp mềm mại" required />
          </div>
          <div class="form-grid-2">
            <div>
              <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:4px;">Bộ sưu tập</label>
              <select class="input-field" id="cms-new-collection"></select>
            </div>
            <div>
              <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:4px;">Chất liệu vải</label>
              <input class="input-field" id="cms-new-fabric" type="text" value="100% Cotton mềm thoáng mát" />
            </div>
          </div>
          <div>
            <label style="font-size:0.78rem;font-weight:600;display:block;margin-bottom:4px;">Ảnh sản phẩm (từ máy của bạn)</label>
            <input class="input-field" id="cms-new-image" type="file" accept="image/*" />
          </div>
          <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px;">
            <button type="button" class="btn btn-outline btn-sm" id="cms-add-cancel">Hủy</button>
            <button type="submit" class="btn btn-primary btn-sm">Thêm Vào Cửa Hàng ✨</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    // Toolbar button events
    document.getElementById('cms-toggle-btn')?.addEventListener('click', () => this.toggleEditMode());
    document.getElementById('cms-mobile-preview-btn')?.addEventListener('click', () => {
      document.getElementById('open-mobile-preview-btn')?.click();
    });
    document.getElementById('header-edit-btn')?.addEventListener('click', () => this.toggleEditMode());
    document.getElementById('cms-undo-btn')?.addEventListener('click', () => this.undo());
    document.getElementById('cms-redo-btn')?.addEventListener('click', () => this.redo());
    document.getElementById('cms-save-btn')?.addEventListener('click', () => this.saveToDisk());
    document.getElementById('cms-reset-btn')?.addEventListener('click', () => this.resetToDefaults());

    // Image replace file input
    document.getElementById('cms-image-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !this.pendingImageTarget) return;
      await this.handleImageUploadAndReplace(file, this.pendingImageTarget);
      this.pendingImageTarget = null;
    });

    // Add Product Modal handlers
    const closeAddModal = () => modal.classList.remove('open');
    document.getElementById('cms-add-product-btn')?.addEventListener('click', () => {
      const sel = document.getElementById('cms-new-collection');
      if (sel) {
        sel.innerHTML = COLLECTIONS.map((c) => `<option value="${c.slug}">${c.name} — ${c.viName}</option>`).join('');
      }
      modal.classList.add('open');
    });
    document.getElementById('cms-add-close')?.addEventListener('click', closeAddModal);
    document.getElementById('cms-add-cancel')?.addEventListener('click', closeAddModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAddModal();
    });

    document.getElementById('cms-add-product-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('cms-new-name').value.trim();
      const price = parseInt(document.getElementById('cms-new-price').value, 10) || 550000;
      const viSubtitle = document.getElementById('cms-new-sub').value.trim();
      const collection = document.getElementById('cms-new-collection').value;
      const fabric = document.getElementById('cms-new-fabric').value.trim() || '100% Cotton mềm mại';
      const fileInput = document.getElementById('cms-new-image');

      let imgUrl = 'assets/web/instagram/editorial-giftbox.jpg';
      if (fileInput?.files?.[0]) {
        const uploaded = await this.uploadImageFile(fileInput.files[0]);
        if (uploaded) imgUrl = uploaded;
      }

      const id =
        name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') +
        '-' +
        Date.now().toString().slice(-4);

      this.commitMutation((draft) => {
        draft.products.unshift({
          id,
          name,
          viSubtitle,
          collection,
          category: 'Sản phẩm mới',
          price,
          originalPrice: price + 70000,
          badge: 'Mới Thêm',
          rating: 5.0,
          reviewCount: 1,
          soulNote: 'Một thiết kế mới dịu dàng từ softies.soul — bấm vào để chỉnh sửa lời nhắn riêng của bạn.',
          fabric,
          softness: 99,
          breathability: 98,
          fitType: 'Freesize',
          colors: [{ name: 'Pastel Signature', hex: '#DFF0FC', piping: '#F4C1D4', tryOnTint: 'sky-blue' }],
          sizes: ['Freesize'],
          imagePosition: 'center 20%',
          images: [imgUrl],
          tryOnImage: 'assets/tryon/tryon-buttercup.jpg',
          tryOnTint: 'sky-blue',
          tryOnGarmentType: 'long-set',
          details: [
            'Chất liệu cotton mềm mại thoáng khí từ softies.soul',
            'Tặng kèm hộp quà & thiệp viết tay miễn phí',
          ],
          reviews: [],
        });
      }, `✨ Đã thêm sản phẩm "${name}"! Bấm Lưu để lưu vĩnh viễn nhé.`);

      e.target.reset();
      closeAddModal();
    });

    this.updateToolbarUI();
  }

  updateToolbarUI() {
    const toggleBtn = document.getElementById('cms-toggle-btn');
    const toggleLbl = document.getElementById('cms-toggle-label');
    const headerEditBtn = document.getElementById('header-edit-btn');
    const group = document.getElementById('cms-controls-group');
    const undoBtn = document.getElementById('cms-undo-btn');
    const redoBtn = document.getElementById('cms-redo-btn');
    const undoCnt = document.getElementById('cms-undo-count');
    const redoCnt = document.getElementById('cms-redo-count');
    const saveBtn = document.getElementById('cms-save-btn');
    const statusPill = document.getElementById('cms-status-pill');

    if (toggleBtn) toggleBtn.classList.toggle('active', this.editMode);
    if (headerEditBtn) headerEditBtn.classList.toggle('active', this.editMode);
    if (toggleLbl) toggleLbl.textContent = this.editMode ? '✅ Đang sửa trang' : '✏️ Sửa trực tiếp';
    if (group) group.classList.toggle('visible', this.editMode || this.isDirty || this.undoStack.length > 0);

    if (undoBtn) undoBtn.disabled = this.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = this.redoStack.length === 0;
    if (undoCnt) undoCnt.textContent = String(this.undoStack.length);
    if (redoCnt) redoCnt.textContent = String(this.redoStack.length);

    if (saveBtn) {
      saveBtn.disabled = this.isSaving;
      saveBtn.classList.toggle('dirty', this.isDirty);
      saveBtn.textContent = this.isSaving ? '⏳ Đang lưu...' : this.isDirty ? '💾 Lưu thay đổi*' : '💾 Lưu';
    }

    if (statusPill) {
      if (this.isDirty) {
        statusPill.textContent = '● Chưa lưu';
        statusPill.className = 'cms-status-pill unsaved';
      } else if (this.lastSavedAt) {
        statusPill.textContent = `✓ Đã lưu ${this.lastSavedAt}`;
        statusPill.className = 'cms-status-pill saved';
      } else {
        statusPill.textContent = 'Sẵn sàng sửa';
        statusPill.className = 'cms-status-pill';
      }
    }
  }

  /* ========================================================================
     Keyboard Shortcuts (⌘Z Undo, ⌘⇧Z Redo, ⌘S Save, Esc Exit Text)
     ======================================================================== */

  bindKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const isEditingField =
        document.activeElement?.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

      // Cmd/Ctrl + S always saves when editMode or dirty
      if (mod && e.key.toLowerCase() === 's' && (this.editMode || this.isDirty)) {
        e.preventDefault();
        this.saveToDisk();
        return;
      }

      // Cmd/Ctrl + Z (Undo) & Cmd/Ctrl + Shift + Z / Y (Redo)
      // When NOT actively typing inside a focused field, run our CMS history Undo/Redo!
      if (mod && !isEditingField && (this.editMode || this.undoStack.length > 0 || this.redoStack.length > 0)) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          this.undo();
        } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
          e.preventDefault();
          this.redo();
        }
      }
    });
  }

  /* ========================================================================
     Inline ContentEditable + Image Replace + Product Delete Handlers
     ======================================================================== */

  refreshEditableMarkers() {
    document.querySelectorAll('[data-edit-path]').forEach((el) => {
      if (this.editMode) {
        el.setAttribute('contenteditable', 'true');
        el.setAttribute('spellcheck', 'false');
        el.title = 'Bấm để sửa trực tiếp • Nhấn Enter hoặc bấm ra ngoài để xác nhận';
      } else {
        el.removeAttribute('contenteditable');
        el.removeAttribute('spellcheck');
      }
    });
  }

  bindInlineInteractions() {
    // Prevent card/link navigation when clicking editable elements or image edit buttons in Edit Mode
    document.addEventListener(
      'click',
      (e) => {
        if (!this.editMode) return;

        // Image replacement button
        const imgBtn = e.target.closest('[data-edit-img-path]');
        if (imgBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.pendingImageTarget = imgBtn.dataset.editImgPath;
          document.getElementById('cms-image-file-input')?.click();
          return;
        }

        // Delete product button
        const delBtn = e.target.closest('[data-cms-delete-product]');
        if (delBtn) {
          e.preventDefault();
          e.stopPropagation();
          const pid = delBtn.dataset.cmsDeleteProduct;
          const prod = PRODUCTS.find((p) => p.id === pid);
          if (!prod) return;
          if (PRODUCTS.length <= 1) {
            this.onToast?.('Cần giữ lại ít nhất 1 sản phẩm trên cửa hàng nhé!');
            return;
          }
          if (!window.confirm(`Xóa sản phẩm "${prod.name}"? (Bạn có thể bấm Hoàn tác ngay nếu đổi ý)`)) return;
          this.commitMutation((draft) => {
            draft.products = draft.products.filter((p) => p.id !== pid);
          }, `🗑️ Đã xóa "${prod.name}" (có thể bấm Hoàn tác)`);
          return;
        }

        // Clicking an inline editable element inside an <a> or card shouldn't navigate
        const editable = e.target.closest('[data-edit-path]');
        if (editable) {
          e.preventDefault();
          e.stopPropagation();
          editable.focus();
        }
      },
      true
    );

    // Store raw original text on focus (for price fields, show clean number)
    document.addEventListener(
      'focusin',
      (e) => {
        if (!this.editMode) return;
        const el = e.target.closest?.('[data-edit-path]');
        if (!el) return;
        el.dataset.origText = el.textContent;
        if (el.dataset.editType === 'price') {
          const val = parsePriceVND(el.textContent, 0);
          if (val > 0) el.textContent = String(val);
        }
      },
      true
    );

    // Press Enter on single-line fields to commit cleanly; Escape to cancel
    document.addEventListener(
      'keydown',
      (e) => {
        if (!this.editMode) return;
        const el = e.target.closest?.('[data-edit-path]');
        if (!el) return;

        if (e.key === 'Escape') {
          e.preventDefault();
          el.textContent = el.dataset.origText ?? el.textContent;
          el.blur();
          return;
        }

        const isMultiline = el.dataset.editMultiline === 'true';
        if (e.key === 'Enter' && !isMultiline) {
          e.preventDefault();
          el.blur();
        }
      },
      true
    );

    // Commit change on blur -> pushes to Undo stack!
    document.addEventListener(
      'focusout',
      (e) => {
        if (!this.editMode) return;
        const el = e.target.closest?.('[data-edit-path]');
        if (!el) return;

        const path = el.dataset.editPath;
        const editType = el.dataset.editType || 'text';
        const rawText = el.textContent.trim();

        const currentRoot = this.captureLiveSnapshot();
        const prevVal = getByPath(currentRoot, path);

        let nextVal = rawText;
        if (editType === 'price') {
          nextVal = parsePriceVND(rawText, typeof prevVal === 'number' ? prevVal : 0);
          el.textContent = formatVND(nextVal);
        } else if (editType === 'number') {
          const parsed = parseInt(rawText.replace(/[^\d]/g, ''), 10);
          nextVal = Number.isFinite(parsed) ? Math.max(0, Math.min(100, parsed)) : prevVal;
          el.textContent = String(nextVal);
        }

        if (nextVal !== prevVal) {
          this.commitMutation((draft) => {
            setByPath(draft, path, nextVal);
          }, '✏️ Đã cập nhật nội dung (bấm Lưu hoặc ⌘Z để hoàn tác)');
        } else if (editType === 'price' && typeof prevVal === 'number') {
          el.textContent = formatVND(prevVal);
        }
      },
      true
    );
  }

  async uploadImageFile(file) {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    try {
      const res = await fetch('/api/upload-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      if (!res.ok) throw new Error('Upload error');
      const json = await res.json();
      return json.url;
    } catch {
      // Fallback to inline dataUrl if API unavailable
      return dataUrl;
    }
  }

  async handleImageUploadAndReplace(file, path) {
    this.onToast?.('⏳ Đang tải ảnh lên thư mục assets/custom/...');
    const url = await this.uploadImageFile(file);
    if (!url) return;
    this.commitMutation((draft) => {
      setByPath(draft, path, url);
    }, '🖼️ Đã thay ảnh mới! Bấm Lưu để giữ vĩnh viễn hoặc Hoàn tác nếu muốn quay lại.');
  }
}
