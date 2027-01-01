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

  /* 2b. Loops in a section run only while it is on screen */
  const sections = document.querySelectorAll('.section');
  if ('IntersectionObserver' in window) {
    const liveObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => entry.target.classList.toggle('is-live', entry.isIntersecting));
    });
    sections.forEach((sec) => liveObs.observe(sec));
  } else {
    sections.forEach((sec) => sec.classList.add('is-live'));
  }

  /* 2c. Space: a slow nebula (WebGL, low resolution) under a parallax star field.
     Without WebGL the CSS gradients on .space stay as the nebula. */
  const nebula = createNebula(document.getElementById('space-nebula'));
  const stars = createStars(document.getElementById('space-stars'));
  const orbits = createOrbits(document.getElementById('orb-orbits'));

  let frame = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const t = now / 1000;
    if (nebula && frame % 3 === 0) nebula.draw(t, window.scrollY);
    if (stars) stars.draw(t, window.scrollY);
    if (orbits && heroSection.classList.contains('is-live')) orbits.draw(t);
    frame++;
  }
  requestAnimationFrame(loop);

  function createNebula(canvas) {
    const gl = canvas && canvas.getContext('webgl', { antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const shader = (type, source) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      return sh;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
      precision highp float;
      uniform vec2 size; uniform float t; uniform float scroll;
      float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return v; }
      void main(){
        vec2 uv=gl_FragCoord.xy/size;
        vec2 p=(gl_FragCoord.xy-.5*size)/min(size.x,size.y*1.3);
        p.y-=scroll;
        vec2 q=vec2(fbm(p*1.5+t*.010),fbm(p*1.5+vec2(5.2,1.3)-t*.008));
        float n=fbm(p*1.9+q*1.9+vec2(t*.012,0.));
        float band=exp(-pow((p.y-p.x*.55+.05+(q.x-.5)*.8)*1.5,2.));
        float cloud=smoothstep(.28,.80,n)*(.50+.95*band);
        float dust=smoothstep(.45,.75,fbm(p*3.4-q*1.4+9.));
        vec3 col=vec3(.012,.018,.046);
        col+=vec3(.09,.22,.68)*cloud*1.15;
        col+=vec3(.36,.15,.68)*smoothstep(.36,.80,q.y)*(.25+cloud)*.95;
        col+=vec3(.72,.40,.16)*pow(smoothstep(.36,.80,n*q.x*2.1),2.)*band*.60;
        col*=1.-dust*.45;
        col/=1.+2.1*max(0.,max(col.b,col.r)-.10);
        col*=mix(1.,.80,smoothstep(.25,.85,length(uv-.5)));
        col+=(hash(gl_FragCoord.xy)-.5)/200.;
        gl_FragColor=vec4(col,1.);
      }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uSize = gl.getUniformLocation(program, 'size');
    const uTime = gl.getUniformLocation(program, 't');
    const uScroll = gl.getUniformLocation(program, 'scroll');
    let lost = false;
    canvas.addEventListener('webglcontextlost', () => { lost = true; canvas.style.display = 'none'; });

    return {
      draw(t, scrollY) {
        if (lost) return;
        /* The clouds are soft, so a third of the resolution is enough */
        const w = Math.max(1, Math.round(canvas.clientWidth / 3));
        const h = Math.max(1, Math.round(canvas.clientHeight / 3));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
        gl.uniform2f(uSize, w, h);
        gl.uniform1f(uTime, t);
        gl.uniform1f(uScroll, scrollY * 0.00016);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  function createStars(canvas) {
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return null;
    const tints = ['255,255,255', '255,255,255', '190,220,255', '159,208,255', '196,180,255', '255,224,176'];
    const sprites = tints.map((rgb) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      glow.addColorStop(0, 'rgba(255,255,255,1)');
      glow.addColorStop(0.1, 'rgba(' + rgb + ',0.9)');
      glow.addColorStop(0.3, 'rgba(' + rgb + ',0.16)');
      glow.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, 64, 64);
      return c;
    });
    let w = 0;
    let h = 0;
    let list = [];
    let meteor = null;
    let nextMeteor = 3;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const grew = canvas.clientWidth !== w || canvas.clientHeight > h;
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      /* A phone's address bar changes the height while scrolling: keep the same sky then */
      if (!grew && list.length) return;
      const count = Math.round(Math.min(420, Math.max(150, (w * h) / 3400)));
      list = Array.from({ length: count }, () => {
        const depth = Math.pow(Math.random(), 3.2);
        return {
          x: Math.random(),
          y: Math.random(),
          depth,
          size: 2.6 + depth * 13,
          alpha: 0.35 + Math.random() * 0.5 + depth * 0.15,
          speed: 0.5 + Math.random() * 1.3,
          phase: Math.random() * 6.28,
          sprite: sprites[Math.floor(Math.random() * sprites.length)]
        };
      });
    }

    return {
      draw(t, scrollY) {
        if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize();
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';
        for (const s of list) {
          const span = h + 40;
          const drift = t * (0.6 + s.depth * 3);
          const y = ((((s.y * span - scrollY * (0.04 + s.depth * 0.22) - drift) % span) + span) % span) - 20;
          ctx.globalAlpha = s.alpha * (0.72 + 0.28 * Math.sin(t * s.speed + s.phase));
          ctx.drawImage(s.sprite, s.x * w - s.size / 2, y - s.size / 2, s.size, s.size);
        }
        drawMeteor(t);
        ctx.globalAlpha = 1;
      }
    };

    function drawMeteor(t) {
      if (!meteor && t > nextMeteor) {
        const left = Math.random() < 0.5;
        meteor = { start: t, x: w * (left ? 0.05 + Math.random() * 0.25 : 0.7 + Math.random() * 0.25), y: h * (0.04 + Math.random() * 0.22), dir: left ? 1 : -1 };
      }
      if (!meteor) return;
      const life = (t - meteor.start) / 1.3;
      if (life >= 1) {
        meteor = null;
        nextMeteor = t + 6 + Math.random() * 6;
        return;
      }
      const reach = Math.min(w, 900) * 0.45;
      const tail = reach * 0.42 * Math.sin(life * Math.PI);
      const x = meteor.x + meteor.dir * reach * life;
      const y = meteor.y + reach * 0.42 * life;
      const tx = x - meteor.dir * tail;
      const ty = y - tail * 0.42;
      const g = ctx.createLinearGradient(x, y, tx, ty);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.3, 'rgba(159,208,255,0.5)');
      g.addColorStop(1, 'rgba(127,120,255,0)');
      ctx.globalAlpha = Math.sin(life * Math.PI);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
  }

  /* 2d. Three lights in orbit around Nova: one per agent. They pass behind the orb and in front of it. */
  function createOrbits(canvas) {
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return null;
    /* Radii are a share of the canvas, which is twice the orb; the glass edge sits at 0.235 */
    const rings = [
      { a: 0.335, b: 0.082, tilt: -0.34, speed: 0.50, phase: 0.4, rgb: '127,211,255' },
      { a: 0.395, b: 0.118, tilt: 0.24, speed: -0.38, phase: 2.5, rgb: '170,142,255' },
      { a: 0.462, b: 0.100, tilt: -0.10, speed: 0.30, phase: 4.4, rgb: '255,205,138' }
    ];
    const steps = 120;
    let size = 0;

    function half(ring, t, front) {
      const head = t * ring.speed + ring.phase;
      const dir = Math.sign(ring.speed);
      ctx.save();
      ctx.rotate(ring.tilt);
      ctx.lineCap = 'butt';
      for (let i = 0; i < steps; i++) {
        const from = head - dir * (i / steps) * Math.PI * 2;
        const to = head - dir * ((i + 1.15) / steps) * Math.PI * 2;
        if (Math.sin((from + to) / 2) > 0 !== front) continue;
        const trail = Math.pow(Math.max(0, 1 - i / (steps * 0.42)), 2);
        ctx.strokeStyle = 'rgba(' + ring.rgb + ',' + (0.13 + trail * 0.8) + ')';
        ctx.lineWidth = 0.9 + trail * 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, ring.a * size, ring.b * size, 0, from, to, dir > 0);
        ctx.stroke();
      }
      if (Math.sin(head) > 0 === front) {
        const x = Math.cos(head) * ring.a * size;
        const y = Math.sin(head) * ring.b * size;
        const r = size * 0.026;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.18, 'rgba(' + ring.rgb + ',0.95)');
        g.addColorStop(0.45, 'rgba(' + ring.rgb + ',0.25)');
        g.addColorStop(1, 'rgba(' + ring.rgb + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    return {
      draw(t) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        size = canvas.clientWidth;
        const px = Math.round(size * dpr);
        if (canvas.width !== px) canvas.width = canvas.height = px;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        ctx.translate(size / 2, size / 2);
        rings.forEach((ring) => half(ring, t, false));
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.235, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        rings.forEach((ring) => half(ring, t, true));
      }
    };
  }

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
