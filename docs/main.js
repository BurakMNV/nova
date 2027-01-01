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
  const traveller = createTraveller(document.getElementById('nova-orb'));
  const liquids = createLiquids(document.querySelectorAll('[data-liquid]'));

  let frame = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const t = now / 1000;
    if (nebula && frame % 3 === 0) nebula.draw(t, window.scrollY);
    if (traveller) traveller.draw(t);
    if (stars) stars.draw(t, window.scrollY);
    if (orbits && (!traveller || traveller.rings > 0.02)) orbits.draw(t);
    if (liquids) liquids.draw(t);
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
        col+=vec3(.52,.17,.36)*smoothstep(.40,.78,q.x)*cloud*.55;
        col+=vec3(.03,.30,.36)*smoothstep(.50,.85,1.-q.y)*cloud*.50;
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
    /* Stardust the orb sheds while it travels, in page coordinates */
    let specks = [];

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
        specks = specks.filter((s) => t - s.born < s.life);
        for (const s of specks) {
          const age = (t - s.born) / s.life;
          const size = s.size * (1 - age * 0.6);
          ctx.globalAlpha = (1 - age) * (1 - age) * 0.95;
          ctx.drawImage(s.sprite, s.x + s.vx * age - size / 2, s.y - scrollY + s.vy * age - size / 2, size, size);
        }
        drawMeteor(t);
        ctx.globalAlpha = 1;
      },
      dust(x, y, radius, amount, t) {
        for (let n = 0; n < amount && specks.length < 160; n++) {
          const a = Math.random() * 6.283;
          specks.push({
            x: x + Math.cos(a) * radius,
            y: y + window.scrollY + Math.sin(a) * radius,
            vx: Math.cos(a) * 26 + (Math.random() - 0.5) * 30,
            vy: Math.sin(a) * 26 + (Math.random() - 0.5) * 30,
            size: 4 + Math.random() * Math.random() * 20,
            life: 0.7 + Math.random() * 1.1,
            born: t,
            sprite: sprites[1 + Math.floor(Math.random() * (sprites.length - 1))]
          });
        }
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
      { a: 0.335, b: 0.082, tilt: -0.34, speed: 0.50, phase: 0.4, rgb: '153,222,237' },
      { a: 0.395, b: 0.118, tilt: 0.24, speed: -0.38, phase: 2.5, rgb: '208,152,240' },
      { a: 0.462, b: 0.100, tilt: -0.10, speed: 0.30, phase: 4.4, rgb: '250,188,148' }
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
        const px = Math.min(1100, Math.round(size * dpr));
        if (canvas.width !== px) canvas.width = canvas.height = px;
        ctx.setTransform(px / size, 0, 0, px / size, 0, 0);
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

  /* 2e. Liquid surfaces: every [data-liquid] element is a body of fluid, drawn by one shared WebGL context.
     opal = bright, dark ink on top; ink = dark glass with an iridescent rim; drop = a large dark drop.
     Without WebGL the CSS backgrounds stay. */
  function createLiquids(elements) {
    const gl = document.createElement('canvas').getContext('webgl', { antialias: false, depth: false, premultipliedAlpha: true });
    if (!gl || !elements.length) return null;
    const PAD = 32;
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
      uniform vec2 size, body, tapAt; uniform vec3 mouse;
      uniform float dpr, t, kind, hue, seed, tap, press;
      float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float v=0.,a=.55; for(int i=0;i<3;i++){ v+=a*noise(p); p=mat2(1.5,1.1,-1.1,1.5)*p; a*=.45; } return v; }
      float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
      /* Nova's in-between tones: ice, periwinkle, orchid, rose, apricot, champagne */
      vec3 tone(float x){
        x=fract(x)*6.; float f=smoothstep(0.,1.,fract(x));
        vec3 a=vec3(.60,.87,.93),b=vec3(.60,.65,.97),c=vec3(.80,.58,.93),d=vec3(.95,.60,.69),e=vec3(.98,.73,.53),g=vec3(.96,.88,.71);
        if(x<1.) return mix(a,b,f); if(x<2.) return mix(b,c,f); if(x<3.) return mix(c,d,f);
        if(x<4.) return mix(d,e,f); if(x<5.) return mix(e,g,f); return mix(g,a,f);
      }
      float shape(vec2 p){
        float big=step(1.5,kind);
        float r=min(body.x,body.y);
        vec2 q=abs(p)-body+r;
        float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
        float sway=noise(p*mix(.021,.011,big)+vec2(t*.38+seed,seed-t*.25))-.5;
        d+=sway*mix(6.,22.,big)*(1.+mouse.z*.5);
        d=smin(d,length(p-mouse.xy)-mix(13.,46.,big)*mouse.z,mix(22.,40.,big));
        if(tap<1.6){ float l=length(p-tapAt); d+=sin(l*.16-tap*15.)*exp(-tap*3.2-l*.012)*4.5; }
        if(mod(kind,3.)<2.5 && body.y>24.){
          for(int i=0;i<2;i++){
            float k=float(i), a=t*(.34-k*.52)+seed+k*2.6;
            float out_=mix(5.,7.,big)+mix(8.,13.,big)*sin(t*(.62+k*.17)+seed*2.+k*2.);
            vec2 c=vec2(cos(a),sin(a))*(body+out_);
            d=smin(d,length(p-c)-mix(5.2-k*1.3,9.-k*2.5,big),mix(16.,24.,big));
          }
        }
        return d;
      }
      void main(){
        vec2 p=gl_FragCoord.xy/dpr-.5*size;
        p*=1.+press*vec2(-.025,.07);
        float big=step(1.5,kind);
        float d=shape(p);
        float e1=mix(3.,7.,big);
        vec2 g=vec2(shape(p+vec2(e1,0.))-d,shape(p+vec2(0.,e1))-d)/e1;
        float edge=mix(min(body.y,24.),54.,big);
        float s=1.-clamp(-d/edge,0.,1.);
        s*=s;
        float sc=mix(mix(.0115,.016,step(.5,kind)),.0085,big);
        vec2 u=p*sc+seed+g*s*.5;
        u-=(mouse.xy-p)*sc*mouse.z*.35*exp(-dot(p-mouse.xy,p-mouse.xy)*mix(.0012,.00016,big));
        vec2 w=vec2(fbm(u+vec2(t*.13,0.)),fbm(u+vec2(4.7,2.1-t*.11)));
        float f=fbm(u*1.15+w*2.7);
        float f2=fbm((p+vec2(2.5,0.))*sc+seed+g*s*.5+w*.2)-fbm((p+vec2(0.,2.5))*sc+seed+g*s*.5+w*.2);
        vec3 n=normalize(vec3(g*s*1.25+vec2(f2,-f2)*1.3+(w-.5)*.35,sqrt(max(1.-s*s*.9,.06))));
        vec3 light=normalize(vec3(-.42,.78,.62));
        float gloss=max(dot(n,normalize(light+vec3(0.,0.,1.))),0.);
        float spec=pow(gloss,90.)+.22*pow(gloss,18.)*s;
        float rim=pow(s,1.6);
        float x=f*1.9+w.x*.9+p.x/body.x*.16+t*.025+hue;
        vec3 col; float alpha=smoothstep(.75,-.75,d);
        if(kind<.5){
          /* Two or three neighbouring tones at a time, drifting slowly through the family */
          float y=.25+.06*sin(t*.11)+(f-.5)*.42+p.x/body.x*.17-n.y*.04;
          col=tone(y);
          float fold=smoothstep(.40,.66,w.x);
          col=mix(col*vec3(.80,.74,.88),col,fold);
          col=mix(col,vec3(1.,.97,.95),.50*smoothstep(.50,.78,w.y));
          col*=.82+.26*dot(n,light);
          col=mix(col,vec3(.96,.70,.50),rim*smoothstep(.35,-.8,n.y)*(.62+.38*smoothstep(-.6,.8,p.x/body.x)));
          col+=tone(y+.45)*rim*smoothstep(.1,.9,n.y)*.20+spec*.85;
          x=y;
        } else {
          float band=mix(x,hue+(f-.5)*.55+p.y/body.y*.05,big);
          float vein=smoothstep(.42,.72,f)*mix(.40,.07+.68*smoothstep(.34,1.02,length(p/body)),big);
          col=vec3(.040,.034,.088)+tone(band)*vein;
          col+=tone(band+.16+n.x*.22)*rim*mix(.95,.85,big)*(.55+.45*dot(n,light));
          col+=spec*.8;
          alpha*=.94;
        }
        float halo=exp(-max(d,0.)/mix(10.,15.,big))*mix(mix(.26,.13,step(.5,kind)),.20,big)*(1.-alpha);
        vec2 e=.5*size-abs(gl_FragCoord.xy/dpr-.5*size);
        halo*=smoothstep(0.,16.,min(e.x,e.y));
        gl_FragColor=vec4(col*alpha+tone(kind<.5?.25+.06*sin(t*.11):mix(.3,hue,big))*halo,alpha+halo*.35);
      }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = {};
    ['size', 'body', 'tapAt', 'mouse', 'dpr', 't', 'kind', 'hue', 'seed', 'tap', 'press'].forEach((name) => {
      u[name] = gl.getUniformLocation(program, name);
    });

    const kinds = { opal: 0, ink: 1, drop: 2 };
    const root = document.documentElement;
    const items = [...elements].map((el, i) => {
      const canvas = document.createElement('canvas');
      canvas.className = 'liquid';
      canvas.setAttribute('aria-hidden', 'true');
      el.prepend(canvas);
      const item = {
        el, canvas, ctx: canvas.getContext('2d'), kind: kinds[el.dataset.liquid], hue: Number(el.dataset.hue || 0), seed: 1.7 + i * 3.1,
        seen: false, hover: 0, over: false, press: 0, down: false, x: 0, y: 0, mx: 0, my: 0, tap: -9, tx: 0, ty: 0, clock: i * 7
      };
      const track = (e) => {
        const r = el.getBoundingClientRect();
        item.mx = e.clientX - r.left - r.width / 2;
        item.my = r.top + r.height / 2 - e.clientY;
      };
      el.addEventListener('pointerenter', (e) => { track(e); item.x = item.mx; item.y = item.my; item.over = true; });
      el.addEventListener('pointermove', track);
      el.addEventListener('pointerleave', () => { item.over = item.down = false; });
      el.addEventListener('pointerdown', (e) => { track(e); item.down = true; item.tap = performance.now() / 1000; item.tx = item.mx; item.ty = item.my; });
      ['pointerup', 'pointercancel'].forEach((type) => el.addEventListener(type, () => { item.down = false; }));
      return item;
    });

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entries) => entries.forEach((entry) => {
        items.find((item) => item.el === entry.target).seen = entry.isIntersecting;
      }), { rootMargin: '40px' });
      items.forEach((item) => obs.observe(item.el));
    } else {
      items.forEach((item) => { item.seen = true; });
    }
    root.classList.add('has-liquid');
    let lost = false;
    gl.canvas.addEventListener('webglcontextlost', () => { lost = true; root.classList.remove('has-liquid'); });
    let last = 0;

    return {
      draw(t) {
        /* 60 frames a second is plenty, also on a 144 Hz screen */
        const dt = Math.min(t - last, 0.1);
        if (lost || dt < 0.0125) return;
        last = t;
        const ease = 1 - Math.exp(-dt * 9);
        for (const item of items) {
          if (!item.seen) continue;
          const w = item.el.offsetWidth + PAD * 2;
          const h = item.el.offsetHeight + PAD * 2;
          const dpr = Math.min(window.devicePixelRatio || 1, item.kind === 2 ? 1.25 : 2);
          const pw = Math.round(w * dpr);
          const ph = Math.round(h * dpr);
          if (item.canvas.width !== pw || item.canvas.height !== ph) {
            item.canvas.width = pw;
            item.canvas.height = ph;
          }
          if (gl.canvas.width < pw) gl.canvas.width = pw;
          if (gl.canvas.height < ph) gl.canvas.height = ph;
          item.hover += ((item.over ? 1 : 0) - item.hover) * ease;
          item.press += ((item.down ? 1 : 0) - item.press) * ease * 1.6;
          item.x += (item.mx - item.x) * ease;
          item.y += (item.my - item.y) * ease;
          item.clock += dt * (1 + item.hover * 1.4);
          gl.viewport(0, 0, pw, ph);
          gl.uniform2f(u.size, w, h);
          gl.uniform2f(u.body, w / 2 - PAD - 1, h / 2 - PAD - 1);
          gl.uniform2f(u.tapAt, item.tx, item.ty);
          gl.uniform3f(u.mouse, item.x, item.y, item.hover);
          gl.uniform1f(u.dpr, dpr);
          gl.uniform1f(u.t, item.clock);
          gl.uniform1f(u.kind, item.kind);
          gl.uniform1f(u.hue, item.hue);
          gl.uniform1f(u.seed, item.seed);
          gl.uniform1f(u.tap, t - item.tap);
          gl.uniform1f(u.press, item.press);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          item.ctx.clearRect(0, 0, pw, ph);
          item.ctx.drawImage(gl.canvas, 0, gl.canvas.height - ph, pw, ph, 0, 0, pw, ph);
        }
      }
    };
  }

  /* 2f. Nova travels: the orb glides down the page with the scroll and settles in each section's .orb-slot.
     It is placed in page coordinates, so while it rests in a slot it scrolls natively with the page. */
  function createTraveller(el) {
    const slots = [...document.querySelectorAll('.orb-slot')];
    if (!el || slots.length < 2) return null;
    const main = document.getElementById('main');
    main.append(el);
    const rings = el.querySelector('.orb-orbits');
    const glow = el.querySelector('.orb-glow');
    /* The orb rests around each stop for this share of the way, then travels */
    const rest = 0.14;
    let way = null;
    let last = 0;
    let px = 0;
    let py = 0;
    let vx = 0;
    let vy = 0;
    const mix = (a, b, k) => a + (b - a) * k;
    const clamp = (v) => Math.min(1, Math.max(0, v));

    const traveller = {
      rings: 1,
      draw(t) {
        const dt = Math.min(Math.max(t - last, 0.001), 0.1);
        last = t;
        const origin = main.getBoundingClientRect();
        const vh = window.innerHeight;
        const maxScroll = document.documentElement.scrollHeight - vh;
        const scroll = window.scrollY;
        let before = -1;
        const stops = slots.map((slot, i) => {
          const r = slot.getBoundingClientRect();
          const y = r.top - origin.top + r.height / 2;
          const at = i === 0 ? 0 : Math.max(before + 1, Math.min(y + origin.top + scroll - vh * Number(slot.dataset.at || 0.5), maxScroll - (slots.length - 1 - i)));
          before = at;
          return { x: r.left - origin.left + r.width / 2, y, size: r.width, at, rings: Number(slot.dataset.rings || 1), swing: Number(slot.dataset.swing || 0) };
        });

        let i = 0;
        while (i < stops.length - 2 && scroll >= stops[i + 1].at) i++;
        const target = i + clamp((scroll - stops[i].at) / (stops[i + 1].at - stops[i].at));
        /* The position on the way is eased, not the pixels: that is what makes it flow */
        way = way === null ? target : way + (target - way) * (1 - Math.exp(-dt * 7));
        if (Math.abs(target - way) < 0.0002) way = target;

        const leg = Math.min(stops.length - 2, Math.floor(way));
        const a = stops[leg];
        const b = stops[leg + 1];
        const raw = clamp((way - leg - rest) / (1 - rest * 2));
        const k = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
        const arc = Math.sin(k * Math.PI);
        const x = mix(a.x, b.x, k) + arc * b.swing * origin.width;
        const y = mix(a.y, b.y, k);
        const size = mix(a.size, b.size, k);

        /* Liquid body: it stretches along its way and leans into the turn */
        const sx = (x - px) / dt;
        const sy = (y - py) / dt;
        px = x;
        py = y;
        const follow = 1 - Math.exp(-dt * 10);
        vx += ((Math.abs(sx) < 9000 ? sx : 0) - vx) * follow;
        vy += ((Math.abs(sy) < 9000 ? sy : 0) - vy) * follow;
        const speed = Math.hypot(vx, vy);
        const stretch = arc * Math.min(0.13, speed / 14000);
        const angle = Math.atan2(vy, vx);
        const lean = arc * (b.x >= a.x ? 1 : -1) * 16;
        el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + (size / el.offsetWidth).toFixed(4) + ') rotate(' + angle.toFixed(3) + 'rad) scale(' + (1 + stretch).toFixed(4) + ',' + (1 - stretch * 0.8).toFixed(4) + ') rotate(' + (-angle).toFixed(3) + 'rad) rotate(' + lean.toFixed(2) + 'deg)';

        traveller.rings = mix(a.rings, b.rings, k);
        rings.style.opacity = traveller.rings.toFixed(3);
        glow.style.opacity = (0.25 + 0.75 * traveller.rings).toFixed(3);
        if (stars && arc > 0.05 && speed > 60) {
          stars.dust(x + origin.left, y + origin.top, size * 0.44, Math.min(4, 1 + speed / 700), t);
        }
      }
    };
    document.documentElement.classList.add('has-traveller');
    return traveller;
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
    const label = btn.querySelector('.copy-label');
    let resetTimer = 0;
    btn.addEventListener('click', () => {
      const text = document.querySelector('.clone-cmd').textContent;
      const markCopied = () => {
        label.textContent = 'Copied';
        btn.classList.add('is-copied');
        window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          label.textContent = 'Copy';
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
