(() => {
  const root = document.documentElement;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const heading = document.querySelector("[data-settle]");
  const lettersEl = heading?.querySelector(".introduction__letters");
  const light = document.querySelector("[data-light]");
  const canvas = document.querySelector("[data-ink]");
  const toggle = document.querySelector("[data-motion-toggle]");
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
  const GLOW_RADIUS = 144;
  const GLOW_CORE = GLOW_RADIUS * 0.3;
  const COMBO_MS = 900;
  const glow = new Map();
  let comboStep = 0;
  let comboTimer = 0;
  let paused = false;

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
    if (comboTimer || paused || !letters.length) return;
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
      updateLetters(x, y);
    }, { passive: true });

    window.addEventListener("pointerout", (event) => {
      if (event.relatedTarget) return;
      pointer = null;
      light.classList.remove("is-active");
      clearLetters();
      moveGlow(null);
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
    let particles = [];
    let raf = 0;
    let time = 0;

    const respawn = (particle = {}) => {
      particle.x = particle.px = Math.random() * width;
      particle.y = particle.py = Math.random() * height;
      return particle;
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.lineCap = "round";
      context.lineWidth = 1;
      context.strokeStyle = inkColor;
      particles = Array.from({ length: Math.min(360, Math.round((width * height) / 5000)) }, () => respawn());
    };

    const draw = () => {
      context.globalCompositeOperation = "destination-out";
      context.fillStyle = "rgba(0, 0, 0, 0.06)";
      context.fillRect(0, 0, width, height);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 0.4;
      context.beginPath();

      for (const p of particles) {
        const angle = Math.sin(p.x * 0.0021 + time) * 1.6
          + Math.cos(p.y * 0.0026 - time * 0.7) * 1.4
          + Math.sin((p.x + p.y) * 0.0009 + time * 0.4) * 2;
        let vx = Math.cos(angle) * 0.55;
        let vy = Math.sin(angle) * 0.55;

        if (pointer) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distance = Math.hypot(dx, dy) || 1;
          if (distance < 130) {
            const force = (1 - distance / 130) * 1.4;
            vx += (dx / distance) * force;
            vy += (dy / distance) * force;
          }
        }

        p.px = p.x;
        p.py = p.y;
        p.x += vx;
        p.y += vy;

        if (p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
          respawn(p);
          continue;
        }

        context.moveTo(p.px, p.py);
        context.lineTo(p.x, p.y);
      }

      context.stroke();
      context.globalAlpha = 1;
    };

    const advance = () => {
      time += 0.003;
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
      if (!raf && !paused) raf = requestAnimationFrame(loop);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();

    if (reduceMotion.matches) {
      settle();
    } else {
      toggle.hidden = false;
      toggle.addEventListener("click", () => {
        paused = !paused;
        toggle.textContent = paused ? "Play motion" : "Pause motion";
        if (paused) {
          stop();
          stopCombos();
        } else {
          start();
          startCombos();
        }
      });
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
