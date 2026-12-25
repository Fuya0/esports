(() => {
  "use strict";

  const RAD = Math.PI / 180;
  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
  const horizontalFovs = {
    valorant: 103,
    cs2: 2 * Math.atan((16 / 9) / (4 / 3)) / RAD
  };
  const targetRadii = {flick: 1.25, micro: 0.65, track: 1.45};

  function seededRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state += 0x6D2B79F5;
      let n = Math.imul(state ^ (state >>> 15), 1 | state);
      n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const i = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
  }

  function separation(aYaw, aPitch, bYaw, bPitch) {
    const halfPitch = Math.sin((bPitch - aPitch) * RAD / 2);
    const halfYaw = Math.sin((bYaw - aYaw) * RAD / 2);
    const h = halfPitch ** 2 + Math.cos(aPitch * RAD) * Math.cos(bPitch * RAD) * halfYaw ** 2;
    return 2 * Math.asin(Math.sqrt(clamp(h, 0, 1))) / RAD;
  }

  window.createTrainerCamera = function createTrainerCamera(canvas, options = {}) {
    const game = window.TrainerModel.games[options.game];
    const horizontalFov = horizontalFovs[options.game];
    const scenario = options.scenario || "flick";
    const radius = targetRadii[scenario];
    const factor = Number(options.factor ?? 1);
    const sens = Number(options.sens);
    if (!game || !horizontalFov || !radius || !Number.isFinite(sens * factor) || sens <= 0 || factor <= 0) {
      throw new Error("请检查游戏、灵敏度和训练场景。");
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("此浏览器无法绘制训练场。");

    // Hardware DPI is already reflected in the incoming count stream.
    const degreePerCount = game.yaw * sens * factor;
    const durationMs = (Number(options.duration) > 0 ? Number(options.duration) : 12) * 1000;
    const random = seededRandom(options.seed);
    const phase = random() * 2 * Math.PI;
    const direction = random() < 0.5 ? -1 : 1;
    const listeners = new AbortController();
    const listen = (element, name, callback, opts = {}) =>
      element.addEventListener(name, callback, {signal: listeners.signal, ...opts});
    const originalCursor = canvas.style.cursor;
    let state = "ready", requestVersion = 0, frameId = 0;
    let awaitingMotion = false, idleHint = 0;
    let width = 0, height = 0, focal = 1;
    let viewport = {x: 0, y: 0, width: 0, height: 0};
    let yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0, targetIndex = 0;
    let elapsed = 0, lastTime = 0, lastTick = -1000;
    let targetSince = 0, startYaw = 0, startPitch = 0, legPath = 0;
    let shots = 0, hits = 0, moves = 0, movementCounts = 0, onTargetMs = 0;
    let goodDirect = 0, goodPath = 0, errorIntegral = 0, lastShot = -1000, lastShotHit = false;
    const acquireTimes = [];
    let firstShots=0, shortShots=0, longShots=0, sampledTarget=-1;

    function movingTarget(ms) {
      const t = ms / 1000;
      return {
        yaw: direction * 10.5 * Math.cos(t * 0.92 + phase),
        pitch: 3.3 * Math.sin(t * 1.38 + phase + 0.5) + 0.8 * Math.cos(t * 2.1 + phase)
      };
    }

    function nextTarget() {
      if (scenario === "track") {
        const point = movingTarget(elapsed);
        targetYaw = point.yaw;
        targetPitch = point.pitch;
      } else if (scenario === "flick") {
        targetYaw = direction * (targetIndex % 2 ? -1 : 1) * (9 + 7 * random());
        targetPitch = 9 * (random() - 0.5);
      } else if (targetIndex === 0) {
        targetYaw = direction * 2.3;
        targetPitch = -0.7;
      } else {
        const angle = random() * 2 * Math.PI;
        const step = 2.4 + 1.8 * random();
        const dx = step * Math.cos(angle), dy = step * Math.sin(angle);
        targetYaw += Math.abs(targetYaw + dx) <= 10 ? dx : -dx;
        targetPitch += Math.abs(targetPitch + dy) <= 6 ? dy : -dy;
      }
      targetIndex++;
      targetSince = elapsed;
      startYaw = yaw;
      startPitch = pitch;
      legPath = 0;
    }

    // The viewport is a 16:9 camera in both portrait and landscape hosts.
    // Project world directions into the camera's right/down/forward basis.
    function project(worldYaw, worldPitch) {
      const delta = (worldYaw - yaw) * RAD, elevation = worldPitch * RAD;
      const horizontal = Math.cos(elevation), down = Math.sin(elevation);
      const forward = horizontal * Math.cos(delta);
      const cosPitch = Math.cos(pitch * RAD), sinPitch = Math.sin(pitch * RAD);
      const depth = forward * cosPitch + down * sinPitch;
      if (depth <= 0.03) return null;
      return {
        x: width / 2 + focal * horizontal * Math.sin(delta) / depth,
        y: height / 2 + focal * (down * cosPitch - forward * sinPitch) / depth,
        depth
      };
    }

    function projectedTarget() {
      const p = project(targetYaw, targetPitch);
      if (!p) return {x: null, y: null, r: 0, visible: false};
      const r = focal * Math.tan(radius * RAD) / p.depth;
      const visible = p.x + r >= viewport.x && p.x - r <= viewport.x + viewport.width &&
        p.y + r >= viewport.y && p.y - r <= viewport.y + viewport.height;
      return {x: p.x, y: p.y, r, visible};
    }

    function metrics() {
      return {
        firstShots, shortShots, longShots,
        scenario, factor, activeMs: Math.round(elapsed), hits, shots, moves,
        movementCounts, movementPx: movementCounts, onTargetMs,
        inputMode: moves || shots ? "locked" : "none", inputMapping: window.TrainerModel.inputMapping,
        medianAcquireMs: median(acquireTimes),
        pathEfficiency: scenario !== "track" && goodPath > 0 ? clamp(goodDirect / goodPath, 0, 1) : null,
        meanErrorRadii: scenario === "track" && moves && elapsed > 0 ? errorIntegral / elapsed : null
      };
    }

    function getState() {
      return {
        state, awaitingMotion, cursor: {x: width / 2, y: height / 2}, target: projectedTarget(),
        yawDeg: yaw, pitchDeg: pitch, targetYawDeg: targetYaw, targetPitchDeg: targetPitch,
        targetRadiusDeg: radius, degreePerCount, horizontalFovDeg: horizontalFov,
        viewport: {...viewport}, ...metrics(), remainingMs: Math.max(0, durationMs - elapsed)
      };
    }

    function dot(x, y, r, colour) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = colour;
      ctx.fill();
    }

    function gridLine(fixed, meridian, baseYaw) {
      let previous = null;
      // Fixed world-space azimuth/elevation lines visibly rotate past the reticle.
      const low = meridian ? -85 : baseYaw - 105, high = meridian ? 85 : baseYaw + 105;
      ctx.beginPath();
      for (let i = low; i <= high; i += 5) {
        const p = meridian ? project(fixed, i) : project(i, fixed);
        if (p && previous) {ctx.moveTo(previous.x, previous.y); ctx.lineTo(p.x, p.y);}
        previous = p;
      }
      ctx.stroke();
    }

    // Sample the same constant-angular-distance ring used by hit testing.
    // The projected outline becomes an ellipse towards the sides of the view.
    function drawTargetDisc(radiusDeg, colour) {
      const along = Math.cos(radiusDeg * RAD), across = Math.sin(radiusDeg * RAD);
      const sinPitch = Math.sin(targetPitch * RAD), cosPitch = Math.cos(targetPitch * RAD);
      ctx.beginPath();
      for (let i = 0; i < 40; i++) {
        const a = i * 2 * Math.PI / 40;
        const x = across * Math.cos(a), dy = across * Math.sin(a);
        const z = cosPitch * along - sinPitch * dy;
        const ringYaw = targetYaw + Math.atan2(x, z) / RAD;
        const ringPitch = Math.asin(clamp(sinPitch * along + cosPitch * dy, -1, 1)) / RAD;
        const p = project(ringYaw, ringPitch);
        if (!p) return;
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = colour;
      ctx.fill();
    }

    function draw() {
      if (!width || !height) return;
      ctx.fillStyle = "#071017";
      ctx.fillRect(0, 0, width, height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(viewport.x, viewport.y, viewport.width, viewport.height);
      ctx.clip();
      ctx.fillStyle = "#10212a";
      ctx.fillRect(viewport.x, viewport.y, viewport.width, viewport.height);
      const baseYaw = Math.round(yaw / 15) * 15;
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(124,176,181,0.16)";
      for (let y = baseYaw - 90; y <= baseYaw + 90; y += 15) gridLine(y, true, baseYaw);
      for (let p = -75; p <= 75; p += 15) {
        ctx.strokeStyle = p === 0 ? "rgba(111,194,185,0.38)" : "rgba(124,176,181,0.16)";
        gridLine(p, false, baseYaw);
      }
      const target = projectedTarget(), cx = width / 2, cy = height / 2;
      if (target.visible) {
        drawTargetDisc(radius, "#ff927d");
        drawTargetDisc(radius * 0.38, "#ffe2ca");
      } else {
        const delta = ((targetYaw - yaw + 180) % 360 + 360) % 360 - 180;
        let dx = delta, dy = targetPitch - pitch;
        const norm = Math.hypot(dx, dy) || 1;
        dx /= norm; dy /= norm;
        const length = Math.min((viewport.width / 2 - 12) / (Math.abs(dx) || 1e-8),
          (viewport.height / 2 - 12) / (Math.abs(dy) || 1e-8));
        const x = cx + length * dx, y = cy + length * dy;
        ctx.fillStyle = "#ff927d";
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.lineTo(x - 9 * dx + 4 * dy, y - 9 * dy - 4 * dx);
        ctx.lineTo(x - 9 * dx - 4 * dy, y - 9 * dy + 4 * dx);
        ctx.closePath(); ctx.fill();
      }
      const mark = elapsed - lastShot < 130 && lastShotHit ? "#92ffce" : "#f0fff8";
      ctx.strokeStyle = mark; ctx.lineWidth = 1.5; ctx.beginPath();
      ctx.moveTo(cx - 8, cy); ctx.lineTo(cx - 3, cy); ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + 8, cy);
      ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy - 3); ctx.moveTo(cx, cy + 3); ctx.lineTo(cx, cy + 8);
      ctx.stroke(); dot(cx, cy, 0.9, mark);
      ctx.restore();
    }

    function resize() {
      const size = canvas.getBoundingClientRect();
      if (!size.width || !size.height) return;
      width = size.width; height = size.height;
      const w = Math.min(width, height * 16 / 9), h = w * 9 / 16;
      viewport = {x: (width - w) / 2, y: (height - h) / 2, width: w, height: h};
      focal = w / (2 * Math.tan(horizontalFov * RAD / 2));
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(width * dpr), ph = Math.round(height * dpr);
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      ctx.setTransform(pw / width, 0, 0, ph / height, 0, 0);
      draw();
    }

    function releaseLock() {
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
    }

    function stopFrame() {
      cancelAnimationFrame(frameId);
      clearTimeout(idleHint);
      awaitingMotion = false;
      canvas.style.cursor = originalCursor;
    }

    function pause(reason = "训练已暂停。", automatic = false) {
      if (state !== "running" && state !== "requesting") return;
      requestVersion++;
      state = "paused";
      stopFrame(); releaseLock();
      options.onStatus?.(reason);
      if (automatic) options.onPause?.(reason);
    }

    function finish() {
      state = "done";
      stopFrame(); releaseLock(); draw();
      options.onTick?.({...metrics(), remainingMs: 0});
      options.onDone?.(metrics());
    }

    function advance(now) {
      if (state !== "running") return false;
      const delta = Math.max(0, now - lastTime);
      if (document.hidden || delta > 1300) {
        pause("训练已暂停，回到场地后可继续。", true);
        return false;
      }
      const end = Math.min(durationMs, elapsed + delta);
      if (scenario === "track") {
        for (let t = elapsed; t < end;) {
          const step = Math.min(20, end - t);
          const point = movingTarget(t + step / 2);
          const error = separation(yaw, pitch, point.yaw, point.pitch) / radius;
          errorIntegral += error * step;
          if (moves > 0 && error <= 1) onTargetMs += step;
          t += step;
        }
        const point = movingTarget(end);
        targetYaw = point.yaw; targetPitch = point.pitch;
      }
      elapsed = end; lastTime = now;
      if (elapsed >= durationMs) {finish(); return false;}
      return true;
    }

    function frame() {
      if (!advance(performance.now())) return;
      draw();
      if (options.onTick && elapsed - lastTick >= 100) {
        lastTick = elapsed;
        options.onTick({...metrics(), remainingMs: durationMs - elapsed});
      }
      if (state === "running") frameId = requestAnimationFrame(frame);
    }

    function mouseMove(e) {
      if (state !== "running" || document.pointerLockElement !== canvas || e.sourceCapabilities?.firesTouchEvents) return;
      const dx = e.movementX, dy = e.movementY;
      if ((!dx && !dy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const now = performance.now();
      if (awaitingMotion) {
        clearTimeout(idleHint);
        awaitingMotion = false;
        lastTime = now;
        options.onStatus?.(scenario === "track" ? "跟住圆靶 · Esc 暂停" : "瞄准圆靶并点击 · Esc 暂停");
        frameId = requestAnimationFrame(frame);
      }
      if (!advance(now)) return;
      const newPitch = clamp(pitch + dy * degreePerCount, -89, 89);
      const yawStep = dx * degreePerCount;
      legPath += Math.hypot(yawStep * Math.cos((pitch + newPitch) * RAD / 2), newPitch - pitch);
      movementCounts += Math.hypot(dx, dy);
      yaw += yawStep; pitch = newPitch; moves++;
    }

    function mouseDown(e) {
      if (state !== "running" || awaitingMotion || document.pointerLockElement !== canvas ||
          e.button !== 0 || e.sourceCapabilities?.firesTouchEvents || scenario === "track") return;
      e.preventDefault();
      if (!advance(performance.now())) return;
      shots++;
      lastShot = elapsed;
      lastShotHit = separation(yaw, pitch, targetYaw, targetPitch) <= radius;
      // Project the first shot's miss onto the original aiming direction.
      // Lateral misses and corrective clicks carry no speed preference.
      if (sampledTarget !== targetIndex) {
        sampledTarget = targetIndex;
        firstShots++;
        const horizontal = Math.cos(targetPitch * RAD);
        const x = (targetYaw - startYaw) * horizontal, y = targetPitch - startPitch;
        const along = ((yaw-targetYaw) * horizontal * x + (pitch-targetPitch) * y) / (Math.hypot(x,y) || 1);
        if (!lastShotHit && along < -radius * 0.65) shortShots++;
        if (!lastShotHit && along > radius * 0.65) longShots++;
      }
      if (!lastShotHit) return;
      hits++;
      acquireTimes.push(elapsed - targetSince);
      goodDirect += separation(startYaw, startPitch, yaw, pitch);
      goodPath += legPath;
      nextTarget();
    }

    function inputError(code, reason) {
      state = "paused";
      stopFrame(); releaseLock();
      options.onStatus?.(reason);
      options.onInputError?.(reason, code);
    }

    async function run(pointerType) {
      if (state !== "ready" && state !== "paused") return;
      const version = ++requestVersion;
      if (pointerType === "touch" || pointerType === "pen") {
        inputError("mouse-required", "请用鼠标点击继续。");
        return;
      }
      if (typeof canvas.requestPointerLock !== "function") {
        inputError("raw-unavailable", "当前页面无法读取原始输入，请用桌面浏览器打开。");
        return;
      }
      state = "requesting";
      options.onStatus?.("正在请求原始鼠标输入…");
      try {
        const lock = canvas.requestPointerLock({unadjustedMovement: true});
        if (!lock || typeof lock.then !== "function") {
          inputError("raw-unavailable", "无法确认原始输入，请换桌面浏览器。");
          return;
        }
        await lock;
      } catch (error) {
        if (version !== requestVersion) return;
        const unsupported = error?.name === "NotSupportedError" || error instanceof TypeError;
        inputError(unsupported ? "raw-unavailable" : "lock-denied", unsupported
          ? "此浏览器不支持原始鼠标输入。"
          : "点击继续并允许锁定鼠标。");
        return;
      }
      if (version !== requestVersion) {
        if (state !== "running" && state !== "requesting") releaseLock();
        return;
      }
      if (document.pointerLockElement !== canvas) {
        inputError("lock-denied", "鼠标锁定已中断。");
        return;
      }
      resize();
      state = "running";
      awaitingMotion = true;
      canvas.style.cursor = "none";
      options.onStatus?.("移动鼠标开始计时，按 Esc 暂停。");
      idleHint = setTimeout(() => {
        if (awaitingMotion) options.onStatus?.("等待鼠标移动 · Esc 暂停");
      }, 4000);
    }

    listen(document, "pointerlockchange", () => {
      if (document.pointerLockElement === canvas) {
        if (state !== "running" && state !== "requesting") releaseLock();
      } else if (state === "running") {
        pause("已退出鼠标锁定，训练已暂停。", true);
      }
    });
    listen(document, "mousemove", mouseMove);
    listen(canvas, "mousedown", mouseDown);
    listen(document, "keydown", e => {
      if (e.key === "Escape" && state === "running") pause("训练已暂停。", true);
    });
    listen(canvas, "contextmenu", e => {if (state === "running") e.preventDefault();});
    listen(window, "blur", () => pause("窗口失去焦点，训练已暂停。", true));
    listen(document, "visibilitychange", () => {if (document.hidden) pause("训练已暂停。", true);});
    listen(window, "resize", resize);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
    observer?.observe(canvas);
    nextTarget(); resize();

    return {
      start: run, resume: run, pause, getState,
      destroy() {
        requestVersion++;
        state = "destroyed";
        stopFrame(); releaseLock();
        listeners.abort(); observer?.disconnect();
      }
    };
  };
})();
