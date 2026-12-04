(() => {
  const root = document.documentElement;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const heading = document.querySelector("[data-settle]");
  const lettersEl = heading?.querySelector(".introduction__letters");
  const light = document.querySelector("[data-light]");
  const canvas = document.querySelector("[data-ink]");
  const glowTargets = document.querySelectorAll(".project__image, .navigation a, .project__caption h3 a, .site-footer__inner a");
  const combos = window.WADA_COMBINATIONS;

  // Split the name so each letter can settle and catch the pointer glow.
  if (lettersEl && !reduceMotion.matches) {
    const chars = [...lettersEl.textContent];
    lettersEl.textContent = "";
    chars.forEach((char, i) => {
      const span = document.createElement("span");
      span.textContent = char;
      span.style.setProperty("--i", i);
      lettersEl.append(span);
    });
    heading.classList.add("is-split");
  }

  const letters = [...(lettersEl?.children ?? [])];
  const plate = document.querySelector("[data-plate]");
  const GLOW_RADIUS = parseFloat(getComputedStyle(root).getPropertyValue("--glow-radius")) || 144;
  const GLOW_CORE = GLOW_RADIUS * 0.3;
  const COMBO_MS = 900;
  const glow = new Map();
  let comboStep = 0;
  let comboTimer = 0;

  const paintPalette = () => {
    const { colors } = combos[comboStep % combos.length];
    letters.forEach((letter, i) => {
      letter.style.setProperty("--tint", colors[(i + comboStep) % colors.length]);
    });
  };

  const paintGlow = () => {
    letters.forEach((letter) => {
      const strength = glow.get(letter) ?? 0;
      letter.style.setProperty("--glow", `${Math.round(strength * 100)}%`);
    });
  };

  // The palette runs on its own clock, not on hover. A letter that enters the
  // glow joins the combination already in progress instead of restarting it.
  const startCombos = () => {
    if (comboTimer || !letters.length) return;
    comboTimer = setInterval(() => {
      comboStep++;
      paintPalette();
    }, COMBO_MS);
  };

  const stopCombos = () => {
    clearInterval(comboTimer);
    comboTimer = 0;
  };

  const updateLetters = (x, y) => {
    letters.forEach((letter) => {
      const bounds = letter.getBoundingClientRect();
      const distance = Math.hypot(bounds.left + bounds.width / 2 - x, bounds.top + bounds.height / 2 - y);
      if (distance >= GLOW_RADIUS) {
        glow.delete(letter);
        return;
      }
      glow.set(letter, distance <= GLOW_CORE ? 1 : 1 - (distance - GLOW_CORE) / (GLOW_RADIUS - GLOW_CORE));
    });
    paintGlow();
  };

  const clearLetters = () => {
    glow.clear();
    paintGlow();
  };

  let pointer = null;

  // The map is turned 45deg and its mask turns with it, so the pointer is
  // rotated back into the image's own frame. Only the centre is needed: the
  // rotation keeps the centre still, and a circle stays a circle. A pointer
  // out of reach parks the glow so the masked layer is not repainted for
  // nothing.
  const movePlate = (x, y) => {
    if (!plate) return;
    const bounds = plate.getBoundingClientRect();
    const centreX = bounds.left + bounds.width / 2;
    const centreY = bounds.top + bounds.height / 2;
    const reach = GLOW_RADIUS + Math.hypot(bounds.width, bounds.height) / 2;
    if (x === null || Math.hypot(x - centreX, y - centreY) > reach) {
      plate.style.setProperty("--plate-x", "-999px");
      plate.style.setProperty("--plate-y", "-999px");
      return;
    }
    const dx = (x - centreX) * Math.SQRT1_2;
    const dy = (y - centreY) * Math.SQRT1_2;
    plate.style.setProperty("--plate-x", `${plate.offsetWidth / 2 + dx + dy}px`);
    plate.style.setProperty("--plate-y", `${plate.offsetHeight / 2 + dy - dx}px`);
  };

  const moveGlow = (x, y) => {
    for (const target of glowTargets) {
      if (x === null) {
        target.style.setProperty("--lx", "-999px");
        target.style.setProperty("--ly", "-999px");
        continue;
      }
      const bounds = target.getBoundingClientRect();
      target.style.setProperty("--lx", `${x - bounds.left}px`);
      target.style.setProperty("--ly", `${y - bounds.top}px`);
    }
  };

  if (finePointer.matches && !reduceMotion.matches && light) {
    window.addEventListener("pointermove", (event) => {
      const { clientX: x, clientY: y } = event;
      pointer = { x, y };
      light.classList.add("is-active");
      root.style.setProperty("--cx", `${x}px`);
      root.style.setProperty("--cy", `${y}px`);
      moveGlow(x, y);
      movePlate(x, y);
      updateLetters(x, y);
    }, { passive: true });

    window.addEventListener("pointerout", (event) => {
      if (event.relatedTarget) return;
      pointer = null;
      light.classList.remove("is-active");
      clearLetters();
      moveGlow(null);
      movePlate(null);
    });
  }

  // Seed the current combination so the first hovered letter does not fade in
  // from ink, then let the palette cross-fade from there.
  if (letters.length) {
    letters.forEach((letter) => letter.style.setProperty("transition", "none"));
    paintPalette();
    requestAnimationFrame(() => {
      letters.forEach((letter) => letter.style.removeProperty("transition"));
    });
  }

  startCombos();

  if (canvas) {
    const context = canvas.getContext("2d");
    const inkColor = getComputedStyle(root).getPropertyValue("--strong").trim();
    let width = 0;
    let height = 0;
    let washes = [];
    let raf = 0;
    let time = 0;

    // One pigment sprite, reused for every wash. Three offset lobes of --strong
    // overlap into an irregular bloom, so a scaled, rotated copy still reads as
    // ink pooling on paper rather than a perfect soft circle.
    const SPRITE = 160;
    const sprite = document.createElement("canvas");
    sprite.width = SPRITE;
    sprite.height = SPRITE;
    const spriteContext = sprite.getContext("2d");
    const rgb = (() => {
      const hex = inkColor.replace("#", "");
      const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
      const channels = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
      return channels.every(Number.isFinite) ? channels : [141, 149, 168];
    })();
    const [red, green, blue] = rgb;

    const lobe = (cx, cy, radius, alpha) => {
      const gradient = spriteContext.createRadialGradient(cx, cy, 0, cx, cy, radius);
      gradient.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${alpha})`);
      gradient.addColorStop(0.6, `rgba(${red}, ${green}, ${blue}, ${alpha * 0.72})`);
      gradient.addColorStop(0.86, `rgba(${red}, ${green}, ${blue}, ${alpha * 0.28})`);
      gradient.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
      spriteContext.fillStyle = gradient;
      spriteContext.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    };

    lobe(80, 84, 74, 0.62);
    lobe(58, 62, 40, 0.7);
    lobe(104, 100, 30, 0.5);

    const respawn = (wash = {}) => {
      wash.x = Math.random() * width;
      wash.y = Math.random() * height;
      wash.radius = 55 + Math.random() * 75;
      wash.alpha = 0.11 + Math.random() * 0.05;
      wash.speed = 0.3 + Math.random() * 0.5;
      wash.angle = (Math.random() - 0.5) * 0.9;
      wash.phase = Math.random() * Math.PI * 2;
      return wash;
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.max(12, Math.min(34, Math.round((width * height) / 34000)));
      washes = Array.from({ length: count }, () => respawn());
    };

    const draw = () => {
      context.clearRect(0, 0, width, height);

      for (const wash of washes) {
        const breath = 1 + 0.09 * Math.sin(time * 1.6 + wash.phase);
        const radius = wash.radius * breath;
        context.save();
        context.translate(wash.x, wash.y);
        context.rotate(wash.angle);
        context.scale(1, 0.78 + 0.12 * Math.sin(time * 1.1 + wash.phase * 2));
        context.globalAlpha = wash.alpha * (0.82 + 0.18 * Math.sin(time * 1.3 + wash.phase * 1.7));
        context.drawImage(sprite, -radius, -radius, radius * 2, radius * 2);
        context.restore();
      }

      context.globalAlpha = 1;
    };

    const advance = () => {
      time += 0.004;

      for (const wash of washes) {
        const angle = Math.sin(wash.x * 0.0016 + time) * 1.4
          + Math.cos(wash.y * 0.0019 - time * 0.6) * 1.2
          + Math.sin((wash.x + wash.y) * 0.0007 + time * 0.35) * 1.8;
        let vx = Math.cos(angle) * wash.speed;
        let vy = Math.sin(angle) * wash.speed;

        if (pointer) {
          const dx = wash.x - pointer.x;
          const dy = wash.y - pointer.y;
          const distance = Math.hypot(dx, dy) || 1;
          if (distance < 260) {
            const force = (1 - distance / 260) * 1.6;
            vx += (dx / distance) * force;
            vy += (dy / distance) * force;
          }
        }

        wash.x += vx;
        wash.y += vy;
        wash.angle += 0.0006;

        const margin = wash.radius * 1.5;
        if (wash.x < -margin) wash.x = width + margin;
        else if (wash.x > width + margin) wash.x = -margin;
        if (wash.y < -margin) wash.y = height + margin;
        else if (wash.y > height + margin) wash.y = -margin;
      }

      draw();
    };

    // Reduced motion keeps a still frame instead of the running field.
    const settle = () => {
      for (let i = 0; i < 60; i++) advance();
    };

    const loop = () => {
      advance();
      raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();

    if (reduceMotion.matches) {
      settle();
    } else {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          stop();
          stopCombos();
        } else {
          start();
          startCombos();
        }
      });
      start();
    }

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resize();
        if (reduceMotion.matches) settle();
      }, 150);
    });
  }
})();
