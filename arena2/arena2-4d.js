(() => {
  'use strict';

  const { audio, buildGummyBearMesh, buildThiefManMesh, buildTorusMesh, buildCylinderMesh, buildSphereMesh } = window.GummyApp;

  const FLAVORS_4D = [
    { id: 'cyan', name: 'Hyper Cyan', rgb: [0.10, 0.88, 1.0], core: [0.72, 0.98, 1.0], pts: 2 },
    { id: 'cherry', name: 'Cherry Nova', rgb: [1.0, 0.14, 0.36], core: [1.0, 0.62, 0.74], pts: 2 },
    { id: 'mango', name: 'Mango Tesseract', rgb: [1.0, 0.68, 0.08], core: [1.0, 0.94, 0.56], pts: 2 },
    { id: 'grape', name: 'Quantum Grape', rgb: [0.64, 0.22, 1.0], core: [0.88, 0.66, 1.0], pts: 2 },
    { id: 'lime', name: 'Neon Lime', rgb: [0.24, 0.96, 0.42], core: [0.72, 1.0, 0.78], pts: 2 },
    { id: 'gold', name: '24K 4D Gold', rgb: [1.0, 0.78, 0.14], core: [1.0, 0.98, 0.76], pts: 5, isGold: true }
  ];

  // =========================================================================
  // 4D MATH & TESSERACT PROJECTION
  // =========================================================================
  function project4Dto3D(x, y, z, w, wCam, xwRad, zwRad) {
    const dw = w - wCam;
    const cxw = Math.cos(xwRad), sxw = Math.sin(xwRad);
    const x1 = x * cxw - dw * sxw;
    const w1 = x * sxw + dw * cxw;

    const czw = Math.cos(zwRad), szw = Math.sin(zwRad);
    const z2 = z * czw - w1 * szw;
    const w2 = z * szw + w1 * czw;

    const wDist = Math.max(2.2, 7.5 - w2);
    const p4 = 7.5 / wDist;
    return [x1 * p4, y, z2 * p4, w2, p4];
  }

  const TESSERACT_VERTS = [];
  for (let i = 0; i < 16; i++) {
    TESSERACT_VERTS.push([
      (i & 1) ? 1 : -1,
      (i & 2) ? 1 : -1,
      (i & 4) ? 1 : -1,
      (i & 8) ? 1 : -1
    ]);
  }
  const TESSERACT_EDGES = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (i < j) TESSERACT_EDGES.push([i, j]);
    }
  }

  const STARFIELD_4D = Array.from({ length: 48 }, () => ({
    x: (Math.random() - 0.5) * 38,
    y: 1.5 + Math.random() * 18,
    z: (Math.random() - 0.5) * 32,
    w: (Math.random() - 0.5) * 8,
    s: 0.05 + Math.random() * 0.07
  }));

  // =========================================================================
  // 4D PHYSICS WORLD (X, Y, Z, W)
  // =========================================================================
  class World4D {
    constructor() {
      this.bears = [];
      this.particles = [];
      this.shockwaves = [];
      this.blackHoles = [];
      this.bounds = { x: 10.5, y: 15.0, z: 8.0, w: 5.0 };
      this.gravity = -21.0;
      this.bounciness = 0.80;
      this.score = 0;
      this.wCam = 0.0;
      this.xwAngle = 0.31;
      this.zwAngle = -0.21;
      this.autoRotate4D = true;
      this.activeField = null;
      this.grab = null;
      this.slingshot = null;

      this.hoops = [
        { x: 4.5, y: 4.8, baseY: 4.8, z: -2.8, w: 0.0, radius: 1.65, phase: 0, pulse: 0 },
        { x: -4.5, y: 5.5, baseY: 5.5, z: -3.4, w: 2.0, radius: 1.55, phase: 2.1, pulse: 0 }
      ];
      this.trampoline = { x: 0, z: 2.2, w: 0, radius: 2.35, pulse: 0 };

      this.boss = {
        active: false,
        hp: 120,
        maxHp: 120,
        x: 0, z: -2.0, w: 0,
        yaw: 0,
        targetX: 0, targetZ: 0,
        phaseTimer: 4.5,
        hitFlash: 0,
        animTime: 0
      };

      this.portals = { a: null, b: null, next: 'a' };
      this.bumpers = [];
      this.lootGummies = [];
      this.gravityMode = 'normal'; // 'normal' | 'zerog' | 'antig'
      this.survival = { active: false, wave: 0, repelled: 0, waveTimer: 0, thieves: [] };
      this.pvp = {
        active: false,
        p1Score: 0,
        p2Score: 0,
        p1: { x: -5.5, y: 1.5, z: 0, w: 0 },
        p2: { x: 5.5, y: 1.5, z: 0, w: 0 }
      };
      this.keys = {};
      this.paused = false;

      const prog = window.GummyApp && window.GummyApp.progression;
      this.selectedHat = (prog && prog.data.selectedHat) || 'none';
      this.selectedSkin = (prog && prog.data.selectedSkin) || 'default';
      this.arenaTheme = (prog && prog.data.selectedArenaTheme) || 'quantum';
      this.beatPulse = 0;

      this.onScore = null;
      this.onBossUpdate = null;
      this.onSurvivalUpdate = null;
      this.onPvpUpdate = null;
      this.onCoinsUpdate = null;
      this.onToast = null;
    }

    cycleGravityMode() {
      const order = ['normal', 'zerog', 'antig'];
      const next = order[(order.indexOf(this.gravityMode) + 1) % order.length];
      this.gravityMode = next;
      this.gravity = next === 'normal' ? -21.0 : next === 'zerog' ? 0.0 : 14.0;
      if (next !== 'normal') {
        for (const b of this.bears) {
          b.vy += next === 'zerog' ? 4.5 : 8.5;
        }
        if (window.GummyApp.progression) window.GummyApp.progression.unlock('zero_g_4d');
      }
      return next;
    }

    placeBumper(x, y, z) {
      const b = { x, y: Math.max(1.4, y), z, w: this.wCam, radius: 1.35, pulse: 1.0 };
      this.bumpers.push(b);
      if (this.bumpers.length > 16) this.bumpers.shift();
      this.spawnParticles(b.x, b.y, b.z, b.w, [1.0, 0.25, 0.85], 14, 1.1);
      return b;
    }

    clearBumpers() {
      this.bumpers = [];
    }

    togglePvp() {
      this.pvp.active = !this.pvp.active;
      this.pvp.p1Score = 0;
      this.pvp.p2Score = 0;
      this.pvp.p1 = { x: -5.5, y: 1.5, z: 0, w: this.wCam };
      this.pvp.p2 = { x: 5.5, y: 1.5, z: 0, w: this.wCam };
      if (this.pvp.active) {
        this.survival.active = false;
        this.boss.active = false;
        if (this.onSurvivalUpdate) this.onSurvivalUpdate();
        if (this.onBossUpdate) this.onBossUpdate();
        while (this.bears.length < 5) this.spawnBear((Math.random() - 0.5) * 4, 5, (Math.random() - 0.5) * 4, this.wCam);
      }
      if (this.onPvpUpdate) this.onPvpUpdate();
    }

    exportLevel() {
      return {
        v: 1,
        gravityMode: this.gravityMode,
        arenaTheme: this.arenaTheme,
        portals: { a: this.portals.a, b: this.portals.b },
        bumpers: this.bumpers.map((bm) => ({ x: +bm.x.toFixed(2), y: +bm.y.toFixed(2), z: +bm.z.toFixed(2), w: +bm.w.toFixed(2) }))
      };
    }

    importLevel(data) {
      if (!data || typeof data !== 'object') return false;
      this.clearPortals();
      this.clearBumpers();
      if (data.portals && data.portals.a) this.portals.a = { ...data.portals.a, radius: 1.65, pulse: 0.8 };
      if (data.portals && data.portals.b) this.portals.b = { ...data.portals.b, radius: 1.65, pulse: 0.8 };
      if (Array.isArray(data.bumpers)) {
        for (const bm of data.bumpers.slice(0, 16)) {
          this.bumpers.push({ x: bm.x || 0, y: Math.max(1.4, bm.y || 2), z: bm.z || 0, w: bm.w || 0, radius: 1.35, pulse: 0.6 });
        }
      }
      if (data.gravityMode && ['normal', 'zerog', 'antig'].includes(data.gravityMode)) {
        this.gravityMode = data.gravityMode;
        this.gravity = data.gravityMode === 'normal' ? -21.0 : data.gravityMode === 'zerog' ? 0.0 : 14.0;
      }
      if (data.arenaTheme) this.arenaTheme = data.arenaTheme;
      return true;
    }

    loadPreset(name) {
      if (name === 'pinball') {
        this.importLevel({
          gravityMode: 'normal',
          bumpers: [
            { x: -4.2, y: 2.2, z: -2.0, w: 0 },
            { x: 4.2, y: 2.2, z: -2.0, w: 0 },
            { x: 0, y: 3.4, z: 0.5, w: 0 },
            { x: -2.5, y: 2.5, z: 3.0, w: 1.5 },
            { x: 2.5, y: 2.5, z: 3.0, w: -1.5 }
          ]
        });
      } else if (name === 'gauntlet') {
        this.importLevel({
          gravityMode: 'normal',
          portals: {
            a: { x: -6.0, y: 2.6, z: 0, w: -2.0 },
            b: { x: 6.0, y: 5.5, z: -2.5, w: 2.0 }
          },
          bumpers: [{ x: 0, y: 3.0, z: 0, w: 0 }]
        });
      } else if (name === 'zerog') {
        this.importLevel({
          gravityMode: 'zerog',
          bumpers: [
            { x: -4, y: 4.5, z: 0, w: 0 },
            { x: 4, y: 4.5, z: 0, w: 0 }
          ]
        });
      }
    }

    placePortal(x, y, z) {
      const slot = this.portals.next;
      this.portals[slot] = { x, y: Math.max(1.8, y), z, w: this.wCam, radius: 1.65, pulse: 1.0 };
      this.portals.next = slot === 'a' ? 'b' : 'a';
      this.spawnParticles(x, Math.max(1.8, y), z, this.wCam, slot === 'a' ? [0.1, 0.9, 1.0] : [1.0, 0.5, 0.1], 18, 1.2);
      return slot;
    }

    clearPortals() {
      this.portals.a = null;
      this.portals.b = null;
      this.portals.next = 'a';
    }

    toggleSurvival() {
      this.survival.active = !this.survival.active;
      this.survival.thieves = [];
      if (this.survival.active) {
        this.boss.active = false;
        if (this.onBossUpdate) this.onBossUpdate();
        this.survival.wave = 1;
        this.survival.repelled = 0;
        this.survival.waveTimer = 1.5;
        while (this.bears.length < 6) this.spawnBear((Math.random() - 0.5) * 6, 5, (Math.random() - 0.5) * 4, this.wCam);
        this.spawnSurvivalWave(1);
      }
      if (this.onSurvivalUpdate) this.onSurvivalUpdate();
    }

    spawnSurvivalWave(wave) {
      const count = Math.min(5, 1 + wave);
      for (let i = 0; i < count; i++) {
        const variant = wave >= 3 && i % 2 === 0 ? 'ghost' : (wave >= 2 && i % 2 === 1 ? 'red' : 'green');
        const dir = i % 2 === 0 ? 1 : -1;
        this.survival.thieves.push({
          variant,
          phase: 'approach',
          x: dir > 0 ? -13.5 - i * 2 : 13.5 + i * 2,
          z: (Math.random() - 0.5) * 8,
          w: (Math.random() - 0.5) * 6,
          yaw: dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
          fleeDir: -dir,
          flicker: Math.random() * 10,
          targetBear: null
        });
      }
      audio.playWaveStart();
      if (window.GummyApp.progression) window.GummyApp.progression.recordSurvivalWave(wave);
      if (this.onToast) this.onToast(`👻 4D Wave ${wave}! ${count} phasing thieves incoming!`);
      if (this.onSurvivalUpdate) this.onSurvivalUpdate();
    }

    repelSurvivalThief(th) {
      if (!th || th.phase === 'flee') return false;
      th.phase = 'flee';
      th.fleeDir = th.x >= 0 ? 1 : -1;
      if (th.targetBear) { th.targetBear.isStolen = false; th.targetBear = null; }
      this.survival.repelled += 1;
      this.score += th.variant === 'ghost' ? 12 : 6;
      audio.playRedManRepel();
      this.spawnParticles(th.x, 2.0, th.z, th.w, [0.2, 0.95, 1.0], 18, 1.3);
      if (window.GummyApp.progression) {
        window.GummyApp.progression.advanceDaily('d_thieves', 1);
        window.GummyApp.progression.addCoins(3);
        if (this.onCoinsUpdate) this.onCoinsUpdate();
      }
      if (this.onScore) this.onScore(this.score);
      if (this.onSurvivalUpdate) this.onSurvivalUpdate();
      return true;
    }

    spawnBear(x = 0, y = 7, z = 0, w = null, flavorIdx = -1, scale = 1.0) {
      const flv = flavorIdx >= 0
        ? FLAVORS_4D[flavorIdx % FLAVORS_4D.length]
        : FLAVORS_4D[Math.floor(Math.random() * FLAVORS_4D.length)];
      const bw = w !== null ? w : this.wCam + (Math.random() - 0.5) * 4.5;
      const bear = {
        id: Math.random().toString(36).slice(2),
        flavor: flv,
        scale,
        x, y, z, w: Math.max(-this.bounds.w, Math.min(this.bounds.w, bw)),
        vx: (Math.random() - 0.5) * 4,
        vy: 0,
        vz: (Math.random() - 0.5) * 4,
        vw: (Math.random() - 0.5) * 3.5,
        rx: 0, ry: (Math.random() - 0.5) * 1.2, rz: 0,
        vrx: (Math.random() - 0.5) * 2,
        vry: (Math.random() - 0.5) * 2,
        vrz: (Math.random() - 0.5) * 2,
        frozen: 0,
        yamBoost: 0,
        yamPinned: false,
        jiggle: 0,
        ripple: 0,
        lastHoop: 0
      };
      this.bears.push(bear);
      return bear;
    }

    populate() {
      for (let i = 0; i < 9; i++) {
        this.spawnBear(
          (Math.random() - 0.5) * 9,
          3.5 + i * 0.9,
          (Math.random() - 0.5) * 5,
          (i - 4) * 0.95
        );
      }
    }

    spawnParticles(x, y, z, w, col, count = 12, spd = 1.0) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x, y, z, w,
          vx: (Math.random() - 0.5) * 10 * spd,
          vy: (Math.random() * 8 + 2) * spd,
          vz: (Math.random() - 0.5) * 10 * spd,
          vw: (Math.random() - 0.5) * 6 * spd,
          r: col[0], g: col[1], b: col[2],
          size: 0.11 + Math.random() * 0.08,
          life: 0.8 + Math.random() * 0.5
        });
      }
    }

    getSlingshotVelocity() {
      if (!this.slingshot) return { vx: 0, vy: 0, vz: 0, power: 0 };
      const s = this.slingshot;
      const dx = s.anchorX - s.pullX;
      const dy = s.anchorY - s.pullY;
      const dz = s.anchorZ - s.pullZ;
      const dist = Math.hypot(dx, dy, dz);
      return {
        vx: dx * 5.2,
        vy: dy * 5.2 + Math.min(7.5, dist * 1.4),
        vz: dz * 5.2,
        power: dist
      };
    }

    yamQuake() {
      for (const b of this.bears) {
        if (b.yamPinned) continue;
        b.vy += 9.5 + b.yamBoost * 2.5;
        b.vw += (Math.random() - 0.5) * 7.0;
        b.jiggle = 1.0;
        b.ripple = 1.0;
        if (b.yamBoost >= 1.0) {
          this.shockwaves.push({ x: b.x, y: 0.25, z: b.z, w: b.w, r: 0.5, maxR: 5.5, alpha: 0.9 });
        }
      }
    }

    wPhaseZap() {
      for (const b of this.bears) {
        b.w = this.wCam + (Math.random() - 0.5) * 0.5;
        b.vw = 0;
        b.vy += 6.5;
        b.jiggle = 1.0;
        this.spawnParticles(b.x, b.y, b.z, b.w, [0.22, 0.95, 1.0], 10, 1.0);
      }
      this.shockwaves.push({ x: 0, y: 1.5, z: 0, w: this.wCam, r: 0.8, maxR: 12.0, alpha: 0.95 });
    }

    toggleBoss() {
      this.boss.active = !this.boss.active;
      if (this.boss.active) {
        this.boss.hp = this.boss.maxHp;
        this.boss.x = 0;
        this.boss.z = -2.5;
        this.boss.w = this.wCam;
        this.boss.phaseTimer = 4.5;
        this.shockwaves.push({ x: 0, y: 0.3, z: -2.5, w: this.wCam, r: 0.7, maxR: 9.0, alpha: 1.0 });
      }
      if (this.onBossUpdate) this.onBossUpdate();
    }

    step(rawDt) {
      const dt = Math.min(Math.max(rawDt, 0.001), 1 / 30);
      if (this.paused) return;
      if (this.autoRotate4D) {
        this.xwAngle += dt * 0.28;
        this.zwAngle += dt * 0.19;
      }

      for (const h of this.hoops) {
        h.phase += dt * 1.8;
        h.y = h.baseY + Math.sin(h.phase) * 0.85;
        h.w = Math.sin(h.phase * 0.6) * 3.2;
        h.pulse = Math.max(0, h.pulse - dt * 2.5);
      }
      this.trampoline.pulse = Math.max(0, this.trampoline.pulse - dt * 3.0);

      // Active field tools
      if (this.activeField) {
        const fld = this.activeField;
        if (fld.type === 'yams') {
          for (const b of this.bears) {
            const p = project4Dto3D(b.x, b.y, b.z, b.w, this.wCam, this.xwAngle, this.zwAngle);
            const d = Math.hypot(p[0] - fld.x, p[1] - (fld.y + 1.0), p[2] - fld.z);
            if (d < 3.8 + b.scale) {
              b.yamPinned = true;
              b.vx = 0; b.vy = 0; b.vz = 0; b.vw = 0;
              b.yamBoost = Math.max(0, Math.min(3.2, b.yamBoost + (fld.shrink ? -1.8 : 1.8) * dt));
              if (Math.random() < 0.35) this.spawnParticles(b.x, b.y, b.z, b.w, [0.98, 0.54, 0.14], 1, 0.6);
            }
          }
        } else if (fld.type === 'puff') {
          const toSplit = [];
          for (const b of this.bears) {
            const p = project4Dto3D(b.x, b.y, b.z, b.w, this.wCam, this.xwAngle, this.zwAngle);
            const d = Math.hypot(p[0] - fld.x, p[1] - (fld.y + 1.0), p[2] - fld.z);
            if (d < 3.8 + b.scale) {
              b.scale += (fld.shrink ? -1.1 : 1.1) * dt;
              b.scale = Math.max(0.45, b.scale);
              b.jiggle = 1.0;
              if (b.scale > 2.25 && this.bears.length < 32) toSplit.push(b);
            }
          }
          for (const big of toSplit) {
            const idx = this.bears.indexOf(big);
            if (idx !== -1) this.bears.splice(idx, 1);
            this.spawnParticles(big.x, big.y, big.z, big.w, big.flavor.rgb, 24, 1.4);
            for (let k = 0; k < 3; k++) {
              const baby = this.spawnBear(big.x, big.y + 0.4, big.z, big.w + (k - 1) * 0.5, -1, 0.65);
              baby.vy = 10;
            }
            audio.playPopSplit();
          }
        } else if (fld.type === 'cryo') {
          for (const b of this.bears) {
            const p = project4Dto3D(b.x, b.y, b.z, b.w, this.wCam, this.xwAngle, this.zwAngle);
            const d = Math.hypot(p[0] - fld.x, p[1] - (fld.y + 1.0), p[2] - fld.z);
            if (d < 3.8 + b.scale) b.frozen = Math.min(1, b.frozen + dt * 2.5);
          }
        } else if (fld.type === 'vortex') {
          for (const b of this.bears) {
            if (b.yamPinned) continue;
            const dx = fld.x - b.x;
            const dz = fld.z - b.z;
            const dw = this.wCam - b.w;
            const d = Math.hypot(dx, dz, dw);
            if (d < 9.5) {
              b.vx += (dx * 5 - dz * 12) * dt;
              b.vz += (dz * 5 + dx * 12) * dt;
              b.vw += dw * 6 * dt;
              b.vy += 26.0 * dt;
            }
          }
        }
      }

      for (const b of this.bears) {
        if (!this.activeField || this.activeField.type !== 'yams') b.yamPinned = false;
      }

      // 4D Black Holes
      for (let i = this.blackHoles.length - 1; i >= 0; i--) {
        const bh = this.blackHoles[i];
        bh.life -= dt;
        for (const b of this.bears) {
          if (b.yamPinned) continue;
          const dx = bh.x - b.x, dy = bh.y - b.y, dz = bh.z - b.z, dw = bh.w - b.w;
          const d = Math.hypot(dx, dy, dz, dw) || 0.2;
          if (d < 12) {
            const p = 32 * dt / Math.max(1.2, d);
            b.vx += dx * p; b.vy += dy * p; b.vz += dz * p; b.vw += dw * p;
          }
        }
        if (bh.life <= 0) {
          this.shockwaves.push({ x: bh.x, y: bh.y, z: bh.z, w: bh.w, r: 0.5, maxR: 11, alpha: 1 });
          for (const b of this.bears) {
            const dx = b.x - bh.x, dy = b.y - bh.y, dz = b.z - bh.z, dw = b.w - bh.w;
            const d = Math.hypot(dx, dy, dz, dw) || 0.2;
            if (d < 9) {
              b.vx += (dx / d) * 16; b.vy += 12; b.vz += (dz / d) * 16; b.vw += (dw / d) * 12;
            }
          }
          this.blackHoles.splice(i, 1);
        }
      }

      // 4D Obtuse Titan Boss
      if (this.boss.active) {
        const bs = this.boss;
        bs.animTime += dt;
        bs.hitFlash = Math.max(0, bs.hitFlash - dt * 4);
        const phase2 = bs.hp <= bs.maxHp * 0.5;
        bs.phaseTimer -= dt;
        if (bs.phaseTimer <= 0) {
          bs.phaseTimer = phase2 ? 2.6 : 4.2;
          bs.w = (Math.random() - 0.5) * 7.0;
          this.shockwaves.push({ x: bs.x, y: 0.3, z: bs.z, w: bs.w, r: 0.6, maxR: phase2 ? 10.5 : 7.5, alpha: 0.95 });
          if (phase2) {
            for (const b of this.bears) {
              const d = Math.hypot(b.x - bs.x, b.z - bs.z, b.w - bs.w);
              if (d < 6.5) {
                b.vy += 8.0; b.vw += (Math.random() - 0.5) * 5.0;
              }
            }
          }
          if (this.onToast) this.onToast(phase2 ? `🔥 Boss Phase 2! Hyper-Shockwave at W=${bs.w.toFixed(1)}!` : `👹 4D Boss phase-shifted to W = ${bs.w.toFixed(1)}!`);
        }
        const dtx = bs.targetX - bs.x, dtz = bs.targetZ - bs.z;
        const td = Math.hypot(dtx, dtz);
        const moveSpd = phase2 ? 5.0 : 3.4;
        if (td < 1.2) {
          bs.targetX = (Math.random() - 0.5) * 12;
          bs.targetZ = (Math.random() - 0.5) * 9;
        } else {
          bs.x += (dtx / td) * moveSpd * dt;
          bs.z += (dtz / td) * moveSpd * dt;
          bs.yaw = Math.atan2(dtx, dtz);
        }
        for (const b of this.bears) {
          const d4 = Math.hypot(b.x - bs.x, (b.y - 2.4) * 0.7, b.z - bs.z, b.w - bs.w);
          const spd = Math.hypot(b.vx, b.vy, b.vz, b.vw);
          if (d4 < 2.6 + b.scale && spd > 6.0) {
            const dmg = Math.round(Math.min(35, spd * (b.yamBoost >= 1.5 ? 2.0 : 1.0)));
            bs.hp = Math.max(0, bs.hp - dmg);
            bs.hitFlash = 1.0;
            b.vx = -b.vx * 0.9; b.vy = 9; b.vz = -b.vz * 0.9;
            audio.playBossHit();
            this.spawnParticles(bs.x, 2.5, bs.z, bs.w, [1.0, 0.85, 0.15], 20, 1.4);
            if (bs.hp <= 0) {
              bs.active = false;
              this.score += 75;
              audio.playBossDefeat();
              for (let k = 0; k < 3; k++) {
                this.lootGummies.push({
                  x: bs.x + (k - 1) * 1.8,
                  y: 2.2 + k * 0.4,
                  z: bs.z + (Math.random() - 0.5) * 1.6,
                  w: bs.w,
                  life: 14.0
                });
              }
              if (window.GummyApp.progression) {
                window.GummyApp.progression.addCoins(25);
                if (this.onCoinsUpdate) this.onCoinsUpdate();
              }
              if (this.onScore) this.onScore(this.score);
              if (this.onToast) this.onToast('👑 4D TITAN DEFEATED! +75 pts & +25 🪙 + Golden Loot!');
            }
            if (this.onBossUpdate) this.onBossUpdate();
            break;
          }
        }
      }

      // 4D Wave Survival Thieves
      this.beatPulse = Math.max(0, this.beatPulse - dt * 3.5);
      if (this.portals.a) this.portals.a.pulse = Math.max(0, this.portals.a.pulse - dt * 2.5);
      if (this.portals.b) this.portals.b.pulse = Math.max(0, this.portals.b.pulse - dt * 2.5);

      if (this.survival.active) {
        const sv = this.survival;
        for (let i = sv.thieves.length - 1; i >= 0; i--) {
          const th = sv.thieves[i];
          th.flicker += dt * 9;
          const spd = th.phase === 'flee' ? 14 : th.variant === 'ghost' ? 5.2 : th.variant === 'red' ? 6.4 : 4.2;
          if (th.phase === 'approach') {
            if (!th.targetBear || !this.bears.includes(th.targetBear)) {
              th.targetBear = this.bears.find((b) => !b.isStolen) || null;
            }
            if (!th.targetBear) {
              th.phase = 'flee';
            } else {
              const dx = th.targetBear.x - th.x;
              const dz = th.targetBear.z - th.z;
              const dw = th.targetBear.w - th.w;
              const d = Math.hypot(dx, dz, dw) || 0.1;
              if (d < 1.6) {
                th.targetBear.isStolen = true;
                th.phase = 'escape';
                th.fleeDir = th.x >= 0 ? 1 : -1;
              } else {
                th.x += (dx / d) * spd * dt;
                th.z += (dz / d) * spd * dt;
                th.w += (dw / d) * spd * 0.7 * dt;
                th.yaw = Math.atan2(dx, dz);
              }
            }
            // Fast bears knock out 4D thieves!
            for (const b of this.bears) {
              const spdB = Math.hypot(b.vx, b.vy, b.vz, b.vw);
              if (spdB > 7.5 && Math.hypot(b.x - th.x, b.z - th.z, b.w - th.w) < 2.2 + b.scale && b.y < 4.5) {
                this.repelSurvivalThief(th);
                break;
              }
            }
          } else if (th.phase === 'escape') {
            th.x += th.fleeDir * (spd * 1.1) * dt;
            th.yaw = th.fleeDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
            if (th.targetBear) {
              th.targetBear.x = th.x; th.targetBear.y = 2.0; th.targetBear.z = th.z; th.targetBear.w = th.w;
            }
            if (Math.abs(th.x) > 15.5) {
              if (th.targetBear) {
                const idx = this.bears.indexOf(th.targetBear);
                if (idx !== -1) this.bears.splice(idx, 1);
              }
              sv.thieves.splice(i, 1);
            }
          } else {
            th.x += th.fleeDir * spd * dt;
            if (Math.abs(th.x) > 16.5) sv.thieves.splice(i, 1);
          }
        }
        if (this.bears.length === 0) {
          const wv = sv.wave;
          sv.active = false;
          if (this.onToast) this.onToast(`💀 4D Survival Over! Reached Wave ${wv}!`);
          if (this.onSurvivalUpdate) this.onSurvivalUpdate();
        } else if (sv.thieves.length === 0) {
          sv.waveTimer -= dt;
          if (sv.waveTimer <= 0) {
            sv.wave += 1;
            sv.waveTimer = 2.0;
            this.spawnSurvivalWave(sv.wave);
          }
        }
      }

      // 4D Wormhole Portals (warps bears across X, Y, Z AND W-slices!)
      if (this.portals.a && this.portals.b) {
        const pa = this.portals.a, pb = this.portals.b;
        for (const b of this.bears) {
          if (b.portalCd > 0) { b.portalCd = Math.max(0, b.portalCd - dt); continue; }
          const da = Math.hypot(b.x - pa.x, b.y - pa.y, b.z - pa.z, (b.w - pa.w) * 0.8);
          const db = Math.hypot(b.x - pb.x, b.y - pb.y, b.z - pb.z, (b.w - pb.w) * 0.8);
          let src = null, dst = null;
          if (da < pa.radius + b.scale * 0.6) { src = pa; dst = pb; }
          else if (db < pb.radius + b.scale * 0.6) { src = pb; dst = pa; }
          if (src && dst) {
            b.portalCd = 0.8;
            b.x = dst.x; b.y = dst.y; b.z = dst.z; b.w = dst.w;
            b.vy = Math.max(6.5, b.vy * 1.15);
            src.pulse = 1.0; dst.pulse = 1.0;
            audio.playPortalWhoosh();
            if (window.GummyApp.progression) {
              window.GummyApp.progression.recordPortalJump();
              window.GummyApp.progression.advanceDaily('d_portals', 1);
              window.GummyApp.progression.addCoins(2);
              if (this.onCoinsUpdate) this.onCoinsUpdate();
            }
            this.spawnParticles(dst.x, dst.y, dst.z, dst.w, [0.15, 0.95, 1.0], 18, 1.3);
          }
        }
      }

      // 4D Pinball Bumpers
      for (const bm of this.bumpers) {
        bm.pulse = Math.max(0, bm.pulse - dt * 3.0);
        for (const b of this.bears) {
          if (b.bumperCd > 0) { b.bumperCd = Math.max(0, b.bumperCd - dt); continue; }
          const d4 = Math.hypot(b.x - bm.x, b.y - bm.y, b.z - bm.z, (b.w - bm.w) * 0.75);
          if (d4 < bm.radius + b.scale * 0.65) {
            b.bumperCd = 0.25;
            bm.pulse = 1.0;
            const dx = b.x - bm.x || (Math.random() - 0.5);
            const dz = b.z - bm.z || (Math.random() - 0.5);
            const hd = Math.hypot(dx, dz) || 1;
            b.vx = (dx / hd) * 16.5;
            b.vz = (dz / hd) * 16.5;
            b.vy = Math.max(8.5, b.vy + 7.0);
            b.vw += (Math.random() - 0.5) * 4.0;
            b.jiggle = 1.0;
            b.ripple = 1.0;
            this.score += 5;
            audio.playTrampoline();
            this.spawnParticles(bm.x, bm.y, bm.z, bm.w, [1.0, 0.35, 0.9], 16, 1.2);
            if (window.GummyApp.progression) {
              window.GummyApp.progression.recordBumperHit();
              window.GummyApp.progression.unlock('bumper_4d');
              window.GummyApp.progression.advanceDaily('d_bumpers', 1);
              window.GummyApp.progression.addCoins(2);
              if (this.onCoinsUpdate) this.onCoinsUpdate();
            }
            if (this.onScore) this.onScore(this.score);
          }
        }
      }

      // Golden Hyper-Gummy Loot Drops
      for (let i = this.lootGummies.length - 1; i >= 0; i--) {
        const lg = this.lootGummies[i];
        lg.life -= dt;
        let collected = false;
        for (const b of this.bears) {
          if (Math.hypot(b.x - lg.x, b.y - lg.y, b.z - lg.z, (b.w - lg.w) * 0.7) < 2.2) {
            collected = true;
            break;
          }
        }
        if (collected) {
          this.score += 30;
          audio.playScore(3);
          this.spawnParticles(lg.x, lg.y, lg.z, lg.w, [1.0, 0.88, 0.2], 22, 1.4);
          if (window.GummyApp.progression) {
            window.GummyApp.progression.addCoins(10);
            if (this.onCoinsUpdate) this.onCoinsUpdate();
          }
          if (this.onScore) this.onScore(this.score);
          if (this.onToast) this.onToast('✨ Golden Hyper-Gummy! +30 pts & +10 🪙!');
          this.lootGummies.splice(i, 1);
        } else if (lg.life <= 0) {
          this.lootGummies.splice(i, 1);
        }
      }

      // 2P Local 4D Versus Mode (P1: WASD+Space, P2: Arrows+Enter)
      if (this.pvp.active) {
        const p1 = this.pvp.p1, p2 = this.pvp.p2, k = this.keys;
        const pSpd = 12.0;
        if (k.KeyW) p1.z -= pSpd * dt;
        if (k.KeyS) p1.z += pSpd * dt;
        if (k.KeyA) p1.x -= pSpd * dt;
        if (k.KeyD) p1.x += pSpd * dt;
        if (k.ArrowUp) p2.z -= pSpd * dt;
        if (k.ArrowDown) p2.z += pSpd * dt;
        if (k.ArrowLeft) p2.x -= pSpd * dt;
        if (k.ArrowRight) p2.x += pSpd * dt;
        p1.x = Math.max(-9.5, Math.min(9.5, p1.x)); p1.z = Math.max(-7.0, Math.min(7.0, p1.z));
        p2.x = Math.max(-9.5, Math.min(9.5, p2.x)); p2.z = Math.max(-7.0, Math.min(7.0, p2.z));
        p1.w = this.wCam; p2.w = this.wCam;

        for (const [striker, boost] of [[p1, k.Space ? 1.65 : 1.0], [p2, k.Enter ? 1.65 : 1.0]]) {
          for (const b of this.bears) {
            const dx = b.x - striker.x, dz = b.z - striker.z;
            const d = Math.hypot(dx, dz);
            if (d < 1.8 + b.scale * 0.6 && b.y < 4.5) {
              const nd = d || 0.1;
              b.vx = (dx / nd) * 16.5 * boost;
              b.vz = (dz / nd) * 16.5 * boost;
              b.vy = Math.max(b.vy, 6.0);
              b.w = this.wCam;
              b.jiggle = 1.0;
              audio.playBoop(1.1);
            }
          }
        }

        for (const b of this.bears) {
          if (b.pvpCd > 0) { b.pvpCd = Math.max(0, b.pvpCd - dt); continue; }
          if (Math.abs(b.z) < 3.5 && b.x > 9.1) {
            this.pvp.p1Score += 1;
            b.pvpCd = 1.0; b.x = 0; b.z = 0; b.vy = 8; b.vx = 0; b.vz = 0;
            audio.playScore(2);
            this.spawnParticles(9.5, 2.0, 0, this.wCam, [0.15, 0.92, 1.0], 22, 1.4);
            if (window.GummyApp.progression) {
              window.GummyApp.progression.unlock('pvp_4d');
              window.GummyApp.progression.addCoins(5);
              if (this.onCoinsUpdate) this.onCoinsUpdate();
            }
            if (this.onPvpUpdate) this.onPvpUpdate();
            if (this.onToast) this.onToast('⚔️ P1 (Cyan) SCORED A 4D GOAL! +5 🪙');
          } else if (Math.abs(b.z) < 3.5 && b.x < -9.1) {
            this.pvp.p2Score += 1;
            b.pvpCd = 1.0; b.x = 0; b.z = 0; b.vy = 8; b.vx = 0; b.vz = 0;
            audio.playScore(2);
            this.spawnParticles(-9.5, 2.0, 0, this.wCam, [1.0, 0.52, 0.12], 22, 1.4);
            if (window.GummyApp.progression) {
              window.GummyApp.progression.unlock('pvp_4d');
              window.GummyApp.progression.addCoins(5);
              if (this.onCoinsUpdate) this.onCoinsUpdate();
            }
            if (this.onPvpUpdate) this.onPvpUpdate();
            if (this.onToast) this.onToast('⚔️ P2 (Orange) SCORED A 4D GOAL! +5 🪙');
          }
        }
      }

      // Step 4D Bears
      const nowSec = performance.now() * 0.001;
      for (const b of this.bears) {
        b.jiggle = Math.max(0, b.jiggle - dt * 2.4);
        b.ripple = Math.max(0, b.ripple - dt * 2.2);

        if (this.slingshot && this.slingshot.bear === b) {
          b.x = this.slingshot.pullX;
          b.y = this.slingshot.pullY;
          b.z = this.slingshot.pullZ;
          b.w += (this.wCam - b.w) * Math.min(1, dt * 12);
          b.vx = 0; b.vy = 0; b.vz = 0;
          continue;
        }

        if (b.yamPinned || (this.grab && this.grab.bear === b)) {
          if (this.grab && this.grab.bear === b) {
            b.x += (this.grab.x - b.x) * Math.min(1, dt * 22);
            b.y += (this.grab.y - b.y) * Math.min(1, dt * 22);
            b.z += (this.grab.z - b.z) * Math.min(1, dt * 22);
            b.w += (this.wCam - b.w) * Math.min(1, dt * 10);
          }
          continue;
        }

        const prevZ = b.z;
        b.vy += this.gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.w += b.vw * dt;

        b.rx += b.vrx * dt;
        b.ry += b.vry * dt;
        b.rz += b.vrz * dt;
        b.vrx *= 0.98; b.vry *= 0.98; b.vrz *= 0.98;

        const pad = 0.9 * b.scale;
        if (b.y < pad) {
          b.y = pad;
          const imp = -b.vy;
          if (imp > 2.0) {
            const onTramp = Math.hypot(b.x - this.trampoline.x, b.z - this.trampoline.z, b.w - this.trampoline.w) < this.trampoline.radius + 0.6;
            const yamBounce = b.yamBoost >= 1.2 ? 1.32 : 1.0;
            if (onTramp) {
              b.vy = Math.max(16.0, imp * 1.38);
              this.trampoline.pulse = 1.0;
              audio.playTrampoline();
            } else {
              b.vy = imp * this.bounciness * yamBounce;
              if (imp > 5.0) audio.playSquish(Math.min(1, imp / 18));
            }
            if (imp > 6.5) { b.jiggle = 1.0; b.ripple = 1.0; }
            b.vx *= 0.92; b.vz *= 0.92; b.vw *= 0.92;
          } else {
            b.vy = 0;
          }
        } else if (b.y > this.bounds.y - pad) {
          b.y = this.bounds.y - pad;
          if (b.vy > 0) b.vy = -b.vy * this.bounciness;
        }

        if (b.x < -this.bounds.x + pad) { b.x = -this.bounds.x + pad; b.vx = Math.abs(b.vx) * this.bounciness; }
        if (b.x > this.bounds.x - pad) { b.x = this.bounds.x - pad; b.vx = -Math.abs(b.vx) * this.bounciness; }
        if (b.z < -this.bounds.z + pad) { b.z = -this.bounds.z + pad; b.vz = Math.abs(b.vz) * this.bounciness; }
        if (b.z > this.bounds.z - pad) { b.z = this.bounds.z - pad; b.vz = -Math.abs(b.vz) * this.bounciness; }
        if (b.w < -this.bounds.w) { b.w = -this.bounds.w; b.vw = Math.abs(b.vw) * 0.92; }
        if (b.w > this.bounds.w) { b.w = this.bounds.w; b.vw = -Math.abs(b.vw) * 0.92; }

        if (nowSec - b.lastHoop > 0.75) {
          for (const h of this.hoops) {
            const crossedZ = (prevZ - h.z) * (b.z - h.z) <= 0;
            const rDist = Math.hypot(b.x - h.x, b.y - h.y);
            const wDist = Math.abs(b.w - h.w);
            if (crossedZ && rDist < h.radius * 0.95 && wDist < 2.2) {
              b.lastHoop = nowSec;
              h.pulse = 1.0;
              this.score += b.flavor.pts * 2;
              audio.playScore(2);
              this.spawnParticles(h.x, h.y, h.z, h.w, [1.0, 0.85, 0.14], 24, 1.4);
              if (this.onScore) this.onScore(this.score);
              break;
            }
          }
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.vy += -14 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.w += p.vw * dt;
        if (p.y < p.size) { p.y = p.size; p.vy = Math.abs(p.vy) * 0.5; }
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 7);
        sw.alpha -= dt * 1.8;
        if (sw.alpha <= 0) this.shockwaves.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // 4D WEBGL2 RENDERER WITH FULL RAYCASTING
  // =========================================================================
  const VS_4D = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in float aPart;

  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform float uYamBoost;
  uniform float uRipple;
  uniform float uTime;

  out vec3 vNormal;
  out vec3 vLocalPos;
  out float vPart;
  out vec3 vWorldPos;

  void main() {
    vec3 pos = aPos;
    vec3 norm = aNormal;
    if (uYamBoost > 0.001 && aPart < 0.5) {
      float side = pos.x >= 0.0 ? 1.0 : -1.0;
      vec3 c = vec3(side * 0.23, -0.42, -0.37);
      vec3 d = (pos - c) / vec3(0.36, 0.34, 0.36);
      float wY = exp(-dot(d, d) * 1.35) * smoothstep(-0.04, -0.24, pos.z);
      vec3 dir = normalize(vec3(side * 0.42 + (pos.x - c.x) * 0.85, (pos.y - c.y) * 0.65 - 0.06, -1.0));
      pos += dir * (uYamBoost * 0.34 * wY);
      norm = normalize(norm + dir * (uYamBoost * 0.35 * wY));
    }
    if (uRipple > 0.01 && aPart < 0.5) {
      float w = sin(pos.y * 8.5 - uTime * 22.0) * uRipple;
      pos.x *= 1.0 + w * 0.14;
      pos.z *= 1.0 + w * 0.14;
      pos.y *= 1.0 - w * 0.12;
    }
    vec4 wp = uModel * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vNormal = mat3(uModel) * norm;
    vLocalPos = pos;
    vPart = aPart;
    gl_Position = uViewProj * wp;
  }`;

  const FS_4D = `#version 300 es
  precision highp float;
  in vec3 vNormal;
  in vec3 vLocalPos;
  in float vPart;
  in vec3 vWorldPos;

  uniform vec3 uCamPos;
  uniform vec3 uColor;
  uniform vec3 uCore;
  uniform float uAlpha;
  uniform float uFrozen;
  uniform float uWDelta;
  uniform float uTime;

  out vec4 fragColor;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(vec3(0.45, 0.85, 0.42));

    if (vPart > 0.5) {
      float spec = pow(max(dot(N, normalize(L + V)), 0.0), 80.0);
      fragColor = vec4(vec3(0.08, 0.03, 0.10) + vec3(spec), uAlpha);
      return;
    }

    vec3 base = uColor;
    vec3 core = uCore;
    if (uFrozen > 0.01) {
      base = mix(base, vec3(0.45, 0.88, 1.0), uFrozen * 0.7);
      core = mix(core, vec3(0.9, 0.98, 1.0), uFrozen * 0.8);
    }

    float wMag = clamp(abs(uWDelta) / 4.0, 0.0, 1.0);
    vec3 wTint = uWDelta < 0.0 ? vec3(0.10, 0.88, 1.0) : vec3(1.0, 0.25, 0.82);

    float diff = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
    float caustic = 0.5 + 0.5 * sin(vLocalPos.x * 11.0 + uTime * 2.5) * cos(vLocalPos.y * 10.0 - uTime * 2.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), 95.0);

    vec3 col = mix(base * 0.55, base, diff);
    col = mix(col, core, 0.35 + caustic * 0.16);
    col = mix(col, wTint, wMag * 0.38);
    col += mix(core, wTint, 0.5) * fresnel * 0.65 + vec3(1.0) * spec * 0.85;
    fragColor = vec4(col, uAlpha);
  }`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy / 2);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
  }

  function mat4LookAt(out, eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
  }

  function mat4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
  }

  function mat4Invert(out, m) {
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return out;
    det = 1.0 / det;
    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }

  function mat4TRS(out, tx, ty, tz, rx, ry, rz, sx, sy, sz) {
    const cx = Math.cos(rx), sxr = Math.sin(rx);
    const cy = Math.cos(ry), syr = Math.sin(ry);
    const cz = Math.cos(rz), szr = Math.sin(rz);
    out[0] = (cy * cz) * sx;
    out[1] = (cy * szr) * sx;
    out[2] = (-syr) * sx;
    out[3] = 0;
    out[4] = (sxr * syr * cz - cx * szr) * sy;
    out[5] = (sxr * syr * szr + cx * cz) * sy;
    out[6] = (sxr * cy) * sy;
    out[7] = 0;
    out[8] = (cx * syr * cz + sxr * szr) * sz;
    out[9] = (cx * syr * szr - sxr * cz) * sz;
    out[10] = (cx * cy) * sz;
    out[11] = 0;
    out[12] = tx; out[13] = ty; out[14] = tz; out[15] = 1;
  }

  function mat4Align(out, ax, ay, az, bx, by, bz, r) {
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    dx /= len; dy /= len; dz /= len;
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(dy) > 0.95) { ux = 1; uy = 0; }
    let rx = uy * dz - uz * dy, ry = uz * dx - ux * dz, rz = ux * dy - uy * dx;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const fx = dy * rz - dz * ry, fy = dz * rx - dx * rz, fz = dx * ry - dy * rx;
    out[0] = rx * r; out[1] = ry * r; out[2] = rz * r; out[3] = 0;
    out[4] = dx * len; out[5] = dy * len; out[6] = dz * len; out[7] = 0;
    out[8] = fx * r; out[9] = fy * r; out[10] = fz * r; out[11] = 0;
    out[12] = mx; out[13] = my; out[14] = mz; out[15] = 1;
  }

  class Renderer4D {
    constructor(canvas, world) {
      this.canvas = canvas;
      this.world = world;
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
      if (!gl) throw new Error('WebGL2 required for 4D Arena');
      this.gl = gl;
      this.cam = { yaw: 0.0, pitch: 0.34, distance: 20.5, target: [0, 2.5, 0], eye: [0, 8, 20] };
      this.proj = new Float32Array(16);
      this.view = new Float32Array(16);
      this.vp = new Float32Array(16);
      this.invVp = new Float32Array(16);
      this.model = new Float32Array(16);

      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS_4D));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS_4D));
      gl.linkProgram(prog);
      this.prog = prog;
      this.locs = {
        uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
        uModel: gl.getUniformLocation(prog, 'uModel'),
        uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
        uColor: gl.getUniformLocation(prog, 'uColor'),
        uCore: gl.getUniformLocation(prog, 'uCore'),
        uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
        uFrozen: gl.getUniformLocation(prog, 'uFrozen'),
        uWDelta: gl.getUniformLocation(prog, 'uWDelta'),
        uYamBoost: gl.getUniformLocation(prog, 'uYamBoost'),
        uRipple: gl.getUniformLocation(prog, 'uRipple'),
        uTime: gl.getUniformLocation(prog, 'uTime')
      };

      const makeVAO = (m, isInt = false) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const up = (loc, data, size) => {
          const b = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, b);
          gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        };
        up(0, m.positions, 3);
        up(1, m.normals, 3);
        if (m.parts) up(2, m.parts, 1);
        else gl.vertexAttrib1f(2, 0.0);
        const ebo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return { vao, count: m.indexCount || m.indices.length, type: isInt ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
      };

      this.bearVAO = makeVAO(buildGummyBearMesh(), true);
      this.bossVAO = makeVAO(buildThiefManMesh(), true);
      this.hoopVAO = makeVAO(buildTorusMesh(1.0, 0.11, 32, 12));
      this.ringVAO = makeVAO(buildTorusMesh(1.0, 0.04, 32, 10));
      this.cylVAO = makeVAO(buildCylinderMesh(1, 1, 1, 20));
      this.sphereVAO = makeVAO(buildSphereMesh(1, 12, 16));
    }

    syncSize() {
      const r = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(r.width * dpr));
      const h = Math.max(1, Math.round(r.height * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.aspect = w / h;
      this.updateMatrices();
    }

    updateMatrices() {
      const cp = Math.cos(this.cam.pitch);
      this.cam.eye[0] = this.cam.target[0] + Math.sin(this.cam.yaw) * cp * this.cam.distance;
      this.cam.eye[1] = this.cam.target[1] + Math.sin(this.cam.pitch) * this.cam.distance;
      this.cam.eye[2] = this.cam.target[2] + Math.cos(this.cam.yaw) * cp * this.cam.distance;
      mat4Perspective(this.proj, (46 * Math.PI) / 180, this.aspect || 1.5, 0.25, 110);
      mat4LookAt(this.view, this.cam.eye, this.cam.target, [0, 1, 0]);
      mat4Mul(this.vp, this.proj, this.view);
      mat4Invert(this.invVp, this.vp);
    }

    screenToRay(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
      const inv = this.invVp;
      const unproj = (z) => {
        const x = inv[0] * ndcX + inv[4] * ndcY + inv[8] * z + inv[12];
        const y = inv[1] * ndcX + inv[5] * ndcY + inv[9] * z + inv[13];
        const pz = inv[2] * ndcX + inv[6] * ndcY + inv[10] * z + inv[14];
        const w = inv[3] * ndcX + inv[7] * ndcY + inv[11] * z + inv[15] || 1;
        return [x / w, y / w, pz / w];
      };
      const nearPt = unproj(-1);
      const farPt = unproj(1);
      const dx = farPt[0] - nearPt[0], dy = farPt[1] - nearPt[1], dz = farPt[2] - nearPt[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      return { orig: nearPt, dir: [dx / len, dy / len, dz / len] };
    }

    raycastArena(orig, dir) {
      if (Math.abs(dir[1]) > 1e-4) {
        const t = (0.3 - orig[1]) / dir[1];
        if (t > 0 && t < 60) {
          return [
            Math.max(-9.8, Math.min(9.8, orig[0] + dir[0] * t)),
            0.3,
            Math.max(-7.5, Math.min(7.5, orig[2] + dir[2] * t))
          ];
        }
      }
      return [0, 0.5, 0];
    }

    raycast4DBears(orig, dir) {
      const w = this.world;
      let best = null;
      let bestDist = Infinity;
      for (const b of w.bears) {
        const p = project4Dto3D(b.x, b.y, b.z, b.w, w.wCam, w.xwAngle, w.zwAngle);
        const ocx = p[0] - orig[0], ocy = p[1] - orig[1], ocz = p[2] - orig[2];
        const t = ocx * dir[0] + ocy * dir[1] + ocz * dir[2];
        if (t < 0) continue;
        const px = orig[0] + dir[0] * t, py = orig[1] + dir[1] * t, pz = orig[2] + dir[2] * t;
        const dist = Math.hypot(px - p[0], py - p[1], pz - p[2]);
        const rad = 1.45 * b.scale * p[4];
        if (dist < rad && t < bestDist) {
          bestDist = t;
          best = { bear: b, point: [p[0], p[1], p[2]] };
        }
      }
      return best;
    }

    projectOntoCameraPlane(clientX, clientY, refPoint) {
      const { orig, dir } = this.screenToRay(clientX, clientY);
      const fwdX = this.cam.target[0] - this.cam.eye[0];
      const fwdY = this.cam.target[1] - this.cam.eye[1];
      const fwdZ = this.cam.target[2] - this.cam.eye[2];
      const denom = dir[0] * fwdX + dir[1] * fwdY + dir[2] * fwdZ;
      if (Math.abs(denom) < 1e-5) return [...refPoint];
      const t = ((refPoint[0] - orig[0]) * fwdX + (refPoint[1] - orig[1]) * fwdY + (refPoint[2] - orig[2]) * fwdZ) / denom;
      return [
        Math.max(-10, Math.min(10, orig[0] + dir[0] * t)),
        Math.max(0.5, Math.min(14, orig[1] + dir[1] * t)),
        Math.max(-7.5, Math.min(7.5, orig[2] + dir[2] * t))
      ];
    }

    drawObj(v, col, core, alpha = 1.0, frozen = 0, wDelta = 0, yam = 0, ripple = 0) {
      const gl = this.gl;
      gl.uniformMatrix4fv(this.locs.uModel, false, this.model);
      gl.uniform3fv(this.locs.uColor, col);
      gl.uniform3fv(this.locs.uCore, core);
      gl.uniform1f(this.locs.uAlpha, alpha);
      gl.uniform1f(this.locs.uFrozen, frozen);
      gl.uniform1f(this.locs.uWDelta, wDelta);
      gl.uniform1f(this.locs.uYamBoost, yam);
      gl.uniform1f(this.locs.uRipple, ripple);
      gl.bindVertexArray(v.vao);
      gl.drawElements(gl.TRIANGLES, v.count, v.type, 0);
    }

    render(timeSec) {
      const gl = this.gl;
      const w = this.world;
      this.updateMatrices();

      const theme = w.arenaTheme || 'quantum';
      const themeCols = {
        quantum: { bg: [0.025, 0.012, 0.075], pad: [0.06, 0.03, 0.16], gx: [0.12, 0.72, 0.96], gz: [0.68, 0.28, 0.98] },
        candy: { bg: [0.11, 0.02, 0.09], pad: [0.22, 0.06, 0.18], gx: [1.0, 0.45, 0.82], gz: [0.35, 0.95, 0.88] },
        cyber: { bg: [0.04, 0.01, 0.12], pad: [0.09, 0.02, 0.24], gx: [0.95, 0.22, 0.88], gz: [0.15, 0.92, 1.0] },
        void: { bg: [0.008, 0.008, 0.02], pad: [0.02, 0.02, 0.05], gx: [0.38, 0.42, 0.58], gz: [0.22, 0.26, 0.42] }
      }[theme] || { bg: [0.025, 0.012, 0.075], pad: [0.06, 0.03, 0.16], gx: [0.12, 0.72, 0.96], gz: [0.68, 0.28, 0.98] };

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(themeCols.bg[0], themeCols.bg[1], themeCols.bg[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.locs.uViewProj, false, this.vp);
      gl.uniform3fv(this.locs.uCamPos, this.cam.eye);
      gl.uniform1f(this.locs.uTime, timeSec);

      // 1. Quantum Floor Pad + Glowing Grid Lines
      mat4TRS(this.model, 0, -0.05, 0, 0, 0, 0, 22, 0.1, 17);
      this.drawObj(this.cylVAO, themeCols.pad, [0.16, 0.08, 0.34], 0.94);

      for (let gx = -10; gx <= 10; gx += 5) {
        mat4Align(this.model, gx, 0.02, -8, gx, 0.02, 8, 0.028);
        this.drawObj(this.cylVAO, themeCols.gx, [0.5, 0.9, 1.0], 0.30);
      }
      for (let gz = -8; gz <= 8; gz += 4) {
        mat4Align(this.model, -10.5, 0.02, gz, 10.5, 0.02, gz, 0.028);
        this.drawObj(this.cylVAO, themeCols.gz, [0.9, 0.6, 1.0], 0.30);
      }

      // 1b. 4D Starfield Background
      for (const st of STARFIELD_4D) {
        const sp = project4Dto3D(st.x, st.y, st.z, st.w, w.wCam, w.xwAngle * 0.3, w.zwAngle * 0.3);
        mat4TRS(this.model, sp[0], sp[1], sp[2], 0, 0, 0, st.s * sp[4], st.s * sp[4], st.s * sp[4]);
        this.drawObj(this.sphereVAO, [0.55, 0.92, 1.0], [1, 1, 1], 0.65);
      }

      // 2. 4D Tesseract Hypercube Wireframe + Pulsing Corner Nodes
      const projVerts = TESSERACT_VERTS.map(([vx, vy, vz, vw]) =>
        project4Dto3D(vx * 9.5, 5.8 + vy * 5.2, vz * 7.2, vw * 4.5, w.wCam, w.xwAngle, w.zwAngle)
      );
      for (const [i, j] of TESSERACT_EDGES) {
        const a = projVerts[i], b = projVerts[j];
        mat4Align(this.model, a[0], a[1], a[2], b[0], b[1], b[2], 0.045);
        this.drawObj(this.cylVAO, [0.16, 0.85, 1.0], [0.68, 0.35, 1.0], 0.45);
      }
      for (const pv of projVerts) {
        const nr = 0.14 * pv[4];
        mat4TRS(this.model, pv[0], pv[1], pv[2], 0, 0, 0, nr, nr, nr);
        this.drawObj(this.sphereVAO, [0.95, 0.42, 0.96], [1, 1, 1], 0.72);
      }

      // 3. 4D Hyper-Trampoline & Hoops
      const tr = w.trampoline;
      const trP = project4Dto3D(tr.x, 0.18, tr.z, tr.w, w.wCam, w.xwAngle, w.zwAngle);
      mat4TRS(this.model, trP[0], trP[1], trP[2], 0, 0, 0, tr.radius * trP[4] * (1 + tr.pulse * 0.15), 0.22, tr.radius * trP[4] * (1 + tr.pulse * 0.15));
      this.drawObj(this.cylVAO, [0.88, 0.20, 0.95], [0.2, 0.95, 1.0], 0.95);

      for (const h of w.hoops) {
        const hp = project4Dto3D(h.x, h.y, h.z, h.w, w.wCam, w.xwAngle, w.zwAngle);
        const wAlpha = Math.max(0.28, 1.0 - Math.abs(h.w - w.wCam) * 0.14);
        const hr = h.radius * hp[4] * (1 + h.pulse * 0.16);
        mat4TRS(this.model, hp[0], hp[1], hp[2], 0, 0, 0, hr, hr, hr);
        this.drawObj(this.hoopVAO, [1.0, 0.72, 0.10], [1.0, 0.95, 0.65], wAlpha, 0, h.w - w.wCam);
      }

      // 4. 4D Obtuse Titan Boss
      if (w.boss.active) {
        const bs = w.boss;
        const bp = project4Dto3D(bs.x, 2.2, bs.z, bs.w, w.wCam, w.xwAngle, w.zwAngle);
        const alpha = Math.max(0.22, 1.0 - Math.abs(bs.w - w.wCam) * 0.18);
        const sc = 1.65 * bp[4];
        mat4TRS(this.model, bp[0], 0, bp[2], 0, bs.yaw, 0, sc, sc, sc);
        const f = bs.hitFlash;
        this.drawObj(this.bossVAO, [0.92 + f * 0.08, 0.16 + f * 0.8, 0.32 + f * 0.6], [1.0, 0.5, 0.2], alpha, 0, bs.w - w.wCam);
      }

      // 4b. 4D Wave Survival Thieves (Green / Red / Flickering Ghost Thieves)
      if (w.survival.active) {
        for (const th of w.survival.thieves) {
          const tp = project4Dto3D(th.x, 0, th.z, th.w, w.wCam, w.xwAngle, w.zwAngle);
          const wAlpha = Math.max(0.18, 1.0 - Math.abs(th.w - w.wCam) * 0.16);
          const ghostAlpha = th.variant === 'ghost' ? (0.35 + 0.25 * Math.sin(th.flicker)) : 1.0;
          const col = th.variant === 'ghost' ? [0.65, 0.96, 1.0] : th.variant === 'red' ? [0.98, 0.16, 0.22] : [0.14, 0.84, 0.34];
          const sc = 1.0 * tp[4];
          mat4TRS(this.model, tp[0], 0, tp[2], 0, th.yaw, 0, sc, sc, sc);
          this.drawObj(this.bossVAO, col, [1, 1, 1], wAlpha * ghostAlpha, 0, th.w - w.wCam);
        }
      }

      // 5. 4D Black Holes & 4D Wormhole Portals
      for (const bh of w.blackHoles) {
        const bp = project4Dto3D(bh.x, bh.y, bh.z, bh.w, w.wCam, w.xwAngle, w.zwAngle);
        const r = (0.9 + Math.sin(timeSec * 14) * 0.12) * bp[4];
        mat4TRS(this.model, bp[0], bp[1], bp[2], 0, 0, 0, r, r, r);
        this.drawObj(this.sphereVAO, [0.05, 0.02, 0.10], [0.4, 0.1, 0.9], 0.96);
        mat4TRS(this.model, bp[0], bp[1], bp[2], Math.PI * 0.5, timeSec * 4, 0, r * 2.1, r * 2.1, r * 2.1);
        this.drawObj(this.ringVAO, [0.2, 0.92, 1.0], [0.9, 0.4, 1.0], 0.9);
      }

      const drawPortal4D = (p, c1, c2) => {
        if (!p) return;
        const pp = project4Dto3D(p.x, p.y, p.z, p.w, w.wCam, w.xwAngle, w.zwAngle);
        const wAlpha = Math.max(0.28, 1.0 - Math.abs(p.w - w.wCam) * 0.15);
        const r = p.radius * pp[4] * (1 + p.pulse * 0.2);
        mat4TRS(this.model, pp[0], pp[1], pp[2], 0, timeSec * 2.0, 0, r, r, r);
        this.drawObj(this.hoopVAO, c1, c2, wAlpha, 0, p.w - w.wCam);
        mat4TRS(this.model, pp[0], pp[1], pp[2], 0, -timeSec * 3.4, 0, r * 0.65, r * 0.65, r * 0.65);
        this.drawObj(this.ringVAO, c2, [1, 1, 1], wAlpha * 0.85, 0, p.w - w.wCam);
      };
      drawPortal4D(w.portals.a, [0.10, 0.88, 1.0], [0.75, 0.98, 1.0]);
      drawPortal4D(w.portals.b, [1.0, 0.46, 0.08], [1.0, 0.88, 0.35]);

      // 5b. 4D Pinball Bumpers
      for (const bm of w.bumpers) {
        const bp = project4Dto3D(bm.x, bm.y, bm.z, bm.w, w.wCam, w.xwAngle, w.zwAngle);
        const wAlpha = Math.max(0.28, 1.0 - Math.abs(bm.w - w.wCam) * 0.15);
        const r = bm.radius * bp[4] * (1 + bm.pulse * 0.32);
        mat4TRS(this.model, bp[0], bp[1], bp[2], Math.PI * 0.5, timeSec * 2.5, 0, r, r, r);
        this.drawObj(this.ringVAO, [1.0, 0.25, 0.85], [1.0, 0.9, 0.3], wAlpha, 0, bm.w - w.wCam);
        mat4TRS(this.model, bp[0], bp[1] * 0.5, bp[2], 0, 0, 0, 0.48 * r, bp[1], 0.48 * r);
        this.drawObj(this.cylVAO, [0.95, 0.72, 0.15], [1, 1, 1], wAlpha * 0.85, 0, bm.w - w.wCam);
      }

      // 5c. Golden Hyper-Gummy Loot Drops
      for (const lg of w.lootGummies) {
        const lp = project4Dto3D(lg.x, lg.y + Math.sin(timeSec * 4) * 0.25, lg.z, lg.w, w.wCam, w.xwAngle, w.zwAngle);
        const wAlpha = Math.max(0.3, 1.0 - Math.abs(lg.w - w.wCam) * 0.14);
        const s = 0.72 * lp[4];
        mat4TRS(this.model, lp[0], lp[1], lp[2], 0, timeSec * 3.0, 0, s, s, s);
        this.drawObj(this.bearVAO, [1.0, 0.85, 0.15], [1.0, 1.0, 0.75], wAlpha, 0, lg.w - w.wCam, 1.5, 0);
      }

      // 5d. 2P Local 4D Versus Goal Gates & Strikers
      if (w.pvp.active) {
        mat4TRS(this.model, -9.5, 2.2, 0, 0, Math.PI * 0.5, 0, 2.8, 2.2, 1.0);
        this.drawObj(this.hoopVAO, [0.1, 0.9, 1.0], [1, 1, 1], 0.85);
        mat4TRS(this.model, 9.5, 2.2, 0, 0, Math.PI * 0.5, 0, 2.8, 2.2, 1.0);
        this.drawObj(this.hoopVAO, [1.0, 0.48, 0.1], [1, 1, 1], 0.85);
        for (const [st, c1] of [[w.pvp.p1, [0.15, 0.95, 1.0]], [w.pvp.p2, [1.0, 0.52, 0.12]]]) {
          const sp = project4Dto3D(st.x, st.y, st.z, st.w, w.wCam, w.xwAngle, w.zwAngle);
          mat4TRS(this.model, sp[0], 0.45, sp[2], 0, timeSec * 2, 0, 1.65 * sp[4], 0.55 * sp[4], 1.65 * sp[4]);
          this.drawObj(this.cylVAO, c1, [1, 1, 1], 0.95);
        }
      }

      // 6. 4D Gummy Bears + 4D Bear Skins + 4D Bear Hats
      const sorted = [...w.bears].sort((a, b) => Math.abs(b.w - w.wCam) - Math.abs(a.w - w.wCam));
      const hat = w.selectedHat || 'none';
      const skin = w.selectedSkin || 'default';
      for (const b of sorted) {
        const p = project4Dto3D(b.x, b.y, b.z, b.w, w.wCam, w.xwAngle, w.zwAngle);
        const wDelta = b.w - w.wCam;
        let wAlpha = Math.max(0.24, 0.96 - Math.abs(wDelta) * 0.16);
        let rgb = b.flavor.rgb;
        let core = b.flavor.core;
        if (skin === 'neon') {
          rgb = [Math.min(1, rgb[0] * 1.35 + 0.15), Math.min(1, rgb[1] * 1.35 + 0.15), Math.min(1, rgb[2] * 1.35 + 0.15)];
          core = [1, 1, 1];
        } else if (skin === 'glass') {
          wAlpha *= 0.62;
          core = [0.85, 0.98, 1.0];
        } else if (skin === 'chrome') {
          rgb = [0.55 + 0.45 * Math.sin(timeSec * 3 + b.x), 0.55 + 0.45 * Math.sin(timeSec * 3 + b.z + 2), 0.55 + 0.45 * Math.sin(timeSec * 3 + b.w + 4)];
          core = [1, 1, 1];
        } else if (skin === 'cosmic') {
          rgb = [0.18 + rgb[0] * 0.35, 0.10 + rgb[1] * 0.35, 0.42 + rgb[2] * 0.5];
          core = [0.72, 0.45, 1.0];
        }
        const sc = b.scale * p[4];
        mat4TRS(this.model, p[0], p[1], p[2], b.rx, b.ry, b.rz, sc, sc, sc);
        this.drawObj(this.bearVAO, rgb, core, wAlpha, b.frozen, wDelta, b.yamBoost, b.ripple);

        if (hat !== 'none') {
          const hy = p[1] + 1.15 * sc;
          if (hat === 'crown') {
            mat4TRS(this.model, p[0], hy, p[2], 0, timeSec, 0, 0.34 * sc, 0.28 * sc, 0.34 * sc);
            this.drawObj(this.cylVAO, [1.0, 0.80, 0.10], [1, 0.95, 0.5], wAlpha);
          } else if (hat === 'halo') {
            mat4TRS(this.model, p[0], hy + 0.25 * sc, p[2], Math.PI * 0.5, timeSec * 2, 0, 0.42 * sc, 0.42 * sc, 0.42 * sc);
            this.drawObj(this.ringVAO, [1.0, 0.88, 0.2], [1, 1, 1], wAlpha);
          } else if (hat === 'party' || hat === 'wizard') {
            const c = hat === 'wizard' ? [0.35, 0.15, 0.92] : [1.0, 0.25, 0.72];
            mat4TRS(this.model, p[0], hy + 0.18 * sc, p[2], 0, 0, 0, 0.28 * sc, 0.52 * sc, 0.28 * sc);
            this.drawObj(this.cylVAO, c, [1, 0.9, 0.3], wAlpha);
          } else if (hat === 'tophat' || hat === 'cowboy' || hat === 'sombrero') {
            const brim = hat === 'sombrero' ? 0.72 : hat === 'cowboy' ? 0.58 : 0.44;
            const col = hat === 'sombrero' ? [1.0, 0.72, 0.14] : hat === 'cowboy' ? [0.58, 0.34, 0.14] : [0.15, 0.13, 0.22];
            mat4TRS(this.model, p[0], hy - 0.04 * sc, p[2], 0, 0, 0, brim * sc, 0.08 * sc, brim * sc);
            this.drawObj(this.cylVAO, col, [1, 1, 1], wAlpha);
            mat4TRS(this.model, p[0], hy + 0.18 * sc, p[2], 0, 0, 0, 0.28 * sc, 0.38 * sc, 0.28 * sc);
            this.drawObj(this.cylVAO, col, [1, 1, 1], wAlpha);
          } else if (hat === 'propeller') {
            mat4TRS(this.model, p[0], hy, p[2], 0, 0, 0, 0.35 * sc, 0.22 * sc, 0.35 * sc);
            this.drawObj(this.sphereVAO, [0.15, 0.58, 1.0], [1, 0.9, 0.2], wAlpha);
            mat4TRS(this.model, p[0], hy + 0.24 * sc, p[2], 0, timeSec * 14, 0, 0.52 * sc, 0.05 * sc, 0.10 * sc);
            this.drawObj(this.cylVAO, [1.0, 0.2, 0.25], [1, 1, 1], wAlpha);
          } else if (hat === 'chef') {
            mat4TRS(this.model, p[0], hy + 0.18 * sc, p[2], 0, 0, 0, 0.38 * sc, 0.32 * sc, 0.38 * sc);
            this.drawObj(this.sphereVAO, [1, 1, 1], [0.95, 0.95, 1], wAlpha);
          } else if (hat === 'viking' || hat === 'horns') {
            const hc = hat === 'horns' ? [0.95, 0.1, 0.2] : [0.95, 0.92, 0.82];
            mat4TRS(this.model, p[0] - 0.26 * sc, hy + 0.14 * sc, p[2], 0, 0, 0.38, 0.09 * sc, 0.34 * sc, 0.09 * sc);
            this.drawObj(this.cylVAO, hc, [1, 1, 1], wAlpha);
            mat4TRS(this.model, p[0] + 0.26 * sc, hy + 0.14 * sc, p[2], 0, 0, -0.38, 0.09 * sc, 0.34 * sc, 0.09 * sc);
            this.drawObj(this.cylVAO, hc, [1, 1, 1], wAlpha);
          }
        }
      }

      // 7. Interactive 4D Tool Visuals (Grab tether, Slingshot bands + arc, Active Field Rings!)
      if (w.grab) {
        const g = w.grab;
        const p = project4Dto3D(g.bear.x, g.bear.y, g.bear.z, g.bear.w, w.wCam, w.xwAngle, w.zwAngle);
        mat4Align(this.model, p[0], p[1], p[2], g.x, g.y, g.z, 0.06);
        this.drawObj(this.cylVAO, [0.2, 0.95, 1.0], [1, 1, 1], 0.9);
      }

      if (w.slingshot) {
        const s = w.slingshot;
        mat4Align(this.model, s.anchorX - 0.5, s.anchorY, s.anchorZ, s.pullX, s.pullY, s.pullZ, 0.06);
        this.drawObj(this.cylVAO, [1, 0.4, 0.8], [1, 1, 1], 0.9);
        mat4Align(this.model, s.anchorX + 0.5, s.anchorY, s.anchorZ, s.pullX, s.pullY, s.pullZ, 0.06);
        this.drawObj(this.cylVAO, [1, 0.4, 0.8], [1, 1, 1], 0.9);
        const { vx, vy, vz, power } = w.getSlingshotVelocity();
        if (power > 0.1) {
          for (let i = 1; i <= 16; i++) {
            const t = i * 0.055;
            const px = s.pullX + vx * t;
            const py = s.pullY + vy * t + 0.5 * w.gravity * t * t;
            const pz = s.pullZ + vz * t;
            if (py < 0.05) break;
            const rad = 0.14 * (1 - i / 22);
            mat4TRS(this.model, px, py, pz, 0, 0, 0, rad, rad, rad);
            this.drawObj(this.sphereVAO, [0.25, 0.92, 1.0], [1, 1, 1], 0.88 - i * 0.04);
          }
        }
      }

      if (w.activeField) {
        const fld = w.activeField;
        const cols = {
          vortex: [1.0, 0.38, 0.88],
          puff: fld.shrink ? [1.0, 0.55, 0.12] : [0.22, 0.95, 0.58],
          cryo: [0.35, 0.90, 1.0],
          yams: fld.shrink ? [0.55, 0.35, 0.95] : [0.98, 0.52, 0.14]
        };
        const col = cols[fld.type] || [1, 1, 1];
        const r = 2.3 + Math.sin(timeSec * 12) * 0.22;
        mat4TRS(this.model, fld.x, 0.16, fld.z, Math.PI * 0.5, timeSec * 3, 0, r, r, r);
        this.drawObj(this.ringVAO, col, [1, 1, 1], 0.92);
        mat4Align(this.model, fld.x, 0.15, fld.z, fld.x, 7.5, fld.z, 0.16);
        this.drawObj(this.cylVAO, col, [1, 1, 1], 0.38);
      }

      // 8. 4D Shockwaves & Particles
      for (const sw of w.shockwaves) {
        const sp = project4Dto3D(sw.x, sw.y, sw.z, sw.w, w.wCam, w.xwAngle, w.zwAngle);
        mat4TRS(this.model, sp[0], sp[1], sp[2], Math.PI * 0.5, 0, 0, sw.r * sp[4], sw.r * sp[4], sw.r * sp[4]);
        this.drawObj(this.ringVAO, [0.22, 0.92, 1.0], [1, 1, 1], sw.alpha * 0.8);
      }
      for (const pt of w.particles) {
        const pp = project4Dto3D(pt.x, pt.y, pt.z, pt.w, w.wCam, w.xwAngle, w.zwAngle);
        const s = pt.size * pp[4];
        mat4TRS(this.model, pp[0], pp[1], pp[2], 0, 0, 0, s, s, s);
        this.drawObj(this.sphereVAO, [pt.r, pt.g, pt.b], [1, 1, 1], Math.min(1, pt.life));
      }
    }
  }

  // =========================================================================
  // BOOTSTRAP & UI WIRING
  // =========================================================================
  const canvas = document.getElementById('canvas-4d');
  const world = new World4D();
  const renderer = new Renderer4D(canvas, world);
  world.populate();

  let currentMode = 'grab';
  const scoreEl = document.getElementById('score-4d');
  const wSliceEl = document.getElementById('w-slice-val');
  const bearsEl = document.getElementById('bears-4d');
  const sliderW = document.getElementById('slider-w');
  const wLbl = document.getElementById('w-slider-lbl');
  const sliderXW = document.getElementById('slider-xw');
  const xwLbl = document.getElementById('xw-lbl');
  const sliderZW = document.getElementById('slider-zw');
  const zwLbl = document.getElementById('zw-lbl');
  const chkAuto = document.getElementById('chk-auto-4d');
  const wRadar = document.getElementById('w-radar');
  const wRadarCam = document.getElementById('w-radar-cam');
  const bossHud = document.getElementById('boss-4d-hud');
  const bossFill = document.getElementById('boss-4d-fill');
  const bossHp = document.getElementById('boss-4d-hp');
  const bossW = document.getElementById('boss-w-val');
  const toastEl = document.getElementById('toast-4d');
  const hintEl = document.getElementById('hint-4d');

  const HINTS_4D = {
    grab: '<strong>1 · 4D Grab:</strong> Drag any bear to toss it! Use <kbd>Q</kbd>/<kbd>E</kbd> to phase-shift W-Slices.',
    slingshot: '<strong>2 · 4D Slingshot:</strong> Pull back on any bear (or empty floor) to aim the 4D arc &amp; release to launch!',
    wave: '<strong>3 · 4D Wave:</strong> Click anywhere to blast a 4D Hypersphere Shockwave!',
    vortex: '<strong>4 · 4D Vortex:</strong> Hold &amp; drag to steer a 4D cotton-candy tornado across dimensions!',
    blaster: '<strong>5 · 4D Blaster:</strong> Hold to rapid-fire 4D gummy bears right at your cursor!',
    puff: '<strong>6 · 4D Puff:</strong> Hold on bears to inflate until they POP into 3 mini bears! (<kbd>Shift</kbd> to shrink)',
    cryo: '<strong>7 · 4D Cryo:</strong> Hold on bears to freeze them into 4D Ice Statues!',
    yams: '<strong>8 · 4D Yams Ray:</strong> Hold on bears to pin them still &amp; pump up their 4D cheeks! (<kbd>Shift</kbd> to deflate)',
    blackhole: '<strong>9 · 4D Singularity:</strong> Click anywhere to spawn a swirling 4D Black Hole!',
    wzap: '<strong>0 · W-Zap:</strong> Pulls every bear from all other W-slices into your current 4D slice!'
  };

  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }

  const progression = window.GummyApp.progression;
  const HATS = window.GummyApp.HATS || [{ id: 'none', name: 'No Hat' }];
  const bestEl = document.getElementById('best-4d');
  const survHud = document.getElementById('surv-4d-hud');
  const survWaveEl = document.getElementById('surv-4d-wave');
  const survRepEl = document.getElementById('surv-4d-repelled');
  const btnSurv = document.getElementById('btn-survival-4d');
  const btnDj = document.getElementById('btn-dj-4d');
  const btnHat = document.getElementById('btn-hat-4d');

  if (bestEl && progression) bestEl.textContent = String(progression.data.bestHoopScore || 0);

  world.onScore = (s) => {
    if (scoreEl) scoreEl.textContent = String(s);
    if (progression) {
      progression.recordHoopScore(s, 1);
      if (bestEl) bestEl.textContent = String(progression.data.bestHoopScore || 0);
    }
  };
  world.onToast = showToast;
  world.onBossUpdate = () => {
    if (!bossHud) return;
    bossHud.hidden = !world.boss.active;
    if (world.boss.active) {
      bossFill.style.width = `${(world.boss.hp / world.boss.maxHp) * 100}%`;
      bossHp.textContent = `${world.boss.hp} / ${world.boss.maxHp}`;
      bossW.textContent = world.boss.w.toFixed(1);
    } else if (world.boss.hp <= 0 && progression) {
      progression.recordBossDefeat();
    }
    if (typeof updateRadar === 'function') updateRadar();
  };
  world.onSurvivalUpdate = () => {
    if (survHud) survHud.hidden = !world.survival.active;
    if (btnSurv) btnSurv.setAttribute('aria-pressed', String(world.survival.active));
    if (survWaveEl) survWaveEl.textContent = String(world.survival.wave);
    if (survRepEl) survRepEl.textContent = String(world.survival.repelled);
    if (typeof updateRadar === 'function') updateRadar();
  };

  function setWSlice(val) {
    world.wCam = Math.max(-5, Math.min(5, val));
    if (sliderW) sliderW.value = String(Math.round(world.wCam * 10));
    if (wSliceEl) wSliceEl.textContent = world.wCam.toFixed(1);
    if (wLbl) wLbl.textContent = world.wCam.toFixed(1);
  }

  function setMode(mode) {
    currentMode = mode;
    document.querySelectorAll('.tool-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (hintEl && HINTS_4D[mode]) hintEl.innerHTML = HINTS_4D[mode];
    else if (hintEl && mode === 'portal') {
      hintEl.innerHTML = '<strong>P · 4D Wormhole Portals:</strong> Click to place Cyan &amp; Orange portals across different W-slices! (<kbd>Alt</kbd>+click to clear)';
    }
  }

  document.querySelectorAll('.tool-btn').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.mode === 'wzap') {
      world.wPhaseZap();
      audio.playPortalWhoosh();
      showToast('⚡ Pulled all bears into your 4D W-Slice!');
      return;
    }
    setMode(b.dataset.mode);
    audio.playBoop(1.1);
  }));

  const btnWMinus = document.getElementById('btn-w-minus');
  const btnWPlus = document.getElementById('btn-w-plus');
  if (btnWMinus) btnWMinus.addEventListener('click', () => setWSlice(world.wCam - 0.5));
  if (btnWPlus) btnWPlus.addEventListener('click', () => setWSlice(world.wCam + 0.5));

  if (sliderW) sliderW.addEventListener('input', () => setWSlice(Number(sliderW.value) / 10));
  if (sliderXW) sliderXW.addEventListener('input', () => {
    world.xwAngle = (Number(sliderXW.value) * Math.PI) / 180;
    if (xwLbl) xwLbl.textContent = `${sliderXW.value}°`;
  });
  if (sliderZW) sliderZW.addEventListener('input', () => {
    world.zwAngle = (Number(sliderZW.value) * Math.PI) / 180;
    if (zwLbl) zwLbl.textContent = `${sliderZW.value}°`;
  });
  if (chkAuto) chkAuto.addEventListener('change', () => { world.autoRotate4D = chkAuto.checked; });

  document.getElementById('btn-drop-4d').addEventListener('click', () => {
    world.spawnBear((Math.random() - 0.5) * 8, 9, (Math.random() - 0.5) * 6, world.wCam);
    audio.playBoop(1.15);
  });
  document.getElementById('btn-quake-4d').addEventListener('click', () => {
    world.yamQuake();
    audio.playYamBoing();
    showToast('🍠 4D YAM QUAKE!');
  });
  document.getElementById('btn-boss-4d').addEventListener('click', () => {
    world.toggleBoss();
    audio.playWaveStart();
  });
  if (btnSurv) btnSurv.addEventListener('click', () => world.toggleSurvival());

  let djOn = false;
  function toggleDj4D() {
    djOn = !djOn;
    if (btnDj) btnDj.setAttribute('aria-pressed', String(djOn));
    if (djOn) {
      if (progression) progression.unlock('dj_rave');
      audio.startDjMusic(() => {
        world.beatPulse = 1.0;
        for (const b of world.bears) {
          if (!b.yamPinned && b.y < 2.2) b.vy += 4.5;
        }
      });
      showToast('🎵 4D DJ Rave 128-BPM ON!');
    } else {
      audio.stopDjMusic();
      showToast('🎵 4D DJ Rave OFF');
    }
  }
  if (btnDj) btnDj.addEventListener('click', toggleDj4D);

  if (btnHat) {
    btnHat.addEventListener('click', () => {
      const unlockedHats = progression ? HATS.filter((h) => progression.isHatUnlocked(h.id)) : HATS;
      const curIdx = Math.max(0, unlockedHats.findIndex((h) => h.id === world.selectedHat));
      const next = unlockedHats[(curIdx + 1) % unlockedHats.length];
      world.selectedHat = next.id;
      if (progression) progression.setHat(next.id);
      audio.playBoop(1.2);
      showToast(`🎩 4D Hat: ${next.icon || ''} ${next.name}`);
    });
  }

  document.getElementById('btn-chaos-4d').addEventListener('click', () => {
    world.blackHoles.push({ x: 0, y: 4.5, z: 0, w: world.wCam, life: 4.0 });
    for (let i = 0; i < 4; i++) world.spawnBear((Math.random() - 0.5) * 8, 10, (Math.random() - 0.5) * 6, world.wCam);
    world.yamQuake();
    audio.playBlackHole();
    if (progression) progression.recordChaos();
    showToast('🎲 4D HYPER-CHAOS!');
  });
  document.getElementById('btn-reset-cam-4d').addEventListener('click', () => {
    renderer.cam.yaw = 0; renderer.cam.pitch = 0.34; renderer.cam.distance = 20.5;
    setWSlice(0);
    audio.playBoop(1.0);
  });

  // Coins & Achievement Toast
  const coinsEl = document.getElementById('coins-4d');
  const achToastEl = document.getElementById('ach-toast-4d');
  let achTimer = null;
  function syncCoins() {
    const c = (progression && progression.data.coins) || 0;
    if (coinsEl) coinsEl.textContent = String(c);
    const sc = document.getElementById('shop-coins-4d');
    if (sc) sc.textContent = String(c);
  }
  syncCoins();
  world.onCoinsUpdate = syncCoins;
  if (progression) {
    progression.onUnlock = (ach) => {
      if (!achToastEl) return;
      achToastEl.textContent = `🏆 Unlocked: ${ach.icon} ${ach.title}!`;
      achToastEl.hidden = false;
      clearTimeout(achTimer);
      achTimer = setTimeout(() => { achToastEl.hidden = true; }, 3200);
    };
  }

  // 4D Gravity Mode
  const btnGrav = document.getElementById('btn-grav-4d');
  function cycleGrav4D() {
    const mode = world.cycleGravityMode();
    const labels = { normal: '🪐 Grav: Normal', zerog: '🪐 Grav: Zero-G', antig: '🪐 Grav: Anti-G' };
    if (btnGrav) btnGrav.textContent = labels[mode] || '🪐 Grav';
    audio.playBoop(mode === 'normal' ? 0.9 : 1.25);
    showToast(`${labels[mode]} active!`);
  }
  if (btnGrav) btnGrav.addEventListener('click', cycleGrav4D);

  // 4D Bear Skin / Material Selector
  const btnSkin = document.getElementById('btn-skin-4d');
  if (btnSkin) {
    btnSkin.addEventListener('click', () => {
      const items = (window.GummyApp.SHOP_ITEMS || []).filter((x) => x.type === 'skin');
      const owned = progression ? items.filter((x) => progression.isItemOwned(x.id)) : items;
      const curIdx = Math.max(0, owned.findIndex((x) => x.value === world.selectedSkin));
      const next = owned[(curIdx + 1) % owned.length];
      if (!next) return;
      world.selectedSkin = next.value;
      if (progression) progression.setSkin(next.value);
      audio.playBoop(1.2);
      showToast(`${next.icon} 4D Skin: ${next.name}`);
    });
  }

  // 2P Local 4D Versus Mode
  const btnPvp = document.getElementById('btn-pvp-4d');
  const pvpHud = document.getElementById('pvp-4d-hud');
  const pvpP1El = document.getElementById('pvp-p1-score');
  const pvpP2El = document.getElementById('pvp-p2-score');
  world.onPvpUpdate = () => {
    if (pvpHud) pvpHud.hidden = !world.pvp.active;
    if (btnPvp) btnPvp.setAttribute('aria-pressed', String(world.pvp.active));
    if (pvpP1El) pvpP1El.textContent = String(world.pvp.p1Score);
    if (pvpP2El) pvpP2El.textContent = String(world.pvp.p2Score);
  };
  if (btnPvp) {
    btnPvp.addEventListener('click', () => {
      world.togglePvp();
      if (world.pvp.active) showToast('⚔️ 2P Local 4D Versus! P1: WASD+Space · P2: Arrows+Enter');
    });
  }

  // 4D Photo Mode
  const btnPhoto = document.getElementById('btn-photo-4d');
  const photoBar = document.getElementById('photo-4d-bar');
  const btnSnap = document.getElementById('btn-snap-4d');
  const btnExitPhoto = document.getElementById('btn-exit-photo-4d');
  function setPhotoMode(on) {
    world.paused = on;
    document.body.classList.toggle('photo-mode-4d', on);
    if (photoBar) photoBar.hidden = !on;
  }
  if (btnPhoto) btnPhoto.addEventListener('click', () => setPhotoMode(!world.paused));
  if (btnExitPhoto) btnExitPhoto.addEventListener('click', () => setPhotoMode(false));
  if (btnSnap) {
    btnSnap.addEventListener('click', () => {
      renderer.render(performance.now() * 0.001);
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `gummy-bounce-4d-${Date.now()}.png`;
      a.click();
      if (progression) progression.unlock('photo_4d');
      audio.playScore(2);
      showToast('📸 4D Tesseract Snapshot saved!');
    });
  }

  // Custom 4D Level Builder
  const btnBuilder = document.getElementById('btn-builder-4d');
  const builderPanel = document.getElementById('builder-4d-panel');
  const LEVEL_STORAGE_KEY = 'gummybounce4d_custom_level_v1';
  function toggleBuilder() {
    if (!builderPanel) return;
    builderPanel.hidden = !builderPanel.hidden;
    if (btnBuilder) btnBuilder.setAttribute('aria-pressed', String(!builderPanel.hidden));
  }
  if (btnBuilder) btnBuilder.addEventListener('click', toggleBuilder);
  const bindPreset = (id, name) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => { world.loadPreset(name); updateRadar(); showToast(`🧱 Loaded ${name} 4D preset!`); });
  };
  bindPreset('btn-preset-pinball', 'pinball');
  bindPreset('btn-preset-gauntlet', 'gauntlet');
  bindPreset('btn-preset-zerog', 'zerog');
  const btnClearLvl = document.getElementById('btn-clear-level-4d');
  if (btnClearLvl) btnClearLvl.addEventListener('click', () => { world.clearPortals(); world.clearBumpers(); updateRadar(); showToast('🗑️ Cleared 4D obstacles'); });
  const btnSaveLvl = document.getElementById('btn-save-level-4d');
  if (btnSaveLvl) {
    btnSaveLvl.addEventListener('click', () => {
      localStorage.setItem(LEVEL_STORAGE_KEY, JSON.stringify(world.exportLevel()));
      if (progression) progression.unlock('builder_4d');
      showToast('💾 Saved Custom 4D Level!');
    });
  }
  const btnLoadLvl = document.getElementById('btn-load-level-4d');
  if (btnLoadLvl) {
    btnLoadLvl.addEventListener('click', () => {
      try {
        const raw = localStorage.getItem(LEVEL_STORAGE_KEY);
        if (raw && world.importLevel(JSON.parse(raw))) {
          updateRadar();
          showToast('📂 Loaded Custom 4D Level!');
        } else {
          showToast('No saved 4D level found yet!');
        }
      } catch {
        showToast('Could not load saved level.');
      }
    });
  }
  const btnShareLvl = document.getElementById('btn-share-level-4d');
  if (btnShareLvl) {
    btnShareLvl.addEventListener('click', () => {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(world.exportLevel()))));
      location.hash = `level=${encoded}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(location.href).catch(() => {});
      }
      if (progression) progression.unlock('builder_4d');
      showToast('🔗 Shareable 4D Level URL updated in address bar!');
    });
  }
  if (location.hash && location.hash.startsWith('#level=')) {
    try {
      const lvl = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(7)))));
      world.importLevel(lvl);
    } catch {
      // Ignore malformed hash
    }
  }

  // Shop, Daily Challenges & Trophy Modal
  const btnShop = document.getElementById('btn-shop-4d');
  const shopModal = document.getElementById('shop-4d-modal');
  const btnCloseShop = document.getElementById('btn-close-shop-4d');
  function renderShopModal() {
    syncCoins();
    const dailyList = document.getElementById('daily-list-4d');
    const shopGrid = document.getElementById('shop-grid-4d');
    const achGrid = document.getElementById('ach-grid-4d');
    const achCount = document.getElementById('ach-count-4d');
    if (dailyList && progression) {
      dailyList.innerHTML = '';
      for (const ch of (window.GummyApp.DAILY_CHALLENGES || [])) {
        const cur = (progression.data.dailyProgress && progression.data.dailyProgress[ch.id]) || 0;
        const claimed = Boolean(progression.data.dailyClaimed && progression.data.dailyClaimed[ch.id]);
        const row = document.createElement('div');
        row.className = 'daily-row-4d';
        row.innerHTML = `<span>${ch.icon} ${ch.label} (${cur}/${ch.goal})</span>`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `action-btn${cur >= ch.goal && !claimed ? ' primary' : ''}`;
        btn.textContent = claimed ? '✅ Claimed' : cur >= ch.goal ? `Claim +${ch.reward} 🪙` : `+${ch.reward} 🪙`;
        btn.disabled = claimed || cur < ch.goal;
        btn.addEventListener('click', () => {
          if (progression.claimDaily(ch.id)) {
            audio.playScore(2);
            renderShopModal();
          }
        });
        row.append(btn);
        dailyList.append(row);
      }
    }
    if (shopGrid && progression) {
      shopGrid.innerHTML = '';
      for (const item of (window.GummyApp.SHOP_ITEMS || [])) {
        const owned = progression.isItemOwned(item.id);
        const equipped = (item.type === 'skin' && world.selectedSkin === item.value) ||
          (item.type === 'theme' && world.arenaTheme === item.value);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `shop-item-btn${equipped ? ' equipped' : ''}`;
        btn.innerHTML = `<span>${item.icon} ${item.name}</span><small>${equipped ? '✅ Equipped' : owned ? 'Equip' : `🪙 ${item.cost}`}</small>`;
        btn.addEventListener('click', () => {
          const res = progression.buyShopItem(item.id);
          if (!res.ok) {
            showToast(`Need ${item.cost} 🪙! Hit bumpers, portals & bosses to earn more.`);
            return;
          }
          if (item.type === 'skin') world.selectedSkin = item.value;
          if (item.type === 'theme') world.arenaTheme = item.value;
          audio.playScore(1);
          renderShopModal();
        });
        shopGrid.append(btn);
      }
    }
    if (achGrid && progression) {
      const allAch = window.GummyApp.ACHIEVEMENTS || [];
      const unlockedMap = progression.data.unlocked || {};
      const unlockedCount = allAch.filter((a) => unlockedMap[a.id]).length;
      if (achCount) achCount.textContent = `${unlockedCount}/${allAch.length}`;
      achGrid.innerHTML = '';
      for (const a of allAch) {
        const card = document.createElement('div');
        card.className = `ach-card-4d${unlockedMap[a.id] ? ' unlocked' : ''}`;
        card.innerHTML = `<strong>${a.icon} ${a.title}</strong><div>${a.desc}</div>`;
        achGrid.append(card);
      }
    }
  }
  if (btnShop && shopModal) {
    btnShop.addEventListener('click', () => {
      renderShopModal();
      shopModal.hidden = false;
    });
  }
  if (btnCloseShop && shopModal) {
    btnCloseShop.addEventListener('click', () => { shopModal.hidden = true; });
  }

  // Pointer Controls (True 3D Raycasting + 4D Tools + 4D Thieves + 4D Portals)
  let dragging = false, orbiting = false, px = 0, py = 0, blasterOn = false, lastShot = 0;
  let grabRef = [0, 2, 0], flingVel = [0, 0, 0], lastMove = 0, aimPt = [0, 1, 0];

  function raycast4DThief(orig, dir) {
    if (!world.survival.active) return null;
    let best = null, bestT = Infinity;
    for (const th of world.survival.thieves) {
      if (th.phase === 'flee') continue;
      const p = project4Dto3D(th.x, 1.8, th.z, th.w, world.wCam, world.xwAngle, world.zwAngle);
      const ocx = p[0] - orig[0], ocy = p[1] - orig[1], ocz = p[2] - orig[2];
      const t = ocx * dir[0] + ocy * dir[1] + ocz * dir[2];
      if (t < 0) continue;
      const pxp = orig[0] + dir[0] * t, pyp = orig[1] + dir[1] * t, pzp = orig[2] + dir[2] * t;
      if (Math.hypot(pxp - p[0], pyp - p[1], pzp - p[2]) < 2.2 * p[4] && t < bestT) {
        bestT = t; best = th;
      }
    }
    return best;
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; px = e.clientX; py = e.clientY; lastMove = performance.now();
    flingVel = [0, 0, 0];
    canvas.setPointerCapture(e.pointerId);

    if (currentMode === 'portal' && e.altKey && e.button === 0) {
      world.clearPortals();
      updateRadar();
      audio.playBoop(0.75);
      showToast('🌀 Cleared 4D Wormhole Portals');
      return;
    }
    if (currentMode === 'bumper' && e.altKey && e.button === 0) {
      world.clearBumpers();
      updateRadar();
      audio.playBoop(0.75);
      showToast('🎰 Cleared 4D Pinball Bumpers');
      return;
    }
    if (e.button === 1 || e.button === 2 || e.altKey) { orbiting = true; return; }
    orbiting = false;

    const { orig, dir } = renderer.screenToRay(e.clientX, e.clientY);

    // Click any 4D Survival Thief to repel immediately!
    const hitThief = raycast4DThief(orig, dir);
    if (hitThief) {
      world.repelSurvivalThief(hitThief);
      return;
    }

    const hit = renderer.raycast4DBears(orig, dir);
    const arenaPt = renderer.raycastArena(orig, dir);
    aimPt = hit ? hit.point : arenaPt;

    if (currentMode === 'grab') {
      if (hit) {
        grabRef = [...hit.point];
        world.grab = { bear: hit.bear, x: hit.point[0], y: hit.point[1], z: hit.point[2] };
        audio.playBoop(1.1);
      } else {
        orbiting = true;
      }
    } else if (currentMode === 'slingshot') {
      const b = hit ? hit.bear : world.spawnBear(arenaPt[0], 2.2, arenaPt[2], world.wCam);
      grabRef = [b.x, b.y, b.z];
      world.slingshot = { bear: b, anchorX: b.x, anchorY: b.y, anchorZ: b.z, pullX: b.x, pullY: b.y, pullZ: b.z };
      audio.playBoop(1.05);
    } else if (currentMode === 'wave') {
      world.shockwaves.push({ x: aimPt[0], y: 0.3, z: aimPt[2], w: world.wCam, r: 0.5, maxR: 8.5, alpha: 0.95 });
      for (const b of world.bears) {
        if (Math.hypot(b.x - aimPt[0], b.z - aimPt[2], b.w - world.wCam) < 7.5) {
          b.vy += 10.5; b.jiggle = 1.0; b.ripple = 1.0;
        }
      }
      audio.playBoop(0.9);
    } else if (currentMode === 'blaster') {
      blasterOn = true;
    } else if (currentMode === 'blackhole') {
      world.blackHoles.push({ x: aimPt[0], y: Math.max(2.5, aimPt[1] + 2.0), z: aimPt[2], w: world.wCam, life: 4.5 });
      audio.playBlackHole();
    } else if (currentMode === 'portal') {
      const slot = world.placePortal(aimPt[0], Math.max(2.4, aimPt[1] + 2.2), aimPt[2]);
      updateRadar();
      audio.playPortalWhoosh();
      showToast(`🌀 Placed ${slot === 'a' ? 'Cyan' : 'Orange'} 4D Portal at W=${world.wCam.toFixed(1)}!`);
    } else if (currentMode === 'bumper') {
      world.placeBumper(aimPt[0], Math.max(1.8, aimPt[1] + 1.5), aimPt[2]);
      updateRadar();
      audio.playTrampoline();
      showToast(`🎰 Placed 4D Bumper at W=${world.wCam.toFixed(1)}! (Alt+click to clear)`);
    } else if (currentMode === 'vortex' || currentMode === 'puff' || currentMode === 'cryo' || currentMode === 'yams') {
      world.activeField = { type: currentMode, x: aimPt[0], y: 0, z: aimPt[2], shrink: e.shiftKey };
      audio.playBeamPulse(currentMode === 'yams' ? 'puff' : currentMode);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dtSec = Math.max(0.005, (now - lastMove) * 0.001);
    const dx = e.clientX - px, dy = e.clientY - py;
    px = e.clientX; py = e.clientY; lastMove = now;

    if (orbiting) {
      renderer.cam.yaw -= dx * 0.007;
      renderer.cam.pitch = Math.max(0.08, Math.min(1.25, renderer.cam.pitch + dy * 0.006));
      return;
    }

    const { orig, dir } = renderer.screenToRay(e.clientX, e.clientY);
    aimPt = renderer.raycastArena(orig, dir);

    if (world.grab) {
      const nextPt = renderer.projectOntoCameraPlane(e.clientX, e.clientY, grabRef);
      flingVel[0] = flingVel[0] * 0.5 + ((nextPt[0] - world.grab.x) / dtSec) * 0.5;
      flingVel[1] = flingVel[1] * 0.5 + ((nextPt[1] - world.grab.y) / dtSec) * 0.5;
      flingVel[2] = flingVel[2] * 0.5 + ((nextPt[2] - world.grab.z) / dtSec) * 0.5;
      world.grab.x = nextPt[0]; world.grab.y = nextPt[1]; world.grab.z = nextPt[2];
      grabRef = nextPt;
    }
    if (world.slingshot) {
      const nextPt = renderer.projectOntoCameraPlane(e.clientX, e.clientY, grabRef);
      const s = world.slingshot;
      let pxp = nextPt[0] - s.anchorX, pyp = nextPt[1] - s.anchorY, pzp = nextPt[2] - s.anchorZ;
      const d = Math.hypot(pxp, pyp, pzp);
      if (d > 4.5) { pxp *= 4.5 / d; pyp *= 4.5 / d; pzp *= 4.5 / d; }
      s.pullX = s.anchorX + pxp; s.pullY = Math.max(0.6, s.anchorY + pyp); s.pullZ = s.anchorZ + pzp;
    }
    if (world.activeField) {
      world.activeField.x = aimPt[0]; world.activeField.z = aimPt[2];
    }
  });

  const endPtr = () => {
    if (world.grab) {
      const b = world.grab.bear;
      b.vx = Math.max(-24, Math.min(24, flingVel[0]));
      b.vy = Math.max(-18, Math.min(24, flingVel[1]));
      b.vz = Math.max(-24, Math.min(24, flingVel[2]));
      world.grab = null;
    }
    if (world.slingshot) {
      const { vx, vy, vz, power } = world.getSlingshotVelocity();
      if (power > 0.1) {
        const b = world.slingshot.bear;
        b.vx = vx; b.vy = vy; b.vz = vz; b.vw = (Math.random() - 0.5) * 4;
        audio.playLaunch(Math.min(1.2, power * 0.3));
      }
      world.slingshot = null;
    }
    dragging = false; orbiting = false; blasterOn = false;
    world.activeField = null;
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    renderer.cam.distance = Math.max(9, Math.min(32, renderer.cam.distance + e.deltaY * 0.012));
  }, { passive: false });

  const KEYS = { '1': 'grab', '2': 'slingshot', '3': 'wave', '4': 'vortex', '5': 'blaster', '6': 'puff', '7': 'cryo', '8': 'yams', '9': 'blackhole', 'p': 'portal', 'P': 'portal', 'm': 'bumper', 'M': 'bumper' };
  window.addEventListener('keydown', (e) => {
    world.keys[e.code] = true;
    if (KEYS[e.key]) { setMode(KEYS[e.key]); audio.playBoop(1.05); }
    else if (e.key === '0') { world.wPhaseZap(); audio.playPortalWhoosh(); showToast('⚡ W-Zap!'); }
    else if (e.key === 'q' || e.key === 'Q') setWSlice(world.wCam - 0.5);
    else if (e.key === 'e' || e.key === 'E') setWSlice(world.wCam + 0.5);
    else if (e.key === 'y' || e.key === 'Y') { world.yamQuake(); audio.playYamBoing(); }
    else if (e.key === 'n' || e.key === 'N') world.spawnBear((Math.random() - 0.5) * 8, 9, (Math.random() - 0.5) * 6, world.wCam);
    else if (e.key === 'b' || e.key === 'B') world.toggleBoss();
    else if (e.key === 'v' || e.key === 'V') world.toggleSurvival();
    else if ((e.key === 'd' || e.key === 'D') && !world.pvp.active) toggleDj4D();
    else if (e.key === 'g' || e.key === 'G') cycleGrav4D();
    else if (e.key === 'k' || e.key === 'K') world.togglePvp();
    else if (e.key === 'l' || e.key === 'L') toggleBuilder();
    else if (e.key === 'c' || e.key === 'C') setPhotoMode(!world.paused);
    else if (e.key === 'Escape') {
      if (shopModal && !shopModal.hidden) shopModal.hidden = true;
      else if (world.paused) setPhotoMode(false);
    }
    else if (e.key === 'r' || e.key === 'R') { renderer.cam.yaw = 0; renderer.cam.pitch = 0.34; renderer.cam.distance = 20.5; setWSlice(0); }
  });
  window.addEventListener('keyup', (e) => {
    world.keys[e.code] = false;
  });

  window.addEventListener('resize', () => renderer.syncSize());
  renderer.syncSize();

  function updateRadar() {
    if (!wRadar || !wRadarCam) return;
    wRadarCam.style.left = `${((world.wCam + 5) / 10) * 100}%`;
    wRadar.querySelectorAll('.w-radar-dot').forEach((d) => d.remove());
    const addDot = (wVal, cls = '') => {
      const dot = document.createElement('div');
      dot.className = `w-radar-dot${cls ? ' ' + cls : ''}`;
      dot.style.left = `${((Math.max(-5, Math.min(5, wVal)) + 5) / 10) * 100}%`;
      wRadar.append(dot);
    };
    for (const b of world.bears) addDot(b.w);
    if (world.portals.a) addDot(world.portals.a.w, 'portal');
    if (world.portals.b) addDot(world.portals.b.w, 'portal');
    for (const bm of world.bumpers) addDot(bm.w, 'portal');
    if (world.boss.active) addDot(world.boss.w, 'boss');
    if (world.survival.active) {
      for (const th of world.survival.thieves) addDot(th.w, 'boss');
    }
  }

  let last = performance.now();
  function loop(now) {
    const dt = (now - last) * 0.001;
    last = now;
    if (blasterOn && now - lastShot > 135) {
      lastShot = now;
      const b = world.spawnBear(renderer.cam.eye[0] * 0.3, 4.5, renderer.cam.eye[2] * 0.4, world.wCam + (Math.random() - 0.5) * 1.6);
      const dx = aimPt[0] - b.x, dy = 2.0 - b.y, dz = aimPt[2] - b.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      b.vx = (dx / d) * 20; b.vy = (dy / d) * 20 + 4; b.vz = (dz / d) * 20;
      audio.playGatlingPop();
    }
    world.step(dt);
    if (bearsEl) bearsEl.textContent = String(world.bears.length);
    updateRadar();
    renderer.render(now * 0.001);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  window.GummyArena2 = { world, renderer };
})();
