(() => {
  'use strict';

  const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname)?.[1];
  const project = location.pathname.split('/').filter(Boolean)[0];
  const repoUrl = document.body.dataset.repo || (owner && project ? 'https://github.com/' + owner + '/' + encodeURIComponent(project) : '');
  if (repoUrl) {
    document.querySelectorAll('[data-repo-link]').forEach((link) => {
      link.setAttribute('href', repoUrl + (link.dataset.repoPath || ''));
    });
    document.querySelector('.clone-cmd').textContent = 'git clone ' + repoUrl + '.git; cd nova; powershell -ExecutionPolicy Bypass -File scripts\\install.ps1';
  }

  /* 2. Scroll reveal (always on, 90ms stagger, threshold 0.25, once) */
  document.documentElement.classList.add('js-reveal');
  const revealSections = document.querySelectorAll('[data-reveal]');
  revealSections.forEach((sec) => {
    const items = sec.querySelectorAll('[data-reveal-item]');
    items.forEach((item, idx) => {
      item.style.setProperty('--stagger-index', String(idx));
    });
  });

  const heroSection = document.getElementById('hero');
  if (heroSection) {
    requestAnimationFrame(() => {
      heroSection.classList.add('is-visible');
    });
  }

  if ('IntersectionObserver' in window) {
    const revealObs = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.25 }
    );
    revealSections.forEach((sec) => {
      if (sec !== heroSection) revealObs.observe(sec);
    });
  } else {
    revealSections.forEach((sec) => sec.classList.add('is-visible'));
  }

  /* 3. Ambient light wave canvas (6 silk strands: gold -> champagne -> blue #6f8dff) */
  function initWaveCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isFinal = canvas.dataset.wave === 'final';
    let width = 0;
    let height = 0;
    let dpr = 1;
    let running = false;
    let rafId = 0;

    const strands = [
      { amp: 0.085, freq: 1.35, phase: 0.0, speed: 1.0, width: 1.5, alpha: 0.72, yOff: 0.08, c1: '#d9b77e', c2: '#f1dcb0', c3: '#6f8dff' },
      { amp: 0.070, freq: 1.65, phase: 1.1, speed: -0.82, width: 1.25, alpha: 0.56, yOff: 0.11, c1: '#f1dcb0', c2: '#d9b77e', c3: '#6f8dff' },
      { amp: 0.095, freq: 1.12, phase: 2.3, speed: 0.68, width: 1.1, alpha: 0.46, yOff: 0.14, c1: '#6f8dff', c2: '#f1dcb0', c3: '#d9b77e' },
      { amp: 0.055, freq: 2.05, phase: 3.4, speed: -0.95, width: 1.0, alpha: 0.40, yOff: 0.05, c1: '#d9b77e', c2: '#6f8dff', c3: '#f1dcb0' },
      { amp: 0.062, freq: 1.48, phase: 4.5, speed: 0.76, width: 1.2, alpha: 0.48, yOff: 0.17, c1: '#f1dcb0', c2: '#6f8dff', c3: '#d9b77e' },
      { amp: 0.044, freq: 2.30, phase: 5.2, speed: 0.58, width: 1.0, alpha: 0.34, yOff: 0.10, c1: '#6f8dff', c2: '#d9b77e', c3: '#6f8dff' }
    ];

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function renderFrame(now) {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      const t = (now / 14000) * Math.PI * 2;
      const isNarrow = width < 768;
      const baseCenterY = isFinal
        ? height * 0.62
        : isNarrow
          ? height * 0.76
          : height * 0.72;
      const ampScale = isNarrow ? 0.68 : 0.84;
      const steps = Math.max(48, Math.min(120, Math.round(width / 14)));

      for (let i = 0; i < strands.length; i++) {
        const s = strands[i];
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0.0, 'rgba(217, 183, 126, 0)');
        grad.addColorStop(0.18, s.c1);
        grad.addColorStop(0.52, s.c2);
        grad.addColorStop(0.82, s.c3);
        grad.addColorStop(1.0, 'rgba(111, 141, 255, 0)');

        const ampPx = height * s.amp * ampScale;
        const yBias = baseCenterY + height * (s.yOff - 0.1) * 0.8;

        ctx.beginPath();
        for (let step = 0; step <= steps; step++) {
          const u = step / steps;
          const x = u * width;
          const env = Math.sin(u * Math.PI);
          const y =
            yBias +
            Math.sin(u * Math.PI * 2 * s.freq + t * s.speed + s.phase) * ampPx * env +
            Math.sin(u * Math.PI * 3.1 - t * 0.65 + s.phase * 1.4) * (ampPx * 0.34) * env;
          if (step === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        /* Soft outer glow pass */
        ctx.save();
        ctx.strokeStyle = grad;
        ctx.lineWidth = s.width * 4.2;
        ctx.globalAlpha = s.alpha * 0.16;
        ctx.stroke();

        /* Crisp silk core pass */
        ctx.lineWidth = s.width;
        ctx.globalAlpha = s.alpha * 0.85;
        ctx.stroke();
        ctx.restore();
      }
    }

    function draw(now) {
      if (!running) return;
      rafId = requestAnimationFrame(draw);
      renderFrame(now);
    }

    resize();
    renderFrame(performance.now());
    window.addEventListener('resize', () => {
      resize();
      renderFrame(performance.now());
    }, { passive: true });

    const start = () => {
      if (running) return;
      running = true;
      rafId = requestAnimationFrame(draw);
    };

    const stop = () => {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    };

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) start();
            else stop();
          });
        },
        { threshold: 0.01 }
      );
      obs.observe(canvas);
    } else {
      start();
    }
  }

  document.querySelectorAll('.wave-canvas').forEach(initWaveCanvas);

  /* 4. Voice waveform under "Hey Nova" (2.4s loop, silk voice-like envelope) */
  const voiceCanvas = document.getElementById('voice-wave');
  if (voiceCanvas) {
    const vctx = voiceCanvas.getContext('2d');
    if (vctx) {
      let vRunning = false;
      let vRaf = 0;
      let vw = 300;
      let vh = 72;

      function resizeVoice() {
        const rect = voiceCanvas.getBoundingClientRect();
        vw = Math.max(160, Math.round(rect.width || 300));
        vh = Math.max(48, Math.round(rect.height || 72));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        voiceCanvas.width = Math.round(vw * dpr);
        voiceCanvas.height = Math.round(vh * dpr);
        vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const voiceLines = [
        { scale: 1.0, freq: 2.8, phase: 0.0, width: 1.4, alpha: 0.86, c1: '#d9b77e', c2: '#f1dcb0', c3: '#6f8dff' },
        { scale: 0.78, freq: 3.6, phase: 1.2, width: 1.1, alpha: 0.62, c1: '#6f8dff', c2: '#f1dcb0', c3: '#d9b77e' },
        { scale: 0.62, freq: 4.5, phase: 2.5, width: 1.0, alpha: 0.46, c1: '#f1dcb0', c2: '#6f8dff', c3: '#d9b77e' },
        { scale: 0.46, freq: 5.4, phase: 3.7, width: 0.9, alpha: 0.34, c1: '#d9b77e', c2: '#9fd0ff', c3: '#6f8dff' }
      ];

      function renderVoiceFrame(now) {
        vctx.clearRect(0, 0, vw, vh);
        vctx.globalCompositeOperation = 'lighter';

        const cycle = (now % 2400) / 2400;
        const angle = cycle * Math.PI * 2;
        const pulse = 0.55 + 0.45 * Math.sin(angle - Math.PI * 0.5);
        const midY = vh * 0.5;
        const maxAmp = vh * 0.36 * (0.58 + 0.42 * pulse);
        const samples = 96;

        for (let i = 0; i < voiceLines.length; i++) {
          const l = voiceLines[i];
          const grad = vctx.createLinearGradient(0, 0, vw, 0);
          grad.addColorStop(0.0, 'rgba(217, 183, 126, 0)');
          grad.addColorStop(0.24, l.c1);
          grad.addColorStop(0.50, l.c2);
          grad.addColorStop(0.76, l.c3);
          grad.addColorStop(1.0, 'rgba(111, 141, 255, 0)');

          vctx.beginPath();
          for (let s = 0; s <= samples; s++) {
            const u = s / samples;
            const x = u * vw;
            const centered = (u - 0.5) * 2;
            const gaussian = Math.exp(-centered * centered * 4.4);
            const y =
              midY +
              Math.sin(u * Math.PI * 2 * l.freq + angle * 2 + l.phase) * maxAmp * l.scale * gaussian +
              Math.cos(u * Math.PI * 4.2 - angle + l.phase) * (maxAmp * 0.25 * l.scale) * gaussian;
            if (s === 0) vctx.moveTo(x, y);
            else vctx.lineTo(x, y);
          }

          vctx.save();
          vctx.strokeStyle = grad;
          vctx.lineWidth = l.width * 3.2;
          vctx.globalAlpha = l.alpha * 0.18;
          vctx.stroke();

          vctx.lineWidth = l.width;
          vctx.globalAlpha = l.alpha;
          vctx.stroke();
          vctx.restore();
        }
      }

      function drawVoice(now) {
        if (!vRunning) return;
        vRaf = requestAnimationFrame(drawVoice);
        renderVoiceFrame(now);
      }

      resizeVoice();
      renderVoiceFrame(performance.now());
      window.addEventListener('resize', () => {
        resizeVoice();
        renderVoiceFrame(performance.now());
      }, { passive: true });

      const startVoice = () => {
        if (vRunning) return;
        vRunning = true;
        vRaf = requestAnimationFrame(drawVoice);
      };

      const stopVoice = () => {
        vRunning = false;
        if (vRaf) cancelAnimationFrame(vRaf);
        vRaf = 0;
      };

      if ('IntersectionObserver' in window) {
        const vObs = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) startVoice();
              else stopVoice();
            });
          },
          { threshold: 0.01 }
        );
        vObs.observe(voiceCanvas);
      } else {
        startVoice();
      }
    }
  }

  /* 5. Real job code sequence (plays once on scroll into view, holds final state) */
  const jobCard = document.getElementById('job-card');
  if (jobCard) {
    const focusLine = document.getElementById('code-focus-line');
    const codeOp = document.getElementById('code-op');
    const testReceived = document.getElementById('test-received');
    const testStatus = document.getElementById('test-status');
    const reviewPill = document.getElementById('review-pill');
    const caption = document.getElementById('job-caption');
    const steps = document.querySelectorAll('.job-step');
    let played = false;

    function setStep(num) {
      steps.forEach((el) => {
        const s = Number(el.dataset.step);
        el.classList.toggle('is-active', s <= num);
      });
    }

    function playJobSequence() {
      if (played) return;
      played = true;

      /* Step 1 (0s): failing state */
      setStep(1);
      if (testReceived) testReceived.classList.add('is-fail');

      /* Step 2 (1.2s): highlight '>' and explain bug */
      window.setTimeout(() => {
        if (focusLine) focusLine.classList.add('is-highlighted');
        if (codeOp) codeOp.classList.add('is-highlighted');
        if (caption) caption.textContent = 'Found it. Free shipping starts at $50.';
      }, 1200);

      /* Step 3 (2.6s): morph '>' -> '>=' (400ms crossfade), test passes */
      window.setTimeout(() => {
        setStep(2);
        if (focusLine) {
          focusLine.classList.remove('is-highlighted');
          focusLine.classList.add('is-fixed');
        }
        if (codeOp) {
          codeOp.classList.remove('is-highlighted');
          codeOp.classList.add('is-fixed');
        }
        if (testReceived) {
          testReceived.textContent = 'Received $0';
          testReceived.classList.remove('is-fail');
          testReceived.classList.add('is-pass');
        }
        if (testStatus) {
          testStatus.textContent = '1 passed';
          testStatus.classList.remove('is-fail');
          testStatus.classList.add('is-pass');
        }
      }, 2600);

      /* Step 4 (3.8s): Ready for review pill + final caption */
      window.setTimeout(() => {
        setStep(3);
        if (reviewPill) {
          reviewPill.classList.add('is-visible');
          reviewPill.removeAttribute('aria-hidden');
        }
        if (caption) caption.textContent = 'One small change. Tests pass.';
      }, 3800);
    }

    if ('IntersectionObserver' in window) {
      const jobObs = new IntersectionObserver(
        (entries, obs) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              playJobSequence();
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.35 }
      );
      jobObs.observe(jobCard);
    } else {
      playJobSequence();
    }
  }

  /* 6. Copy git clone command */
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    let resetTimer = 0;
    btn.addEventListener('click', () => {
      const text = document.querySelector('.clone-cmd').textContent;
      const markCopied = () => {
        btn.textContent = 'Copied';
        btn.classList.add('is-copied');
        window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          btn.textContent = 'Copy';
          btn.classList.remove('is-copied');
        }, 1600);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(markCopied).catch(() => {
          fallbackCopy(text);
          markCopied();
        });
      } else {
        fallbackCopy(text);
        markCopied();
      }
    });
  });

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } catch (_) {
      /* ignore */
    }
    document.body.removeChild(area);
  }
})();
