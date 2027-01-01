import { kareButcesi, odakYoneticisi } from './kare.js';
const TAU = 2 * Math.PI;
const agents = {claude:'Claude',gpt:'GPT',gemini:'Gemini'};
const labels = {calisiyor:'Çalışıyor',bekliyor:'Karar bekliyor',bosta:'Boşta'};
const el = (tag, cls) => Object.assign(document.createElement(tag), {className:cls});
const KOBALT_TEMA = typeof document !== 'undefined' && document.documentElement.classList.contains('kobalt');
const TRACK_COLORS = KOBALT_TEMA
  ? [
      [255, 206, 140],
      [176, 220, 255],
      [204, 186, 255],
    ]
  : [
      [255, 214, 168],
      [255, 198, 224],
      [198, 178, 255],
    ];

// Live orbital canvas: subtle traveling comet-light arcs, twinkling diamonds,
// ambient drifting micro-stars, and active job node halos synced with CSS nodes.
export function sky({kutu, tuval, katman, sec, altYazi}) {
  const motion = window.orkestraHareket;
  const butce = kareButcesi();
  const panel = kutu.closest('#cekirdek-panel');
  const ctx = tuval.getContext('2d');
  const nodes = new Map();
  const speed = document.getElementById('donus');
  speed.addEventListener('change',()=>{last=0;request();});
  let width=0,height=0,scale=1,tracks=[],time=0,ambient=0,last=0,frame=0,timer=undefined,active=null,visible=true;
  let spriteOlcek=0, spriteAtlas=null, haleSpriteleri=[], kivilcimSpriteleri=new Map();
  const sparks = Array.from({length: 12}, (_, i) => ({
    track: i % 3,
    angle: (i / 12) * TAU + (i % 3) * 0.7,
    rate: (0.045 + (i % 4) * 0.018) * (i % 2 ? 1 : -0.85),
    size: 1.15 + (i % 3) * 0.55,
    phase: i * 1.37,
  }));

  function spriteleriHazirla(olcek) {
    const sprOlcek = Math.max(2, olcek * 2);
    if (spriteOlcek === sprOlcek && spriteAtlas) return;
    spriteOlcek = sprOlcek;
    const haleR = KOBALT_TEMA ? 13 : 10;
    const haleMid = KOBALT_TEMA ? '0.56' : '0.42';
    const tanimlar = [];
    TRACK_COLORS.forEach(([r, g, b], idx) => {
      tanimlar.push({
        tur: 'hale',
        anahtar: idx,
        yaricap: haleR,
        duraklar: [
          [0, 'rgba(255,252,255,0.95)'],
          [0.35, `rgba(${r},${g},${b},${haleMid})`],
          [1, `rgba(${r},${g},${b},0)`],
        ],
      });
    });
    const gorulen = new Set();
    for (const sp of sparks) {
      const renkIdx = sp.track % TRACK_COLORS.length;
      const anahtar = `${renkIdx}:${sp.size}`;
      if (gorulen.has(anahtar)) continue;
      gorulen.add(anahtar);
      const [r, g, b] = TRACK_COLORS[renkIdx];
      tanimlar.push({
        tur: 'kivilcim',
        anahtar,
        yaricap: sp.size * 5.2,
        duraklar: [
          [0, 'rgba(255,250,244,0.78)'],
          [0.4, `rgba(${r},${g},${b},0.34)`],
          [1, `rgba(${r},${g},${b},0)`],
        ],
      });
    }
    const kutular = tanimlar.map((t) => {
      const pad = Math.ceil(t.yaricap) + 1;
      const boyut = Math.max(2, Math.ceil(pad * 2 * sprOlcek));
      return { ...t, boyut, yarim: boyut / (2 * sprOlcek) };
    });
    const toplamEn = kutular.reduce((t, k) => t + k.boyut + 4, 4);
    const enYuksek = kutular.reduce((m, k) => Math.max(m, k.boyut), 2) + 4;
    const atlas = document.createElement('canvas');
    atlas.width = toplamEn;
    atlas.height = enYuksek;
    const actx = atlas.getContext('2d');
    if (!actx) { spriteAtlas = null; haleSpriteleri = []; kivilcimSpriteleri = new Map(); return; }
    haleSpriteleri = [];
    kivilcimSpriteleri = new Map();
    let ox = 2;
    for (const k of kutular) {
      const cx = ox + k.boyut / 2;
      const cy = 2 + k.boyut / 2;
      actx.save();
      actx.setTransform(sprOlcek, 0, 0, sprOlcek, cx, cy);
      const g = actx.createRadialGradient(0, 0, 0, 0, 0, k.yaricap);
      for (const [konum, renk] of k.duraklar) g.addColorStop(konum, renk);
      actx.fillStyle = g;
      actx.beginPath();
      actx.arc(0, 0, k.yaricap, 0, TAU);
      actx.fill();
      actx.restore();
      const dilim = { sx: ox, sy: 2, sw: k.boyut, sh: k.boyut, yarim: k.yarim };
      if (k.tur === 'hale') haleSpriteleri[k.anahtar] = dilim;
      else kivilcimSpriteleri.set(k.anahtar, dilim);
      ox += k.boyut + 4;
    }
    spriteAtlas = atlas;
  }

  function durdur() {
    if (frame > 0) cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    timer = undefined;
    last = 0;
    butce.sifirla();
  }

  const odak = odakYoneticisi({
    onDegisim: ({ durdu }) => {
      if (durdu) durdur();
      else { last = 0; butce.sifirla(); request(); }
    },
  });

  function position(node) {
    if (active===node) return;
    const {rx,ry,cos,sin,speed} = tracks[node.track];
    const a = node.angle + time*speed;
    const x = Math.cos(a)*rx, y = Math.sin(a)*ry;
    node.x = width/2 + x*cos-y*sin;
    node.y = height/2 + x*sin+y*cos;
    const dx = Math.abs(node.x-width/2), dy=node.y-height/2;
    const behind=dy>height*.25 && dx<Math.min(134,width*.32);
    if (behind!==node.behind) {node.behind=behind;node.button.classList.toggle('behind',behind);}
    node.button.style.transform = 'translate3d('+node.x.toFixed(2)+'px,'+node.y.toFixed(2)+'px,0)';
  }

  function paint() {
    if (!width || !height || !tracks.length) return;
    ctx.setTransform(scale, 0, 0, scale, width * scale / 2, height * scale / 2);
    ctx.clearRect(-width / 2, -height / 2, width, height);
    const animated = !motion.matches;

    tracks.forEach((tr, idx) => {
      const {rx, ry, angle} = tr;
      const [r, g, b] = TRACK_COLORS[idx % TRACK_COLORS.length];
      ctx.save();
      ctx.rotate(angle);

      // Softly breathing orbital ring
      const ringAlpha = animated ? (KOBALT_TEMA ? 0.34 + 0.12 * Math.sin(ambient * 0.9 + idx * 1.9) : 0.26 + 0.08 * Math.sin(ambient * 0.9 + idx * 1.9)) : 0.30;
      ctx.strokeStyle = KOBALT_TEMA
        ? idx === 0
          ? `rgba(255,206,140,${ringAlpha.toFixed(3)})`
          : `rgba(176,224,255,${ringAlpha.toFixed(3)})`
        : `rgba(251,207,180,${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = KOBALT_TEMA ? 1.0 : 0.7;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.stroke();

      // Traveling luminous comet-light arc along each ellipse
      if (animated) {
        const dir = idx % 2 === 0 ? 1 : -1;
        const head = ambient * (0.26 - idx * 0.045) * dir + idx * 2.1;
        const hx = rx * Math.cos(head), hy = ry * Math.sin(head);
        let prevX=hx, prevY=hy;
        for (const part of tr.tail) {
          const x = rx * Math.cos(head - dir * part.offset);
          const y = ry * Math.sin(head - dir * part.offset);
          ctx.strokeStyle = part.color;
          ctx.lineWidth = part.width;
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x,y);
          ctx.stroke();
          prevX=x; prevY=y;
        }
        const hale = haleSpriteleri[idx % haleSpriteleri.length];
        if (spriteAtlas && hale) {
          ctx.drawImage(spriteAtlas, hale.sx, hale.sy, hale.sw, hale.sh, hx - hale.yarim, hy - hale.yarim, hale.yarim * 2, hale.yarim * 2);
        }
        if (KOBALT_TEMA) {
          ctx.strokeStyle = 'rgba(240,250,255,0.85)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(hx - 6.5, hy); ctx.lineTo(hx + 6.5, hy);
          ctx.moveTo(hx, hy - 6.5); ctx.lineTo(hx, hy + 6.5);
          ctx.stroke();
        }
      }

      // Rotate once per track. The inverse-rotated points are cached on resize.
      ctx.rotate(Math.PI/4);
      ctx.fillStyle = KOBALT_TEMA ? '#d8eeff' : '#f6d8c0';
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = .75;
      for (const point of tr.markers) {
        const tw = animated ? .55 + .45*Math.sin(ambient*1.7 + point.phase) : .75;
        const d = point.major ? .85+.35*tw : .6;
        ctx.globalAlpha = .35+.55*tw;
        ctx.fillRect(point.x-d,point.y-d,d*2,d*2);
        if (point.major) {
          const box=2.1+.75*tw;
          ctx.globalAlpha=.34+.48*tw;
          ctx.strokeRect(point.x-box,point.y-box,box*2,box*2);
        }
      }
      ctx.restore();
    });

    // Ambient floating micro-stars drifting gently along the orbits
    if (animated) {
      for (const sp of sparks) {
        const tr = tracks[sp.track];
        if (!tr) continue;
        const a = sp.angle + ambient * sp.rate;
        const lx = Math.cos(a) * tr.rx;
        const ly = Math.sin(a) * tr.ry;
        const x = lx * tr.cos - ly * tr.sin;
        const y = lx * tr.sin + ly * tr.cos;
        // Yörüngede iş varken süs yıldızları geri çekilir; göz küçük Nova'lere gitsin.
        const pulse = (0.42 + 0.58 * Math.sin(ambient * 2.1 + sp.phase)) * (nodes.size ? 0.45 : 1);
        if (pulse <= 0.001) continue;
        const glowSprite = kivilcimSpriteleri.get(`${sp.track % TRACK_COLORS.length}:${sp.size}`);
        if (spriteAtlas && glowSprite) {
          ctx.globalAlpha = Math.min(1, pulse);
          ctx.drawImage(spriteAtlas, glowSprite.sx, glowSprite.sy, glowSprite.sw, glowSprite.sh, x - glowSprite.yarim, y - glowSprite.yarim, glowSprite.yarim * 2, glowSprite.yarim * 2);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Soft orbital pulse rings around active job nodes
    if (animated && nodes.size) {
      for (const n of nodes.values()) {
        if (n.x === undefined || n.y === undefined || n.behind) continue;
        const nx = n.x - width / 2;
        const ny = n.y - height / 2;
        // Yalnız çalışan küçük Nova'lerin çevresinde şampanya bir dalga; boştakiler sakin kalır.
        if (n.button.dataset.state !== 'calisiyor') continue;
        const c = KOBALT_TEMA ? [255, 214, 160] : [255, 220, 176];
        const ringT = (ambient * 0.65 + (n.angle || 0)) % 1;
        const radius = 8 + ringT * 18;
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${((1 - ringT) * 0.42).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(nx, ny, radius, 0, TAU);
        ctx.stroke();
      }
    }
  }

  function tick(now) {
    frame=0;
    if (!visible || document.hidden || panel.hidden || !width || !height || odak.durdu()) {durdur();return;}
    // Yörünge çok yavaş hareket eder; odakta 30, odak dışı konuşma/iş varken en çok 12 çizim/sn yeterli.
    const hedefFps = Math.min(30, odak.azamiFps());
    if (!motion.matches && !butce.hazir(now,hedefFps)) { request(now); return; }
    const rate = Number(speed.value);
    const dt = (last ? Math.min(50, now - last) * 0.001 : 0) * odak.hizCarpani(now);
    const anim = !motion.matches;
    const movingNodes = anim && !active && nodes.size && rate;
    if (anim) ambient += dt * (rate > 0 ? Math.max(0.55, rate) : 0.45);
    if (movingNodes) time += dt * rate;
    last = anim ? now : 0;
    for (const n of nodes.values()) position(n);
    paint();
    odak.tazele();
    if (anim && !odak.durdu()) request(now);
  }
  function request(now) {
    if (frame || timer !== undefined || !visible || document.hidden || panel.hidden || odak.durdu()) return;
    if (now === undefined) frame = requestAnimationFrame(tick);
    else timer = butce.sonra(now, () => { timer = undefined; request(); });
  }
  function resetSchedule() {
    durdur();
    odak.tazele();
    request();
  }
  function close(){
    if(!active)return;
    active.button.setAttribute('aria-expanded','false');
    active=null;
    last=0;
    odak.tazele();
    if (odak.durdu()) { for (const n of nodes.values()) position(n); paint(); }
    else request();
  }
  function reveal(node) {
    if (node===active) return;
    close();
    active=node;
    const cardWidth=Math.min(width-24,258);
    const dx=Math.max(12-node.x,Math.min(width-12-node.x-cardWidth,-cardWidth/2));
    node.card.style.left=(22+dx)+'px';
    node.card.classList.toggle('below',node.y<132);
    node.button.setAttribute('aria-expanded','true');
  }
  function resize(){
    const r=kutu.getBoundingClientRect();
    if(!r.width||!r.height)return;
    const nextScale=Math.min(devicePixelRatio||1,2);
    if(width===r.width && height===r.height && scale===nextScale)return;
    width=r.width;height=r.height;
    scale=nextScale;
    tuval.width=Math.round(width*scale);tuval.height=Math.round(height*scale);
    spriteleriHazirla(scale);
    const base=Math.min(height*.5,width*.45);
    const wide=Math.min(width*.45,height*.66);
    tracks=[[wide,base*.49,-.235,.083],[Math.min(wide*.96,base*.99),base*.73,-.14,.063],[Math.min(wide*.90,base*.87),base*.91,-.38,.049]].map(([rx,ry,angle,spd],idx)=>{
      if(width<600){rx=Math.min(width*.43,rx);ry=Math.min(height*.44,Math.max(ry,width*.34));}
      const rgb=TRACK_COLORS[idx].join(',');
      const tail=Array.from({length:22},(_,i)=>{
        const k=(1-i/22)**2;
        return {offset:(i+1)*.62/22,width:.8+1.5*k,color:'rgba('+rgb+','+(.46*k).toFixed(3)+')'};
      });
      const markers=Array.from({length:48},(_,i)=>{
        const a=TAU*i/48+.125, x=rx*Math.cos(a), y=ry*Math.sin(a);
        return {x:(x+y)*Math.SQRT1_2,y:(y-x)*Math.SQRT1_2,major:i%12===0,phase:i*.72+idx*1.4};
      });
      return {rx,ry,angle,tail,markers,color:'rgb('+rgb+')',cos:Math.cos(angle),sin:Math.sin(angle),speed:spd};
    });
    close();
    if (odak.durdu()) { for (const n of nodes.values()) position(n); paint(); }
    else request();
  }
  function create(id){
    const button=el('button','profil');
    button.type='button';
    button.setAttribute('aria-expanded','false');
    const star=el('span','yildiz'), card=el('span','profil-kart');
    const header=el('span','profil-bas'), agent=el('b',''), state=el('span','');
    const title=el('strong',''), info=el('small','');
    header.append(agent,state);card.append(header,title,info);
    button.append(star,card);
    const n={id,button,card,agent,state,title,info};
    let touch=false;
    button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')reveal(n);});
    button.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&active===n)close();});
    button.addEventListener('pointerdown',e=>{touch=e.pointerType==='touch'&&active!==n;});
    button.addEventListener('focus',()=>reveal(n));
    button.addEventListener('blur',()=>{if(active===n)close();});
    button.addEventListener('click',()=>{
      if(touch){touch=false;reveal(n);return;}
      close();sec(id);
    });
    katman.append(button);nodes.set(id,n);
    return n;
  }
  function guncelle(jobs) {
    const ids=new Set(jobs.map(j=>j.id));
    for (const [id,n] of nodes) if(!ids.has(id)){
      if(active===n)close();
      n.button.remove();nodes.delete(id);
    }
    // Keep each live session in its slot when the API reorders or adds jobs.
    const tracksUsed=[[],[],[]];
    for(const existing of nodes.values()) tracksUsed[existing.track].push(existing.angle);
    const starts=[-.69,2.86,-.93];
    function slot(n) {
      n.track=tracksUsed.reduce((best,list,i)=>list.length<tracksUsed[best].length?i:best,0);
      const used=tracksUsed[n.track].sort((a,b)=>a-b);
      let angle=starts[n.track],gap=0;
      used.forEach((a,i)=>{
        const next=used[i+1]??used[0]+TAU;
        if(next-a>gap){gap=next-a;angle=(next+a)*.5;}
      });
      n.angle=(angle+TAU)%TAU;
      used.push(n.angle);
    }
    jobs.forEach(job=>{
      const n=nodes.get(job.id)??create(job.id);
      if(n.track===undefined)slot(n);
      n.button.dataset.ajan=job.ajan;
      n.button.dataset.state=job.profilDurum;
      n.button.toggleAttribute('data-cakisma',job.cakisma);
      n.button.toggleAttribute('data-karar',job.profilDurum==='bekliyor');
      n.agent.textContent=agents[job.ajan]||job.ajan;
      n.state.textContent=[labels[job.profilDurum]||'Açık',job.cakisma && 'Ortak dosya'].filter(Boolean).join(' · ');
      n.title.textContent=job.gorev||'Oturum';
      n.info.textContent=[job.proje?.split(/[\\/]/).pop(),altYazi(job).replace(/^Karar bekliyor · /,'')].filter(Boolean).join(' · ');
      n.button.setAttribute('aria-label',[n.agent.textContent,n.title.textContent,n.state.textContent,n.info.textContent].join(', '));
    });
    odak.tazele();
    if (odak.durdu()) { for (const n of nodes.values()) position(n); paint(); }
    else request();
  }
  document.addEventListener('pointerdown',e=>{if(active&&!active.button.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){e.preventDefault();close();}},true);
  new ResizeObserver(resize).observe(kutu);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resetSchedule();}).observe(kutu);
  document.addEventListener('visibilitychange', resetSchedule);
  window.addEventListener('orkestra:sekme',()=>{close();resetSchedule();});
  motion.addEventListener('change',()=>{paint();resetSchedule();});
  resize();
  return {guncelle,secili(id){for(const n of nodes.values())n.button.setAttribute('aria-pressed',String(n.id===id));}};
}
