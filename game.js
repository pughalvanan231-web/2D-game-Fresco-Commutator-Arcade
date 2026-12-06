"use strict";

/**
 * G1168: Fresco Commutator — Renaissance Dome Arcade
 * States: MENU | PLAYING | PAUSED | LEVEL_COMPLETE | GAME_OVER
 * Level 1: Dome Scaffold (Beginner) — 3 switches, 1 rotor, calm beam
 * Level 2: Vaulted Finale (Advanced) — 4 switches, 2 rotors, active plaster & tilting beam
 */

const CONFIG = {
  WIDTH: 960,
  HEIGHT: 560,
  BEAM_Y: 455,
  BEAM_HALF_W: 150,
  STORAGE_KEY: "fresco_commutator_best_v1",
};

const GAME_STATES = {
  MENU: "MENU",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  LEVEL_COMPLETE: "LEVEL_COMPLETE",
  GAME_OVER: "GAME_OVER",
};

const LEVELS = [
  {
    id: 1,
    name: "Dome Scaffold (Beginner)",
    timeLimit: 45,
    plasterRate: 1.4,
    beamTorque: 0.18,
    hasPlasterBlocks: false,
    switches: [
      { id: "S1", x: 200, y: 170, on: true, blocked: false, rotorIndex: 0 },
      { id: "S2", x: 200, y: 265, on: true, blocked: false, rotorIndex: 0 },
      { id: "S3", x: 200, y: 360, on: false, blocked: false, rotorIndex: 0 },
    ],
    rotors: [{ id: "RT-1", x: 690, y: 250, radius: 58, angle: 0, speed: 0 }],
  },
  {
    id: 2,
    name: "Vaulted Finale (Advanced)",
    timeLimit: 60,
    plasterRate: 2.1,
    beamTorque: 0.42,
    hasPlasterBlocks: true,
    switches: [
      { id: "S1", x: 185, y: 135, on: true, blocked: false, rotorIndex: 0 },
      { id: "S2", x: 185, y: 225, on: false, blocked: false, rotorIndex: 0 },
      { id: "S3", x: 185, y: 315, on: true, blocked: false, rotorIndex: 1 },
      { id: "S4", x: 185, y: 405, on: false, blocked: false, rotorIndex: 1 },
    ],
    rotors: [
      { id: "RT-1", x: 670, y: 175, radius: 52, angle: 0, speed: 0 },
      { id: "RT-2", x: 670, y: 335, radius: 52, angle: 0, speed: 0 },
    ],
  },
];

const hasDOM = typeof document !== "undefined";
const canvas = hasDOM ? document.getElementById("gameCanvas") : null;
const ctx = canvas ? canvas.getContext("2d") : null;

const ui = hasDOM
  ? {
      levelBadge: document.getElementById("levelBadge"),
      levelSubtitle: document.getElementById("levelSubtitle"),
      currentFill: document.getElementById("currentFill"),
      hudCurrent: document.getElementById("hudCurrent"),
      plasterFill: document.getElementById("plasterFill"),
      hudPlaster: document.getElementById("hudPlaster"),
      hudCrystal: document.getElementById("hudCrystal"),
      hudScore: document.getElementById("hudScore"),
      hudBest: document.getElementById("hudBest"),
      hudTimer: document.getElementById("hudTimer"),
      hudCombo: document.getElementById("hudCombo"),
      soundBtn: document.getElementById("soundBtn"),
      pauseBtn: document.getElementById("pauseBtn"),
      levelsBtn: document.getElementById("levelsBtn"),
      restartBtn: document.getElementById("restartBtn"),
      menuOverlay: document.getElementById("menuOverlay"),
      playBtn: document.getElementById("playBtn"),
      menuLevelsBtn: document.getElementById("menuLevelsBtn"),
      levelSelectOverlay: document.getElementById("levelSelectOverlay"),
      selectLvl1Btn: document.getElementById("selectLvl1Btn"),
      selectLvl2Btn: document.getElementById("selectLvl2Btn"),
      closeLevelsBtn: document.getElementById("closeLevelsBtn"),
      pauseOverlay: document.getElementById("pauseOverlay"),
      resumeBtn: document.getElementById("resumeBtn"),
      pauseRestartBtn: document.getElementById("pauseRestartBtn"),
      pauseMenuBtn: document.getElementById("pauseMenuBtn"),
      resultOverlay: document.getElementById("resultOverlay"),
      resultCard: document.getElementById("resultCard"),
      resultTitle: document.getElementById("resultTitle"),
      resultBody: document.getElementById("resultBody"),
      nextLevelBtn: document.getElementById("nextLevelBtn"),
      retryBtn: document.getElementById("retryBtn"),
      resultMenuBtn: document.getElementById("resultMenuBtn"),
    }
  : null;

const audio = {
  ctx: null,
  enabled: true,
  ensure() {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  play(freq, dur, type = "triangle", gainVal = 0.06) {
    const ac = this.ensure();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur);
  },
  sfx(kind) {
    if (!this.enabled) return;
    if (kind === "flip") this.play(520, 0.06, "triangle", 0.06);
    else if (kind === "lose") this.play(140, 0.28, "sawtooth", 0.1);
    else if (kind === "win") {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.play(f, 0.15, "triangle", 0.07), i * 80));
    }
  },
  toggle() {
    this.enabled = !this.enabled;
    if (hasDOM && ui.soundBtn) ui.soundBtn.textContent = this.enabled ? "Sound: ON" : "Sound: OFF";
  },
};

const input = { left: false, right: false };
let bestScore = loadBestScore();
let state = null;
let lastTime = 0;

function loadBestScore() {
  try {
    if (typeof localStorage === "undefined") return 0;
    return Number(localStorage.getItem(CONFIG.STORAGE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  if (score <= bestScore) return;
  bestScore = score;
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(CONFIG.STORAGE_KEY, String(bestScore));
  } catch {
    // Ignore storage errors
  }
}

function createLevelState(levelIndex, gameState = GAME_STATES.PLAYING) {
  const idx = Math.max(0, Math.min(LEVELS.length - 1, levelIndex));
  const spec = LEVELS[idx];
  return {
    gameState,
    levelIndex: idx,
    levelId: spec.id,
    levelName: spec.name,
    timeLeft: spec.timeLimit,
    current: 100,
    plaster: 0,
    score: 0,
    combo: 1,
    comboTimer: 0,
    elapsed: 0,
    plasterBlockTimer: 5.5,
    beamAngle: 0,
    crystalX: 0, // relative to beam center (-BEAM_HALF_W .. +BEAM_HALF_W)
    crystalVx: 0,
    switches: spec.switches.map((s) => ({ ...s })),
    rotors: spec.rotors.map((r) => ({ ...r })),
  };
}

function hideAllOverlays() {
  if (!hasDOM) return;
  ui.menuOverlay.classList.add("hidden");
  ui.levelSelectOverlay.classList.add("hidden");
  ui.pauseOverlay.classList.add("hidden");
  ui.resultOverlay.classList.add("hidden");
}

function startLevel(levelIndex) {
  state = createLevelState(levelIndex, GAME_STATES.PLAYING);
  hideAllOverlays();
  updateHUD();
}

function restartLevel() {
  startLevel(state ? state.levelIndex : 0);
}

function pauseGame() {
  if (!state || state.gameState !== GAME_STATES.PLAYING) return;
  state.gameState = GAME_STATES.PAUSED;
  if (hasDOM) ui.pauseOverlay.classList.remove("hidden");
  updateHUD();
}

function resumeGame() {
  if (!state || state.gameState !== GAME_STATES.PAUSED) return;
  state.gameState = GAME_STATES.PLAYING;
  if (hasDOM) ui.pauseOverlay.classList.add("hidden");
  updateHUD();
}

function togglePause() {
  if (!state) return;
  if (state.gameState === GAME_STATES.PLAYING) pauseGame();
  else if (state.gameState === GAME_STATES.PAUSED) resumeGame();
}

function showMainMenu() {
  if (!state) state = createLevelState(0, GAME_STATES.MENU);
  else state.gameState = GAME_STATES.MENU;
  hideAllOverlays();
  if (hasDOM) ui.menuOverlay.classList.remove("hidden");
  updateHUD();
}

function flipSwitch(idx) {
  if (!state || state.gameState !== GAME_STATES.PLAYING) return;
  const sw = state.switches[idx];
  if (!sw) return;
  sw.on = !sw.on;
  if (sw.blocked && sw.on) sw.blocked = false;
  audio.sfx("flip");
  updateHUD();
}

function triggerEnd(won, reason) {
  if (!state) return;
  state.gameState = won ? GAME_STATES.LEVEL_COMPLETE : GAME_STATES.GAME_OVER;
  saveBestScore(state.score);
  audio.sfx(won ? "win" : "lose");
  if (!hasDOM) return;
  ui.resultOverlay.classList.remove("hidden");
  ui.resultCard.classList.toggle("lose", !won);
  if (won) {
    const hasNext = state.levelIndex < LEVELS.length - 1;
    ui.resultTitle.textContent = hasNext ? `LEVEL ${state.levelId} COMPLETE!` : "MASTER COMMUTATOR!";
    ui.resultBody.textContent = `${reason} Score: ${state.score} | Best: ${bestScore}`;
    ui.nextLevelBtn.classList.toggle("hidden", !hasNext);
  } else {
    ui.resultTitle.textContent = "CIRCUIT FAILURE";
    ui.resultBody.textContent = `${reason} Final Score: ${state.score}`;
    ui.nextLevelBtn.classList.add("hidden");
  }
  updateHUD();
}

function update(dt) {
  if (!state || state.gameState !== GAME_STATES.PLAYING) return;
  const spec = LEVELS[state.levelIndex];
  state.elapsed += dt;
  state.timeLeft = Math.max(0, state.timeLeft - dt);

  if (state.timeLeft <= 0) {
    state.score += Math.round(state.current * 5);
    triggerEnd(true, "Direct current held steady across the dome!");
    return;
  }

  // Drying lime plaster
  state.plaster = Math.min(100, state.plaster + spec.plasterRate * dt);
  if (state.plaster >= 100) {
    triggerEnd(false, "Lime plaster dried before the circuit run finished!");
    return;
  }

  if (spec.hasPlasterBlocks) {
    state.plasterBlockTimer -= dt;
    if (state.plasterBlockTimer <= 0) {
      state.plasterBlockTimer = 5.5;
      const activeSw = state.switches.filter((s) => s.on && !s.blocked);
      if (activeSw.length > 0) {
        const pick = activeSw[Math.floor(Math.random() * activeSw.length)];
        pick.blocked = true;
        pick.on = false;
      }
    }
  }

  // Circuit flow & rotors
  let activeRotors = 0;
  state.rotors.forEach((r, rIdx) => {
    const hasPower = state.switches.some((s) => s.rotorIndex === rIdx && s.on && !s.blocked);
    r.speed = hasPower ? 2.6 : 0;
    r.angle += r.speed * dt;
    if (hasPower) activeRotors += 1;
  });

  if (activeRotors === state.rotors.length) {
    state.current = Math.min(100, state.current + 12 * dt);
    state.comboTimer += dt;
    if (state.comboTimer >= 5) {
      state.comboTimer = 0;
      state.combo = Math.min(5, state.combo + 1);
    }
    state.score += Math.round(dt * 30 * state.combo);
  } else {
    state.current = Math.max(0, state.current - 18 * dt);
    state.combo = 1;
    state.comboTimer = 0;
  }

  if (state.current <= 0) {
    triggerEnd(false, "Direct current dropped to 0%!");
    return;
  }

  // Tilting beam & crystal physics
  const tiltInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const ambientTorque = Math.sin(state.elapsed * 1.6) * spec.beamTorque;
  state.beamAngle = Math.max(-0.35, Math.min(0.35, state.beamAngle + (tiltInput * 0.9 + ambientTorque) * dt));
  state.crystalVx += Math.sin(state.beamAngle) * 340 * dt;
  state.crystalVx *= 0.96;
  state.crystalX += state.crystalVx * dt;

  if (Math.abs(state.crystalX) > CONFIG.BEAM_HALF_W) {
    triggerEnd(false, "The fragile crystal slipped off the tilting beam!");
  }
}

function formatTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function updateHUD() {
  if (!hasDOM || !state) return;
  ui.levelBadge.textContent = `LVL ${state.levelId} / ${LEVELS.length}`;
  ui.levelSubtitle.textContent = state.levelName;
  ui.currentFill.style.width = `${Math.round(state.current)}%`;
  ui.hudCurrent.textContent = `${Math.round(state.current)}%`;
  ui.plasterFill.style.width = `${Math.round(state.plaster)}%`;
  ui.hudPlaster.textContent = `${Math.round(state.plaster)}%`;
  ui.hudCrystal.textContent = Math.abs(state.crystalX) < 45 ? "CENTER" : state.crystalX < 0 ? "LEFT" : "RIGHT";
  ui.hudScore.textContent = `${state.score}`;
  ui.hudBest.textContent = `${Math.max(bestScore, state.score)}`;
  ui.hudTimer.textContent = formatTime(state.timeLeft);
  ui.hudCombo.textContent = `x${state.combo}`;
  ui.pauseBtn.textContent = state.gameState === GAME_STATES.PAUSED ? "Resume" : "Pause";
}

function render() {
  if (!ctx || !state) return;
  ctx.clearRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  // Renaissance dome background
  ctx.fillStyle = "#211914";
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.strokeStyle = "rgba(234, 179, 8, 0.2)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(480, 320, 290, Math.PI, 0);
  ctx.stroke();

  // Circuit wires from switches to rotors
  state.switches.forEach((sw) => {
    const r = state.rotors[sw.rotorIndex];
    ctx.strokeStyle = sw.on && !sw.blocked ? "#eab308" : "#44403c";
    ctx.lineWidth = sw.on && !sw.blocked ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(sw.x + 26, sw.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();
  });

  // Mosaic switches
  state.switches.forEach((sw, idx) => {
    ctx.fillStyle = sw.blocked ? "#7f1d1d" : sw.on ? "#1d4ed8" : "#292524";
    ctx.strokeStyle = sw.on ? "#fde047" : "#a8a29e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(sw.x - 26, sw.y - 22, 52, 44, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fef3c7";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sw.blocked ? "DRY" : `${idx + 1}:${sw.on ? "ON" : "OFF"}`, sw.x, sw.y + 4);
    ctx.textAlign = "left";
  });

  // Spinning rotors
  for (const r of state.rotors) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    ctx.fillStyle = r.speed > 0 ? "rgba(234, 179, 8, 0.25)" : "rgba(68, 64, 60, 0.35)";
    ctx.strokeStyle = r.speed > 0 ? "#eab308" : "#78716c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r.radius - 6, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Tilting beam & crystal payload
  ctx.save();
  ctx.translate(480, CONFIG.BEAM_Y);
  ctx.rotate(state.beamAngle);
  ctx.fillStyle = "#78350f";
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 2.5;
  ctx.fillRect(-CONFIG.BEAM_HALF_W, -6, CONFIG.BEAM_HALF_W * 2, 12);
  ctx.strokeRect(-CONFIG.BEAM_HALF_W, -6, CONFIG.BEAM_HALF_W * 2, 12);

  // Crystal
  ctx.fillStyle = "#38bdf8";
  ctx.strokeStyle = "#e0f2fe";
  ctx.beginPath();
  ctx.moveTo(state.crystalX, -28);
  ctx.lineTo(state.crystalX + 12, -12);
  ctx.lineTo(state.crystalX, 0);
  ctx.lineTo(state.crystalX - 12, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function gameLoop(ts) {
  if (!lastTime) lastTime = ts;
  const dt = Math.min(0.05, (ts - lastTime) / 1000);
  lastTime = ts;
  update(dt);
  updateHUD();
  render();
  if (typeof requestAnimationFrame !== "undefined") requestAnimationFrame(gameLoop);
}

if (hasDOM) {
  canvas.addEventListener("click", (evt) => {
    if (!state) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((evt.clientX - rect.left) / rect.width) * CONFIG.WIDTH;
    const y = ((evt.clientY - rect.top) / rect.height) * CONFIG.HEIGHT;
    const idx = state.switches.findIndex((s) => Math.abs(s.x - x) <= 30 && Math.abs(s.y - y) <= 26);
    if (idx !== -1) flipSwitch(idx);
  });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "1") flipSwitch(0);
    if (k === "2") flipSwitch(1);
    if (k === "3") flipSwitch(2);
    if (k === "4") flipSwitch(3);
    if (k === "a" || e.key === "ArrowLeft") input.left = true;
    if (k === "d" || e.key === "ArrowRight") input.right = true;
    if (k === "p" || e.key === "Escape") togglePause();
  });

  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    if (k === "a" || e.key === "ArrowLeft") input.left = false;
    if (k === "d" || e.key === "ArrowRight") input.right = false;
  });

  ui.playBtn.addEventListener("click", () => startLevel(0));
  ui.menuLevelsBtn.addEventListener("click", () => {
    hideAllOverlays();
    ui.levelSelectOverlay.classList.remove("hidden");
  });
  ui.selectLvl1Btn.addEventListener("click", () => startLevel(0));
  ui.selectLvl2Btn.addEventListener("click", () => startLevel(1));
  ui.closeLevelsBtn.addEventListener("click", () => {
    ui.levelSelectOverlay.classList.add("hidden");
    if (state && state.gameState === GAME_STATES.MENU) ui.menuOverlay.classList.remove("hidden");
  });
  ui.levelsBtn.addEventListener("click", () => {
    if (state && state.gameState === GAME_STATES.PLAYING) state.gameState = GAME_STATES.PAUSED;
    hideAllOverlays();
    ui.levelSelectOverlay.classList.remove("hidden");
  });
  ui.soundBtn.addEventListener("click", () => audio.toggle());
  ui.pauseBtn.addEventListener("click", togglePause);
  ui.resumeBtn.addEventListener("click", resumeGame);
  ui.pauseRestartBtn.addEventListener("click", restartLevel);
  ui.pauseMenuBtn.addEventListener("click", showMainMenu);
  ui.restartBtn.addEventListener("click", restartLevel);
  ui.retryBtn.addEventListener("click", restartLevel);
  ui.resultMenuBtn.addEventListener("click", showMainMenu);
  ui.nextLevelBtn.addEventListener("click", () => {
    if (state && state.levelIndex < LEVELS.length - 1) startLevel(state.levelIndex + 1);
  });

  state = createLevelState(0, GAME_STATES.MENU);
  updateHUD();
  requestAnimationFrame(gameLoop);
} else {
  startLevel(0);
}

const FrescoAPI = {
  CONFIG,
  GAME_STATES,
  LEVELS,
  startLevel,
  restartLevel,
  pauseGame,
  resumeGame,
  togglePause,
  showMainMenu,
  flipSwitch,
  step: update,
  getState: () => state,
};

if (typeof window !== "undefined") window.FrescoCommutator = FrescoAPI;
if (typeof module !== "undefined" && module.exports) module.exports = FrescoAPI;
