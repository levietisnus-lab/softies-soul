// softies.soul — Editorial Masked-Reveal & Horizontal Glide Motion Engine
// Inspired by clean Swiss-editorial web motion: crisp clip-path line & image reveals,
// smooth horizontal swipe/drag photo-word ribbon, and zero scroll-hijacking lag.

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export class ImmersiveMotionEngine {
  constructor() {
    this.prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    this.isMobileFrame = window.location.search.includes('mobilePreview=1');
    this.isTouch = window.matchMedia?.('(pointer: coarse)')?.matches || window.innerWidth <= 960;

    this.chapters = [];
    this.chapterTops = [];
    this.revealObserver = null;
    this.scrollTickScheduled = false;

    if (!this.prefersReduced && !this.isMobileFrame && !this.isTouch) {
      this.mountDesktopRail();
    }

    this.bindScrollTracker();
  }

  mountDesktopRail() {
    if (!document.getElementById('softies-scroll-rail')) {
      const rail = document.createElement('aside');
      rail.id = 'softies-scroll-rail';
      rail.className = 'softies-scroll-rail';
      rail.setAttribute('aria-label', 'Tiến độ cuộn trang');
      rail.innerHTML = `
        <div class="rail-diamond"><span id="rail-chapter-num">01</span></div>
        <div class="rail-track"><div class="rail-fill" id="rail-fill"></div></div>
        <div class="rail-dots" id="rail-dots"></div>
      `;
      document.body.appendChild(rail);
    }
  }

  bindScrollTracker() {
    window.addEventListener(
      'scroll',
      () => {
        if (this.scrollTickScheduled) return;
        this.scrollTickScheduled = true;
        requestAnimationFrame(() => {
          this.scrollTickScheduled = false;
          this.updateRailProgress();
        });
      },
      { passive: true }
    );

    window.addEventListener('resize', () => this.measureChapters(), { passive: true });
  }

  syncScrollImmediate() {
    this.updateRailProgress();
  }

  scrollToTarget(y) {
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  measureChapters() {
    const docY = window.scrollY || 0;
    this.chapterTops = this.chapters.map((ch) => ch.getBoundingClientRect().top + docY);
  }

  updateRailProgress() {
    const railFill = document.getElementById('rail-fill');
    const railNum = document.getElementById('rail-chapter-num');
    if (!railFill) return;

    const y = window.scrollY || 0;
    const vh = window.innerHeight;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    const ratio = clamp(y / maxScroll, 0, 1);
    railFill.style.transform = `scaleY(${ratio.toFixed(4)})`;

    if (this.chapterTops.length) {
      let activeIdx = 0;
      const probe = y + vh * 0.4;
      for (let i = 0; i < this.chapterTops.length; i++) {
        if (this.chapterTops[i] <= probe) activeIdx = i;
      }
      if (railNum) railNum.textContent = String(activeIdx + 1).padStart(2, '0');
      document.querySelectorAll('#rail-dots .rail-dot').forEach((d, idx) => {
        d.classList.toggle('active', idx === activeIdx);
      });
    }
  }

  /* ========================================================================
     1. Crisp Masked Curtain Reveal (Text Slide-Up & Image Wipe-In)
        Bulletproof: elements near/above viewport reveal immediately + safety fallback
        so NO text can EVER get stuck invisible on mobile or fast scrolling!
     ======================================================================== */

  setupEditorialReveals() {
    if (this.revealObserver) {
      this.revealObserver.disconnect();
      this.revealObserver = null;
    }

    const targets = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!targets.length) return;

    if (this.prefersReduced) {
      targets.forEach((el) => el.classList.add('is-revealed'));
      return;
    }

    const vh = window.innerHeight || 800;

    // Immediately arm below-the-fold items; stagger items already inside first viewport cleanly
    const toObserve = [];
    targets.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      const delay = el.dataset.revealDelay || `${(idx % 3) * 80}ms`;
      el.style.setProperty('--rev-delay', delay);

      if (rect.top < vh * 0.96) {
        // Already on screen: crisp entrance right away on next frame
        el.classList.add('reveal-armed');
        requestAnimationFrame(() => {
          requestAnimationFrame(() => el.classList.add('is-revealed'));
        });
      } else {
        el.classList.add('reveal-armed');
        toObserve.push(el);
      }
    });

    if (toObserve.length && 'IntersectionObserver' in window) {
      this.revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
              entry.target.classList.add('is-revealed');
              this.revealObserver?.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01, rootMargin: '60px 0px 60px 0px' }
      );
      toObserve.forEach((el) => this.revealObserver.observe(el));

      // Lightweight scroll safety sweep: guarantees fast mobile flicks NEVER leave anything unrevealed
      const sweep = () => {
        let remaining = 0;
        for (const el of toObserve) {
          if (el.classList.contains('is-revealed')) continue;
          if (el.getBoundingClientRect().top <= window.innerHeight + 80) {
            el.classList.add('is-revealed');
            this.revealObserver?.unobserve(el);
          } else {
            remaining++;
          }
        }
        if (remaining === 0) window.removeEventListener('scroll', sweep);
      };
      window.addEventListener('scroll', sweep, { passive: true });
    } else {
      toObserve.forEach((el) => el.classList.add('is-revealed'));
    }
  }

  /* ========================================================================
     2. Horizontal Mixed [Photo] WORD [Photo] WORD Strip (Mouse Drag + Touch Swipe + Buttons)
     ======================================================================== */

  bindEditorialShowcaseStrip() {
    const viewport = document.querySelector('.editorial-strip-viewport');
    const progressBar = document.getElementById('glide-progress-bar');
    if (!viewport) return;

    const updateProgress = () => {
      if (!progressBar) return;
      const max = Math.max(1, viewport.scrollWidth - viewport.clientWidth);
      const ratio = clamp(viewport.scrollLeft / max, 0, 1);
      progressBar.style.transform = `scaleX(${Math.max(0.12, ratio).toFixed(4)})`;
    };

    viewport.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();

    // Prevent ghost drag on images
    viewport.addEventListener('dragstart', (e) => e.preventDefault());

    // Smooth Mouse Click-and-Drag horizontally (native hardware touch swipe on phones!)
    let isDown = false;
    let didDrag = false;
    let startX = 0;
    let startLeft = 0;
    let vel = 0;
    let lastX = 0;
    let momentumRaf = null;

    const stopMomentum = () => {
      if (momentumRaf) {
        cancelAnimationFrame(momentumRaf);
        momentumRaf = null;
      }
    };

    viewport.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button, a')) return;
      stopMomentum();
      isDown = true;
      didDrag = false;
      startX = e.pageX;
      lastX = e.pageX;
      startLeft = viewport.scrollLeft;
      vel = 0;
      viewport.classList.add('is-dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      const dx = e.pageX - startX;
      if (Math.abs(dx) > 6) didDrag = true;
      vel = lastX - e.pageX;
      lastX = e.pageX;
      viewport.scrollLeft = startLeft - dx * 1.15;
    });

    window.addEventListener('mouseup', () => {
      if (!isDown) return;
      isDown = false;
      viewport.classList.remove('is-dragging');

      // Silky flick momentum after releasing mouse button
      if (Math.abs(vel) > 1.5) {
        const glideStep = () => {
          viewport.scrollLeft += vel;
          vel *= 0.92;
          if (Math.abs(vel) > 0.5) {
            momentumRaf = requestAnimationFrame(glideStep);
          } else {
            momentumRaf = null;
          }
        };
        momentumRaf = requestAnimationFrame(glideStep);
      }

      setTimeout(() => {
        didDrag = false;
      }, 45);
    });

    viewport.addEventListener(
      'click',
      (e) => {
        if (didDrag) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    const stepScroll = (dir) => {
      stopMomentum();
      const step = Math.min(viewport.clientWidth * 0.72, 540);
      viewport.scrollBy({ left: dir * step, behavior: 'smooth' });
    };

    document.getElementById('glide-prev-btn')?.addEventListener('click', () => stepScroll(-1));
    document.getElementById('glide-next-btn')?.addEventListener('click', () => stepScroll(1));
  }

  refreshScene() {
    this.chapters = Array.from(document.querySelectorAll('[data-chapter]'));
    this.measureChapters();
    this.setupEditorialReveals();
    this.bindEditorialShowcaseStrip();

    const rail = document.getElementById('softies-scroll-rail');
    const dotsWrap = document.getElementById('rail-dots');
    if (rail && dotsWrap) {
      if (this.chapters.length >= 2) {
        rail.classList.add('visible');
        dotsWrap.innerHTML = this.chapters
          .map(
            (el, i) => `
          <button type="button" class="rail-dot" data-rail-idx="${i}" title="${el.dataset.chapter || `Phần ${i + 1}`}">
            <span class="rail-tooltip">${el.dataset.chapter || ''}</span>
          </button>
        `
          )
          .join('');
        dotsWrap.querySelectorAll('.rail-dot').forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetEl = this.chapters[parseInt(btn.dataset.railIdx, 10)];
            if (!targetEl) return;
            const top = targetEl.getBoundingClientRect().top + window.scrollY - 82;
            this.scrollToTarget(top);
          });
        });
      } else {
        rail.classList.remove('visible');
      }
    }

    this.updateRailProgress();
  }
}
