// PC-only interactive 3D wireframe spaceship & icosphere asteroid hero mini-game
// with procedural lookahead synthwave music and smooth volume lerping.

export function mountSpaceGame(arenaEl, options = {}) {
  const canvas = arenaEl ? arenaEl.querySelector("#space-game-canvas") : null;
  if (!arenaEl || !canvas) return { destroy() {} };

  const ctx = canvas.getContext("2d");
  if (!ctx) return { destroy() {} };

  const hudScore = arenaEl.querySelector("#hud-score");
  const hudRocks = arenaEl.querySelector("#hud-rocks");
  const hudStatus = arenaEl.querySelector("#hud-status");
  const hudStatusDot = arenaEl.querySelector("#hud-status-dot");
  const btnSound = arenaEl.querySelector("#btn-sound-toggle");
  const soundIcon = arenaEl.querySelector("#sound-icon");
  const soundLabel = arenaEl.querySelector("#sound-label");
  const btnTouchPlay = arenaEl.querySelector("#btn-touch-play");
  const coarsePointerQuery = window.matchMedia("(pointer: coarse)");

  let soundEnabled = options.initialSoundEnabled !== false;
  const onSoundChange = typeof options.onSoundChange === "function" ? options.onSoundChange : null;
  let touchPlayActive = false;
  let touchButtonForced = false;

  let w = 1;
  let h = 1;
  function resize() {
    const rect = arenaEl.getBoundingClientRect();
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(arenaEl);

  // Track whether the hero arena is visible on screen to pause/fade smoothly when scrolled away
  let arenaVisible = true;
  let rafId = null;
  let lastTime = performance.now();

  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            arenaVisible = entries[0]?.isIntersecting !== false;
            if (!arenaVisible && touchPlayActive) {
              setTouchPlay(false);
            }
            if (arenaVisible && !document.hidden && rafId === null) {
              lastTime = performance.now();
              rafId = requestAnimationFrame(tick);
            }
          },
          { threshold: 0.05 }
        )
      : null;
  if (io) io.observe(arenaEl);

  // Normalized icosahedron geometry (Spatial Glass line art)
  const phi = (1 + Math.sqrt(5)) / 2;
  const BASE_VERTS = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]
  ].map(([x, y, z]) => {
    const len = Math.hypot(x, y, z);
    return [x / len, y / len, z / len];
  });

  const BASE_EDGES = [];
  for (let i = 0; i < BASE_VERTS.length; i++) {
    for (let j = i + 1; j < BASE_VERTS.length; j++) {
      const d = Math.hypot(
        BASE_VERTS[i][0] - BASE_VERTS[j][0],
        BASE_VERTS[i][1] - BASE_VERTS[j][1],
        BASE_VERTS[i][2] - BASE_VERTS[j][2]
      );
      if (d < 1.15) BASE_EDGES.push([i, j]);
    }
  }

  // 3D wireframe delta-wing starfighter geometry (nose along +X)
  const SHIP_VERTS = [
    [19, 0, 0],      // 0 nose
    [-12, -13, 0],   // 1 left wingtip
    [-7, 0, 0],      // 2 tail notch
    [-12, 13, 0],    // 3 right wingtip
    [-2, 0, 6.5],    // 4 dorsal ridge
    [-9, -5.5, 2],   // 5 left rear body
    [-9, 5.5, 2],    // 6 right rear body
    [-10, 0, -3.5]   // 7 keel
  ];
  const SHIP_EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [0, 4], [4, 2], [4, 5], [4, 6],
    [5, 1], [6, 3], [0, 7], [7, 2],
    [7, 5], [7, 6]
  ];

  function rotate3D(v, rx, ry, rz) {
    let [x, y, z] = v;
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const y1 = y * cx - z * sx;
    const z1 = y * sx + z * cx;
    y = y1; z = z1;

    const cy = Math.cos(ry), sy = Math.sin(ry);
    const x2 = x * cy + z * sy;
    const z2 = -x * sy + z * cy;
    x = x2; z = z2;

    const cz = Math.cos(rz), sz = Math.sin(rz);
    const x3 = x * cz - y * sz;
    const y3 = x * sz + y * cz;
    return [x3, y3, z];
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // --- Web Audio API Mixer + Loopable Synthwave Sequencer ---
  let audioCtx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let arpDelay = null;
  let arpWetGain = null;
  let noiseBuffer = null;
  let currentMasterVol = 0;

  // 112 BPM, 64 sixteenth-note steps (4-bar loop: Dm9 -> Bbmaj7 -> C6/9 -> Am7)
  const BPM = 112;
  const SIXTEENTH = 60 / BPM / 4;
  const LOOKAHEAD = 0.12;
  let seqStep = 0;
  let nextNoteTime = 0;

  const PAD_CHORDS = [
    [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
    [116.54, 174.61, 220.0, 293.66],         // Bbmaj7
    [130.81, 164.81, 220.0, 293.66],         // C6/9
    [110.0, 164.81, 196.0, 261.63]           // Am7
  ];
  const BASS_ROOTS = [73.42, 58.27, 65.41, 55.0]; // D2, Bb1, C2, A1
  const ARP_PATTERNS = [
    [293.66, 0, 349.23, 440.0, 523.25, 0, 440.0, 329.63, 293.66, 0, 440.0, 587.33, 523.25, 440.0, 349.23, 0],
    [233.08, 0, 293.66, 349.23, 440.0, 0, 349.23, 293.66, 233.08, 0, 349.23, 440.0, 523.25, 440.0, 349.23, 0],
    [261.63, 0, 329.63, 392.0, 440.0, 0, 523.25, 392.0, 329.63, 0, 392.0, 587.33, 523.25, 440.0, 329.63, 0],
    [220.0, 0, 261.63, 329.63, 392.0, 0, 329.63, 261.63, 220.0, 0, 329.63, 440.0, 392.0, 329.63, 261.63, 0]
  ];

  function ensureAudio() {
    if (!soundEnabled) return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioCtx) {
      try {
        audioCtx = new AudioCtor();

        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0;
        masterGain.connect(audioCtx.destination);

        musicGain = audioCtx.createGain();
        musicGain.gain.value = 0.24;
        musicGain.connect(masterGain);

        sfxGain = audioCtx.createGain();
        sfxGain.gain.value = 0.85;
        sfxGain.connect(masterGain);

        // Subtle spatial feedback echo for glass arpeggio
        arpDelay = audioCtx.createDelay(1.0);
        arpDelay.delayTime.value = 0.26;
        const arpDelayLP = audioCtx.createBiquadFilter();
        arpDelayLP.type = "lowpass";
        arpDelayLP.frequency.value = 1800;
        const arpFeedback = audioCtx.createGain();
        arpFeedback.gain.value = 0.26;
        arpWetGain = audioCtx.createGain();
        arpWetGain.gain.value = 0.35;

        arpDelay.connect(arpDelayLP);
        arpDelayLP.connect(arpFeedback);
        arpFeedback.connect(arpDelay);
        arpDelayLP.connect(arpWetGain);
        arpWetGain.connect(musicGain);

        const bufSize = Math.floor(audioCtx.sampleRate * 0.45);
        noiseBuffer = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        nextNoteTime = audioCtx.currentTime + 0.04;
      } catch (_) {
        audioCtx = null;
        return null;
      }
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function schedulePad(barIdx, time) {
    const chord = PAD_CHORDS[barIdx];
    const barDur = SIXTEENTH * 16;
    const lp = audioCtx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(850, time);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.09, time + 0.35);
    env.gain.setValueAtTime(0.08, time + barDur - 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, time + barDur + 0.12);
    lp.connect(env);
    env.connect(musicGain);

    chord.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      osc.type = i % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime((i - 1.5) * 4.5, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + barDur + 0.15);
    });
  }

  function scheduleBass(barIdx, stepInBar, time) {
    const root = BASS_ROOTS[barIdx];
    const freq = stepInBar % 4 === 2 ? root * 2 : root;
    const osc = audioCtx.createOscillator();
    const lp = audioCtx.createBiquadFilter();
    const env = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, time);
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(380, time);
    lp.frequency.exponentialRampToValueAtTime(160, time + SIXTEENTH * 1.7);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.16, time + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, time + SIXTEENTH * 1.85);
    osc.connect(lp);
    lp.connect(env);
    env.connect(musicGain);
    osc.start(time);
    osc.stop(time + SIXTEENTH * 1.9);
  }

  function scheduleArp(freq, time) {
    if (!freq) return;
    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, time);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.075, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + SIXTEENTH * 2.1);
    osc.connect(env);
    env.connect(musicGain);
    if (arpDelay) env.connect(arpDelay);
    osc.start(time);
    osc.stop(time + SIXTEENTH * 2.2);
  }

  function scheduleKick(time) {
    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);
    env.gain.setValueAtTime(0.24, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    osc.connect(env);
    env.connect(musicGain);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  function scheduleTick(time) {
    if (!noiseBuffer) return;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = audioCtx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(6200, time);
    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.025, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    src.connect(hp);
    hp.connect(env);
    env.connect(musicGain);
    src.start(time);
    src.stop(time + 0.05);
  }

  function runSequencer() {
    if (!audioCtx || audioCtx.state !== "running" || !musicGain) return;
    const now = audioCtx.currentTime;
    if (nextNoteTime < now - 0.15 || nextNoteTime > now + 1.0) {
      nextNoteTime = now + 0.04;
    }
    while (nextNoteTime < now + LOOKAHEAD) {
      const barIdx = Math.floor(seqStep / 16) % 4;
      const stepInBar = seqStep % 16;

      if (stepInBar === 0) schedulePad(barIdx, nextNoteTime);
      if (stepInBar % 2 === 0) scheduleBass(barIdx, stepInBar, nextNoteTime);
      scheduleArp(ARP_PATTERNS[barIdx][stepInBar], nextNoteTime);
      if (stepInBar % 8 === 0) scheduleKick(nextNoteTime);
      if (stepInBar % 4 === 2) scheduleTick(nextNoteTime);

      nextNoteTime += SIXTEENTH;
      seqStep = (seqStep + 1) % 64;
    }
  }

  // --- Game Entities & Constants ---
  const AIM_DEADZONE = 28;
  const STANDOFF_RADIUS = 104;

  const ship = {
    x: Math.max(w * 0.7, 320),
    y: h * 0.48,
    vx: 0,
    vy: 0,
    speed: 0,
    angle: -0.4,
    angVel: 0,
    bank: 0,
    radius: 13,
    alive: true,
    respawnTimer: 0,
    shieldTimer: 1.5,
    fireCooldown: 0,
    aiFireCooldown: 0.3,
    thrustPower: 0
  };

  let score = 0;
  let pointerInside = false;
  let pointerDown = false;
  let spaceDown = false;
  let cursorX = ship.x;
  let cursorY = ship.y;
  let spawnDelay = 0;
  let aiOrbitDir = 1;
  let aiOrbitTimer = 3.5;
  let aiEvading = false;
  let aiEvadeHold = 0;
  let aiTarget = null;
  let aiTargetTimer = 0;

  const asteroids = [];
  const bullets = [];
  const debris = [];
  const shockwaves = [];

  function canPlayAudio() {
    return (
      soundEnabled &&
      pointerInside &&
      arenaVisible &&
      !document.hidden &&
      audioCtx !== null &&
      sfxGain !== null &&
      audioCtx.state === "running"
    );
  }

  function playShoot() {
    if (!canPlayAudio()) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(860, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.075);
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain);
    gain.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  function playAsteroidHit(isLarge) {
    if (!canPlayAudio()) return;
    const t = audioCtx.currentTime;
    const dur = isLarge ? 0.17 : 0.12;

    if (noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(isLarge ? 420 : 720, t);
      filter.frequency.exponentialRampToValueAtTime(140, t + dur);
      const ng = audioCtx.createGain();
      ng.gain.setValueAtTime(0.085, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(sfxGain);
      src.start(t);
      src.stop(t + dur + 0.02);
    }

    const osc = audioCtx.createOscillator();
    const og = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isLarge ? 190 : 240, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + dur);
    og.gain.setValueAtTime(0.085, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(og);
    og.connect(sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function playShipExplosion() {
    if (!canPlayAudio()) return;
    const t = audioCtx.currentTime;
    const dur = 0.38;

    if (noiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(980, t);
      filter.frequency.exponentialRampToValueAtTime(110, t + dur);
      const ng = audioCtx.createGain();
      ng.gain.setValueAtTime(0.14, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(sfxGain);
      src.start(t);
      src.stop(t + dur + 0.03);
    }

    const osc = audioCtx.createOscillator();
    const og = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + dur);
    og.gain.setValueAtTime(0.12, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(og);
    og.connect(sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function playRespawn() {
    if (!canPlayAudio()) return;
    const t = audioCtx.currentTime;
    [330, 660].forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const start = t + idx * 0.075;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.065, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(sfxGain);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  function updateSoundButton() {
    if (!btnSound || !soundIcon || !soundLabel) return;
    btnSound.setAttribute("aria-pressed", String(soundEnabled));
    btnSound.classList.remove("hero-hud__btn--muted", "hero-hud__btn--off");

    if (!soundEnabled) {
      soundLabel.textContent = "AUDIO: OFF";
      btnSound.classList.add("hero-hud__btn--off");
      soundIcon.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
    } else if (!pointerInside) {
      soundLabel.textContent = "AUDIO: AUTO-MUTE";
      btnSound.classList.add("hero-hud__btn--muted");
      soundIcon.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07" opacity="0.4"/></svg>`;
    } else if (!audioCtx || audioCtx.state !== "running") {
      soundLabel.textContent = "AUDIO: CLICK TO UNLOCK";
      soundIcon.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
    } else {
      soundLabel.textContent = "AUDIO: ON";
      soundIcon.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
    }
  }

  function makeAsteroid(x, y, size) {
    const isLarge = size === "large";
    const radius = isLarge ? 28 + Math.random() * 10 : 15 + Math.random() * 6;
    const speed = isLarge ? 0.55 + Math.random() * 0.55 : 1.05 + Math.random() * 0.85;
    const dir = Math.random() * Math.PI * 2;
    const jitter = BASE_VERTS.map((_, idx) => 0.88 + ((idx * 37 + Math.round(radius * 13)) % 25) / 100);
    return {
      x, y,
      vx: Math.cos(dir) * speed,
      vy: Math.sin(dir) * speed,
      radius,
      size,
      rx: Math.random() * Math.PI * 2,
      ry: Math.random() * Math.PI * 2,
      rz: Math.random() * Math.PI * 2,
      vrx: (Math.random() - 0.5) * 0.022,
      vry: (Math.random() - 0.5) * 0.026,
      vrz: (Math.random() - 0.5) * 0.015,
      verts: BASE_VERTS.map((v, i) => [v[0] * jitter[i], v[1] * jitter[i], v[2] * jitter[i]])
    };
  }

  function spawnEdgeAsteroid(size = "large") {
    const edge = Math.floor(Math.random() * 4);
    let x = 0, y = 0;
    if (edge === 0) { x = Math.random() * w; y = -36; }
    else if (edge === 1) { x = w + 36; y = Math.random() * h; }
    else if (edge === 2) { x = Math.random() * w; y = h + 36; }
    else { x = -36; y = Math.random() * h; }
    const a = makeAsteroid(x, y, size);
    const tx = w * (0.25 + Math.random() * 0.6);
    const ty = h * (0.2 + Math.random() * 0.6);
    const d = Math.atan2(ty - y, tx - x);
    const spd = Math.hypot(a.vx, a.vy);
    a.vx = Math.cos(d) * spd;
    a.vy = Math.sin(d) * spd;
    asteroids.push(a);
  }

  // Initial random asteroids safely clear of the ship
  for (let i = 0; i < 7; i++) {
    let ax = 0, ay = 0, tries = 0;
    do {
      ax = Math.random() * w;
      ay = Math.random() * h;
      tries++;
    } while (Math.hypot(ax - ship.x, ay - ship.y) < 165 && tries < 25);
    asteroids.push(makeAsteroid(ax, ay, i < 5 ? "large" : "small"));
  }

  function spawnExplosion(x, y, count, colorA, colorB, spreadSpeed, ringMax) {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = spreadSpeed * (0.45 + Math.random() * 0.9);
      const len = 7 + Math.random() * 14;
      debris.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        len,
        life: 0.75 + Math.random() * 0.55,
        maxLife: 1.3,
        color: i % 2 === 0 ? colorA : colorB
      });
    }
    shockwaves.push({ x, y, r: 6, maxR: ringMax, alpha: 0.95, color: colorA });
    shockwaves.push({ x, y, r: 3, maxR: ringMax * 0.68, alpha: 0.75, color: colorB });
  }

  function fireBullet(fromPlayer = true) {
    if (!ship.alive) return;
    if (fromPlayer && ship.fireCooldown > 0) return;
    if (!fromPlayer && ship.aiFireCooldown > 0) return;
    if (fromPlayer) ship.fireCooldown = 0.16;
    else ship.aiFireCooldown = 0.34;
    const speed = 10.5;
    const nx = ship.x + Math.cos(ship.angle) * 20;
    const ny = ship.y + Math.sin(ship.angle) * 20;
    bullets.push({
      x: nx,
      y: ny,
      vx: Math.cos(ship.angle) * speed,
      vy: Math.sin(ship.angle) * speed,
      angle: ship.angle,
      fromPlayer,
      life: 1.4
    });
    if (fromPlayer) {
      playShoot();
    }
  }

  function updateHud() {
    if (hudScore) hudScore.textContent = String(score).padStart(3, "0");
    if (hudRocks) hudRocks.textContent = String(asteroids.length);
    updateSoundButton();
    if (!hudStatus || !hudStatusDot) return;
    hudStatus.className = "hero-hud__status";
    hudStatusDot.className = "hero-hud__dot";
    if (!ship.alive) {
      hudStatus.textContent = `RESPAWNING ${Math.max(0, ship.respawnTimer).toFixed(1)}s`;
      hudStatus.classList.add("is-respawn");
      hudStatusDot.classList.add("is-respawn");
    } else if (!pointerInside) {
      hudStatus.textContent = "AUTOPILOT";
      hudStatus.classList.add("is-autopilot");
      hudStatusDot.classList.add("is-autopilot");
    } else if (ship.shieldTimer > 0) {
      hudStatus.textContent = "SHIELD";
      hudStatus.classList.add("is-shield");
      hudStatusDot.classList.add("is-shield");
    } else {
      hudStatus.textContent = "ACTIVE";
    }
  }

  function syncTouchButtonVisibility() {
    if (!btnTouchPlay) return;
    btnTouchPlay.hidden = !(coarsePointerQuery.matches || touchButtonForced);
  }

  function setTouchPlay(active) {
    touchPlayActive = Boolean(active);
    arenaEl.classList.toggle("hero-arena--touch-play", touchPlayActive);
    if (btnTouchPlay) {
      btnTouchPlay.textContent = touchPlayActive ? "DONE" : "PLAY";
      btnTouchPlay.setAttribute("aria-pressed", String(touchPlayActive));
      btnTouchPlay.classList.toggle("is-playing", touchPlayActive);
    }
    if (touchPlayActive) {
      touchButtonForced = true;
      syncTouchButtonVisibility();
      if (soundEnabled) ensureAudio();
      pointerInside = true;
      cursorX = Math.max(20, Math.min(w - 20, ship.x + Math.cos(ship.angle) * 140));
      cursorY = Math.max(20, Math.min(h - 20, ship.y + Math.sin(ship.angle) * 140));
    } else {
      pointerInside = false;
      pointerDown = false;
    }
    updateHud();
  }

  function onTouchPlayToggle(e) {
    e.stopPropagation();
    setTouchPlay(!touchPlayActive);
  }

  function onCoarsePointerChange() {
    syncTouchButtonVisibility();
  }

  function onSoundToggle(e) {
    e.stopPropagation();
    soundEnabled = !soundEnabled;
    if (onSoundChange) onSoundChange(soundEnabled);
    if (soundEnabled) ensureAudio();
    updateSoundButton();
  }

  function onPointerEnter(e) {
    if (e.pointerType === "touch") {
      touchButtonForced = true;
      syncTouchButtonVisibility();
      if (!touchPlayActive) return;
    }
    pointerInside = true;
    if (soundEnabled) ensureAudio();
    updateHud();
  }

  function onPointerMove(e) {
    if (e.pointerType === "touch") {
      touchButtonForced = true;
      syncTouchButtonVisibility();
      if (!touchPlayActive) return;
    }
    const r = arenaEl.getBoundingClientRect();
    cursorX = e.clientX - r.left;
    cursorY = e.clientY - r.top;
    if (!pointerInside) {
      pointerInside = true;
      if (soundEnabled) ensureAudio();
    }
  }

  function onPointerLeave(e) {
    if (e.pointerType === "touch") {
      // Keep touch play active until user taps DONE or taps outside
      if (!touchPlayActive) return;
      pointerDown = false;
      return;
    }
    if (touchPlayActive) {
      pointerDown = false;
      return;
    }
    pointerInside = false;
    pointerDown = false;
    spaceDown = false;
    updateHud();
  }

  function onPointerDown(e) {
    if (e.target.closest("button, a")) return;
    if (e.pointerType === "touch") {
      touchButtonForced = true;
      syncTouchButtonVisibility();
      if (!touchPlayActive) return;
    } else if (e.pointerType === "mouse" && e.button !== 0) {
      return;
    }
    const r = arenaEl.getBoundingClientRect();
    cursorX = e.clientX - r.left;
    cursorY = e.clientY - r.top;
    if (soundEnabled) ensureAudio();
    pointerInside = true;
    pointerDown = true;
    fireBullet(true);
  }

  function onDocPointerDown(e) {
    if (touchPlayActive && !arenaEl.contains(e.target)) {
      setTouchPlay(false);
    }
  }

  function onPointerUp() {
    pointerDown = false;
  }

  function onPointerCancel() {
    pointerDown = false;
  }

  function onKeyDown(e) {
    if (e.key === "Escape" && touchPlayActive) {
      setTouchPlay(false);
      return;
    }
    if (e.code === "Space" && pointerInside && arenaVisible) {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A") return;
      e.preventDefault();
      if (soundEnabled) ensureAudio();
      spaceDown = true;
      fireBullet(true);
    }
  }

  function onKeyUp(e) {
    if (e.code === "Space") spaceDown = false;
  }

  function onVisibility() {
    if (!document.hidden && arenaVisible && rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  syncTouchButtonVisibility();
  if (btnTouchPlay) btnTouchPlay.addEventListener("click", onTouchPlayToggle);
  if (btnSound) btnSound.addEventListener("click", onSoundToggle);
  coarsePointerQuery.addEventListener("change", onCoarsePointerChange);
  arenaEl.addEventListener("pointerenter", onPointerEnter);
  arenaEl.addEventListener("pointermove", onPointerMove);
  arenaEl.addEventListener("pointerleave", onPointerLeave);
  arenaEl.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("pointerdown", onDocPointerDown);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  document.addEventListener("visibilitychange", onVisibility);

  function tick(now) {
    if (document.hidden) {
      rafId = null;
      return;
    }

    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const step = dt * 60;

    // Smooth master volume lerping on arena enter/leave + visibility
    const targetMasterVol =
      soundEnabled && pointerInside && arenaVisible && !document.hidden ? 1.0 : 0.0;
    const volRate = targetMasterVol > currentMasterVol ? 3.8 : 2.8;
    currentMasterVol += (targetMasterVol - currentMasterVol) * Math.min(1, dt * volRate);
    if (targetMasterVol === 0 && currentMasterVol < 0.002) {
      currentMasterVol = 0;
    }
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(currentMasterVol, audioCtx.currentTime, 0.03);
      if (currentMasterVol > 0.002 || targetMasterVol > 0) {
        runSequencer();
      }
    }

    // Pause animation loop once scrolled off-screen and audio fade finishes
    if (!arenaVisible && currentMasterVol === 0) {
      rafId = null;
      return;
    }

    // 1. Update ship (forward-only steering + 2x standoff aim zone + silky-smooth AI)
    if (ship.alive) {
      ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);
      ship.aiFireCooldown = Math.max(0, ship.aiFireCooldown - dt);
      ship.shieldTimer = Math.max(0, ship.shieldTimer - dt);

      let desiredAngle = ship.angle;
      let targetForwardSpeed = 0;

      if (pointerInside) {
        aiEvading = false;
        aiEvadeHold = 0;
        aiTarget = null;

        const dx = cursorX - ship.x;
        const dy = cursorY - ship.y;
        const dist = Math.hypot(dx, dy);

        if (dist > AIM_DEADZONE) {
          desiredAngle = Math.atan2(dy, dx);
        }

        const diff = normalizeAngle(desiredAngle - ship.angle);
        const maxTurn = 0.18 * step;
        const turnDelta = Math.max(-maxTurn, Math.min(maxTurn, diff * 0.24 * step));
        ship.angle = normalizeAngle(ship.angle + turnDelta);
        ship.angVel = turnDelta / Math.max(0.001, step);
        ship.bank += (Math.max(-0.65, Math.min(0.65, ship.angVel * 5.2)) - ship.bank) * 0.18;

        if (dist > STANDOFF_RADIUS) {
          const rawSpeed = Math.min(8.2, (dist - STANDOFF_RADIUS) * 0.08);
          const alignment = 0.12 + 0.88 * Math.max(0, Math.cos(diff));
          targetForwardSpeed = rawSpeed * alignment;
        } else {
          targetForwardSpeed = 0;
        }

        if (pointerDown || spaceDown) {
          fireBullet(true);
        }
      } else {
        aiOrbitTimer -= dt;
        aiTargetTimer = Math.max(0, aiTargetTimer - dt);
        aiEvadeHold = Math.max(0, aiEvadeHold - dt);

        if (aiOrbitTimer <= 0) {
          aiOrbitDir = -aiOrbitDir;
          aiOrbitTimer = 3.5 + Math.random() * 2.5;
        }

        let minRockDist = Infinity;
        let closestInBounds = null;
        let closestInBoundsDist = Infinity;
        let repX = 0;
        let repY = 0;

        for (let i = 0; i < asteroids.length; i++) {
          const a = asteroids[i];
          const ax = ship.x - a.x;
          const ay = ship.y - a.y;
          const d = Math.hypot(ax, ay);
          if (d < minRockDist) minRockDist = d;

          if (d < 180 && d > 1) {
            const weight = Math.pow((180 - d) / 180, 1.5);
            repX += (ax / d) * weight;
            repY += (ay / d) * weight;
          }

          const inBounds = a.x >= 0 && a.x <= w && a.y >= 0 && a.y <= h;
          if (inBounds && d < closestInBoundsDist) {
            closestInBoundsDist = d;
            closestInBounds = a;
          }
        }

        if (!aiEvading && minRockDist < 115) {
          aiEvading = true;
          aiEvadeHold = 0.55;
        } else if (aiEvading && minRockDist > 175 && aiEvadeHold <= 0) {
          aiEvading = false;
        }

        const targetValid =
          aiTarget &&
          asteroids.includes(aiTarget) &&
          aiTarget.x >= -10 &&
          aiTarget.x <= w + 10 &&
          aiTarget.y >= -10 &&
          aiTarget.y <= h + 10;

        if (!targetValid) {
          aiTarget = closestInBounds;
          aiTargetTimer = 1.6;
        } else if (closestInBounds && closestInBounds !== aiTarget && aiTargetTimer <= 0) {
          const curDist = Math.hypot(aiTarget.x - ship.x, aiTarget.y - ship.y);
          if (closestInBoundsDist < curDist * 0.65) {
            aiTarget = closestInBounds;
            aiTargetTimer = 1.6;
          }
        }

        let aimDiff = Math.PI;
        let lockedDist = Infinity;

        if (aiEvading) {
          let wallX = 0;
          let wallY = 0;
          const edgePad = 85;
          if (ship.x < edgePad) wallX += (edgePad - ship.x) / edgePad;
          if (ship.x > w - edgePad) wallX -= (ship.x - (w - edgePad)) / edgePad;
          if (ship.y < edgePad) wallY += (edgePad - ship.y) / edgePad;
          if (ship.y > h - edgePad) wallY -= (ship.y - (h - edgePad)) / edgePad;

          const biasX = (w * 0.66 - ship.x) / Math.max(200, w);
          const biasY = (h * 0.5 - ship.y) / Math.max(200, h);
          const steerX = repX * 2.2 + wallX * 1.8 + biasX * 0.7;
          const steerY = repY * 2.2 + wallY * 1.8 + biasY * 0.7;

          if (Math.hypot(steerX, steerY) > 0.05) {
            desiredAngle = Math.atan2(steerY, steerX);
          }
          const diff = normalizeAngle(desiredAngle - ship.angle);
          targetForwardSpeed = 4.6 * (0.3 + 0.7 * Math.max(0, Math.cos(diff)));
        } else if (aiTarget) {
          lockedDist = Math.hypot(aiTarget.x - ship.x, aiTarget.y - ship.y);
          const lead = Math.min(0.6, lockedDist / 650);
          const aimX = aiTarget.x + aiTarget.vx * lead * 60 * 0.4;
          const aimY = aiTarget.y + aiTarget.vy * lead * 60 * 0.4;
          desiredAngle = Math.atan2(aimY - ship.y, aimX - ship.x);
          aimDiff = normalizeAngle(desiredAngle - ship.angle);

          if (lockedDist > 260) {
            targetForwardSpeed = 3.8 * (0.2 + 0.8 * Math.max(0, Math.cos(aimDiff)));
          } else if (lockedDist < 150) {
            targetForwardSpeed = 2.0 * Math.max(0.25, Math.cos(aimDiff));
          } else {
            targetForwardSpeed = 1.4;
          }
        } else {
          const cx = w * 0.68;
          const cy = h * 0.5;
          desiredAngle = Math.atan2(cy - ship.y, cx - ship.x) + aiOrbitDir * 0.65;
          targetForwardSpeed = 2.2;
        }

        const diff = normalizeAngle(desiredAngle - ship.angle);
        const angAccel = diff * 0.14 - ship.angVel * 0.34;
        ship.angVel = Math.max(-0.095, Math.min(0.095, ship.angVel + angAccel * step));
        ship.angle = normalizeAngle(ship.angle + ship.angVel * step);
        ship.bank += (Math.max(-0.55, Math.min(0.55, ship.angVel * 5.0)) - ship.bank) * 0.16;

        if (!aiEvading && aiTarget && Math.abs(aimDiff) < 0.16 && lockedDist < 460) {
          fireBullet(false);
        }
      }

      ship.speed = Math.max(0, ship.speed + (targetForwardSpeed - ship.speed) * Math.min(1, 0.16 * step));
      ship.vx = Math.cos(ship.angle) * ship.speed;
      ship.vy = Math.sin(ship.angle) * ship.speed;
      ship.x = Math.max(20, Math.min(w - 20, ship.x + ship.vx * step));
      ship.y = Math.max(20, Math.min(h - 20, ship.y + ship.vy * step));
      ship.thrustPower = Math.min(1, ship.speed / 4.8);
    } else {
      ship.respawnTimer -= dt;
      if (ship.respawnTimer <= 0) {
        ship.alive = true;
        ship.shieldTimer = 1.5;
        ship.speed = 0;
        ship.angVel = 0;
        ship.vx = 0;
        ship.vy = 0;
        aiEvading = false;
        aiTarget = null;
        if (pointerInside) {
          ship.x = Math.max(40, Math.min(w - 40, cursorX));
          ship.y = Math.max(40, Math.min(h - 40, cursorY));
        } else {
          ship.x = w * 0.68;
          ship.y = h * 0.5;
        }
        asteroids.forEach((a) => {
          const dx = a.x - ship.x;
          const dy = a.y - ship.y;
          const d = Math.hypot(dx, dy);
          if (d < 120) {
            const nx = d > 1 ? dx / d : 1;
            const ny = d > 1 ? dy / d : 0;
            a.x = ship.x + nx * 125;
            a.y = ship.y + ny * 125;
          }
        });
        shockwaves.push({ x: ship.x, y: ship.y, r: 8, maxR: 52, alpha: 0.9, color: "#6eb8ff" });
        playRespawn();
      }
    }

    // 2. Update bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * step;
      b.y += b.vy * step;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > w + 20 || b.y < -20 || b.y > h + 20) {
        bullets.splice(i, 1);
      }
    }

    // 3. Update asteroids & replenish
    const margin = 44;
    asteroids.forEach((a) => {
      a.x += a.vx * step;
      a.y += a.vy * step;
      a.rx += a.vrx * step;
      a.ry += a.vry * step;
      a.rz += a.vrz * step;
      if (a.x < -margin) a.x = w + margin;
      if (a.x > w + margin) a.x = -margin;
      if (a.y < -margin) a.y = h + margin;
      if (a.y > h + margin) a.y = -margin;
    });

    if (asteroids.length < 7) {
      spawnDelay -= dt;
      if (spawnDelay <= 0) {
        spawnEdgeAsteroid(Math.random() < 0.72 ? "large" : "small");
        spawnDelay = 1.2;
      }
    }

    // 4. Bullet vs Asteroid collisions
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];
      let hit = false;
      for (let ai = asteroids.length - 1; ai >= 0; ai--) {
        const a = asteroids[ai];
        if (Math.hypot(b.x - a.x, b.y - a.y) < a.radius + 4) {
          hit = true;
          asteroids.splice(ai, 1);
          if (a.size === "large") {
            if (b.fromPlayer) score += 10;
            spawnExplosion(a.x, a.y, 12, "#6eb8ff", "#7c5cff", 3.2, 48);
            playAsteroidHit(true);
            asteroids.push(makeAsteroid(a.x + 10, a.y - 6, "small"));
            asteroids.push(makeAsteroid(a.x - 10, a.y + 6, "small"));
          } else {
            if (b.fromPlayer) score += 20;
            spawnExplosion(a.x, a.y, 9, "#bae6fd", "#a78bfa", 2.8, 34);
            playAsteroidHit(false);
          }
          break;
        }
      }
      if (hit) bullets.splice(bi, 1);
    }

    // 5. Ship vs Asteroid collisions (explosion + 2s respawn)
    if (ship.alive && ship.shieldTimer <= 0) {
      for (let ai = asteroids.length - 1; ai >= 0; ai--) {
        const a = asteroids[ai];
        if (Math.hypot(ship.x - a.x, ship.y - a.y) < ship.radius + a.radius * 0.82) {
          ship.alive = false;
          ship.respawnTimer = 2.0;
          ship.speed = 0;
          spawnExplosion(ship.x, ship.y, 20, "#6eb8ff", "#f87171", 4.6, 76);
          playShipExplosion();
          break;
        }
      }
    }

    // 6. Update debris & shockwaves
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.x += d.vx * step;
      d.y += d.vy * step;
      d.vx *= 0.98;
      d.vy *= 0.98;
      d.rot += d.vrot * step;
      d.life -= dt;
      if (d.life <= 0) debris.splice(i, 1);
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.r += (s.maxR - s.r) * 0.14 * step + 0.6 * step;
      s.alpha -= dt * 1.45;
      if (s.alpha <= 0) shockwaves.splice(i, 1);
    }

    // --- DRAW ---
    ctx.clearRect(0, 0, w, h);

    if (ship.alive && pointerInside && Math.hypot(cursorX - ship.x, cursorY - ship.y) > 36) {
      const nx = ship.x + Math.cos(ship.angle) * 19;
      const ny = ship.y + Math.sin(ship.angle) * 19;
      ctx.strokeStyle = "rgba(110, 184, 255, 0.22)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(cursorX, cursorY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3D wireframe icosphere asteroids
    asteroids.forEach((a) => {
      const pts = a.verts.map((v) => {
        const r = rotate3D(v, a.rx, a.ry, a.rz);
        const persp = 3.2 / (3.2 - r[2] * 0.8);
        return [a.x + r[0] * a.radius * persp, a.y + r[1] * a.radius * persp, r[2]];
      });

      ctx.lineWidth = a.size === "large" ? 1.25 : 1.05;
      BASE_EDGES.forEach(([i, j]) => {
        const depth = (pts[i][2] + pts[j][2]) * 0.5;
        const alpha = Math.max(0.18, Math.min(0.88, 0.48 + depth * 0.42));
        ctx.strokeStyle =
          depth >= 0
            ? `rgba(110, 184, 255, ${alpha})`
            : `rgba(124, 92, 255, ${alpha * 0.72})`;
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.lineTo(pts[j][0], pts[j][1]);
        ctx.stroke();
      });

      pts.forEach(([px, py, pz]) => {
        if (pz > 0.1) {
          ctx.fillStyle = "rgba(186, 230, 253, 0.72)";
          ctx.beginPath();
          ctx.arc(px, py, a.size === "large" ? 1.7 : 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    });

    // Line-art bullets
    bullets.forEach((b) => {
      const tx = b.x - Math.cos(b.angle) * 14;
      const ty = b.y - Math.sin(b.angle) * 14;
      ctx.strokeStyle = "rgba(186, 230, 253, 0.95)";
      ctx.lineWidth = 2.1;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = "rgba(110, 184, 255, 0.45)";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });

    // Shockwaves
    shockwaves.forEach((s) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.alpha);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // Debris line segments
    debris.forEach((d) => {
      const alpha = Math.max(0, d.life / d.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = 1.5;
      const hx = Math.cos(d.rot) * d.len * 0.5;
      const hy = Math.sin(d.rot) * d.len * 0.5;
      ctx.beginPath();
      ctx.moveTo(d.x - hx, d.y - hy);
      ctx.lineTo(d.x + hx, d.y + hy);
      ctx.stroke();
      ctx.restore();
    });

    // Ship or respawn reticle
    if (ship.alive) {
      const glow = ctx.createRadialGradient(ship.x, ship.y, 2, ship.x, ship.y, 34);
      glow.addColorStop(0, "rgba(110, 184, 255, 0.25)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 34, 0, Math.PI * 2);
      ctx.fill();

      const sPts = SHIP_VERTS.map((v) => {
        const r = rotate3D(v, ship.bank, 0.14, ship.angle);
        const persp = 140 / (140 - r[2]);
        return [ship.x + r[0] * persp, ship.y + r[1] * persp, r[2]];
      });

      ctx.lineWidth = 1.65;
      ctx.lineJoin = "round";
      SHIP_EDGES.forEach(([i, j], idx) => {
        ctx.strokeStyle = idx < 4 ? "#e0f2fe" : idx < 10 ? "#6eb8ff" : "#a78bfa";
        ctx.beginPath();
        ctx.moveTo(sPts[i][0], sPts[i][1]);
        ctx.lineTo(sPts[j][0], sPts[j][1]);
        ctx.stroke();
      });

      if (ship.thrustPower > 0.15) {
        const flameLen = 10 + ship.thrustPower * 14 + Math.random() * 8;
        const bx = ship.x - Math.cos(ship.angle) * 9;
        const by = ship.y - Math.sin(ship.angle) * 9;
        const lx = bx + Math.cos(ship.angle + Math.PI / 2) * 3.8;
        const ly = by + Math.sin(ship.angle + Math.PI / 2) * 3.8;
        const rx = bx - Math.cos(ship.angle + Math.PI / 2) * 3.8;
        const ry = by - Math.sin(ship.angle + Math.PI / 2) * 3.8;
        const tipX = ship.x - Math.cos(ship.angle) * (9 + flameLen);
        const tipY = ship.y - Math.sin(ship.angle) * (9 + flameLen);

        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(rx, ry);
        ctx.stroke();
      }

      if (ship.shieldTimer > 0) {
        ctx.save();
        ctx.globalAlpha = 0.35 + Math.sin(now * 0.018) * 0.25;
        ctx.strokeStyle = "#a78bfa";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2 + now * 0.002;
          const px = ship.x + Math.cos(ang) * 26;
          const py = ship.y + Math.sin(ang) * 26;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const rx = pointerInside ? Math.max(40, Math.min(w - 40, cursorX)) : w * 0.68;
      const ry = pointerInside ? Math.max(40, Math.min(h - 40, cursorY)) : h * 0.5;
      const prog = 1 - Math.max(0, ship.respawnTimer / 2.0);
      ctx.strokeStyle = "rgba(110, 184, 255, 0.45)";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(rx, ry, 28 - prog * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 20, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.stroke();
    }

    updateHud();
    rafId = requestAnimationFrame(tick);
  }

  updateHud();
  rafId = requestAnimationFrame(tick);

  return {
    destroy() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      arenaEl.classList.remove("hero-arena--touch-play");
      if (btnTouchPlay) {
        btnTouchPlay.removeEventListener("click", onTouchPlayToggle);
        btnTouchPlay.hidden = true;
        btnTouchPlay.textContent = "PLAY";
        btnTouchPlay.setAttribute("aria-pressed", "false");
        btnTouchPlay.classList.remove("is-playing");
      }
      if (btnSound) btnSound.removeEventListener("click", onSoundToggle);
      coarsePointerQuery.removeEventListener("change", onCoarsePointerChange);
      arenaEl.removeEventListener("pointerenter", onPointerEnter);
      arenaEl.removeEventListener("pointermove", onPointerMove);
      arenaEl.removeEventListener("pointerleave", onPointerLeave);
      arenaEl.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerdown", onDocPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.clearRect(0, 0, w, h);
      if (audioCtx && typeof audioCtx.close === "function") {
        audioCtx.close().catch(() => {});
        audioCtx = null;
        masterGain = null;
        musicGain = null;
        sfxGain = null;
        arpDelay = null;
        arpWetGain = null;
      }
    }
  };
}
