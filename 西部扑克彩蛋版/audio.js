/**
 * Web Audio API 音效合成器
 * 无需外部音频文件，实时合成发牌声、筹码碰撞声、翻牌声与胜负提示音
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.unlocked = false;
    this.installUnlockHandlers();
  }

  /**
   * iOS Safari / 安卓 Chrome 的自动播放策略：
   * AudioContext 必须在真实用户手势中创建或 resume，且首次要真正播放过音频才解锁。
   * 这里在 document 的捕获阶段监听手势，抢在业务按钮的 click 之前完成解锁。
   */
  installUnlockHandlers() {
    if (typeof document === "undefined") return;

    const events = ["touchstart", "touchend", "pointerdown", "mousedown", "click", "keydown"];
    const handler = () => this.unlock();
    events.forEach((evt) =>
      document.addEventListener(evt, handler, { capture: true, passive: true })
    );

    // iOS 切后台 / 锁屏会挂起音频上下文，回到前台补一次恢复
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.ctx && this.ctx.state !== "running") {
        this.unlock();
      }
    });
  }

  /** 在用户手势中调用：创建 / 恢复 AudioContext，并播放一帧静音完成解锁 */
  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch (err) {
        return null;
      }
    }
    const ctx = this.ctx;

    if (ctx.state !== "running" && ctx.state !== "closed") {
      const p = ctx.resume();
      if (p && typeof p.then === "function") {
        p.then(() => this.primeSilence(ctx)).catch(() => {});
      }
    } else if (ctx.state === "running") {
      this.primeSilence(ctx);
    }
    return ctx;
  }

  /** iOS 必须真正播放过一段音频才算解锁，这里播 1 帧静音缓冲 */
  primeSilence(ctx) {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      if (typeof src.start === "function") src.start(0);
      else if (typeof src.noteOn === "function") src.noteOn(0);
    } catch (err) {
      /* 解锁失败则静默降级，不影响游戏逻辑 */
    }
  }

  ensureContext() {
    if (this.muted) return null;
    const ctx = this.unlock();
    if (!ctx) return null;
    if (ctx.state !== "running" && ctx.state !== "closed") {
      const p = ctx.resume();
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
    return ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    // 取消静音本身就是一次用户手势，顺手把上下文恢复起来
    if (!this.muted) this.unlock();
    return this.muted;
  }

  /** 在指定 AudioContext 时间点调度一次发牌滑行声 */
  playCardSlideAt(ctx, startTime) {
    const duration = 0.14;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1800, startTime);
    filter.frequency.exponentialRampToValueAtTime(900, startTime + duration);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.22, startTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(startTime);

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = "sine";
    thud.frequency.setValueAtTime(135, startTime + 0.07);
    thud.frequency.exponentialRampToValueAtTime(55, startTime + 0.13);
    thudGain.gain.setValueAtTime(0.08, startTime + 0.07);
    thudGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);

    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(startTime + 0.07);
    thud.stop(startTime + 0.15);
  }

  /** 发牌滑行声：带通滤波白噪声 + 轻柔落桌低频 */
  playCardSlide() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playCardSlideAt(ctx, ctx.currentTime);
  }

  /** 兼容德州扑克模块的发牌音效调用 */
  playCardDeal() {
    this.playCardSlide();
  }

  /** 按钮点击 / 过牌 / 弃牌轻响 */
  playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  /** 暗牌 3D 翻转声 */
  playCardFlip() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** 筹码碰撞声：陶瓷/粘土筹码清脆双音谐振 */
  playChip(pitchOffset = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = [2450 + pitchOffset, 3850 + pitchOffset * 1.2];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + 0.065);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.14 : 0.09, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  /** 洗牌声：连续轻快弹牌声 */
  playShuffle() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const base = ctx.currentTime;
    for (let i = 0; i < 7; i++) {
      this.playCardSlideAt(ctx, base + i * 0.048);
    }
  }

  /** 普通获胜提示音 */
  playWin() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99]; // C5 E5 G5
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  /** Blackjack 3:2 胜利音效 */
  playBlackjack() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /** 爆牌/输牌提示音 */
  playLose() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [246.94, 196.0]; // B3 -> G3
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.1, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }
}

window.SoundEngine = SoundEngine;