// Pieces every game uses: saved settings, sound, level buttons, scoring bar
// and confetti.
// Load this before a game's own script. It expects the #sound, #levels,
// #confetti and #announcer elements found in each game's index.html.

const Kit = (() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const between = (low, high) => low + Math.random() * (high - low);

  function announce(text) {
    $("announcer").textContent = text;
  }

  // ---- Saved settings --------------------------------------------------

  // Storage can be unavailable (private browsing), so never rely on it.
  function store(game) {
    return {
      load(key) {
        try { return localStorage.getItem(`${game}:${key}`); } catch { return null; }
      },
      save(key, value) {
        try { localStorage.setItem(`${game}:${key}`, value); } catch { /* ignore */ }
      },
    };
  }

  // ---- Sound -----------------------------------------------------------

  const settings = store("toddler-games");
  let audio = null;
  let soundOn = settings.load("sound") !== "off";

  // Browsers only allow sound after a completed tap or key press.
  function unlockAudio() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio = audio || new Context();
    if (audio.state === "suspended") audio.resume();
  }
  document.addEventListener("pointerup", unlockAudio);
  document.addEventListener("keydown", unlockAudio);

  // Play a list of notes (frequencies in Hz) one after another.
  function play(notes) {
    if (!soundOn || !audio || audio.state !== "running") return;
    notes.forEach((frequency, i) => {
      const start = audio.currentTime + i * 0.13;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = "triangle";
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.32);
    });
  }

  $("sound").setAttribute("aria-pressed", String(soundOn));
  $("sound").addEventListener("click", () => {
    soundOn = !soundOn;
    settings.save("sound", soundOn ? "on" : "off");
    $("sound").setAttribute("aria-pressed", String(soundOn));
    play([440]);
  });

  // ---- Level buttons ---------------------------------------------------

  // levels: [{ value, text, label }]
  function drawLevels(levels, current, onPick) {
    $("levels").replaceChildren(...levels.map(({ value, text, label }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "level";
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(value === current));
      button.addEventListener("click", () => {
        for (const other of $("levels").children) {
          other.setAttribute("aria-pressed", String(other === button));
        }
        onPick(value);
      });
      return button;
    }));
  }

  // ---- Scoring bar -----------------------------------------------------

  // Shows a score that can go below zero. Green segments grow to the right of
  // the zero line and red ones to the left, so the bar gains or loses a
  // segment at its outer end each turn. At zero only the line shows.
  // room is the fewest segments that must fit on each side.
  function drawScoreBar(score, room = 6) {
    $("bar").style.setProperty("--room", Math.max(room, Math.abs(score)));
    setSegments($("bar-plus"), Math.max(0, score));
    setSegments($("bar-minus"), Math.max(0, -score));
    $("bar").setAttribute("aria-label", `Score: ${score}`);
  }

  function setSegments(side, count) {
    while (side.children.length > count) side.lastElementChild.remove();
    while (side.children.length < count) {
      const segment = document.createElement("span");
      segment.className = "segment";
      side.append(segment);
    }
  }

  // ---- Confetti --------------------------------------------------------

  const COLORS = ["#ee4266", "#ffc933", "#2f86f0", "#1f8a56", "#a35bd6", "#ff8a3d"];

  // Burst confetti out of a box given in screen coordinates.
  function confetti(box, pieces) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    for (let i = 0; i < pieces; i++) {
      const piece = document.createElement("span");
      const size = box.width * between(0.06, 0.12);
      piece.className = "piece";
      piece.style.width = `${size}px`;
      piece.style.height = `${size * between(0.5, 1)}px`;
      piece.style.left = `${box.left + box.width * between(0.2, 0.8)}px`;
      piece.style.top = `${box.top + box.height * between(0.2, 0.8)}px`;
      piece.style.background = COLORS[i % COLORS.length];
      if (i % 3 === 0) piece.style.borderRadius = "50%";
      $("confetti").append(piece);

      // Fly outward, then drop.
      const angle = between(0, Math.PI * 2);
      const reach = box.width * between(0.4, 1.1);
      const x = Math.cos(angle) * reach;
      const y = Math.sin(angle) * reach;
      const spin = between(-540, 540);
      piece.animate([
        { transform: "translate(0, 0) scale(0.4)", opacity: 1, easing: "cubic-bezier(0.1, 0.7, 0.4, 1)" },
        { transform: `translate(${x}px, ${y}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.4, easing: "ease-in" },
        { transform: `translate(${x * 1.2}px, ${y + box.height}px) rotate(${spin}deg)`, opacity: 0 },
      ], { duration: between(900, 1400), fill: "forwards" }).onfinish = () => piece.remove();
    }
  }

  return { $, between, announce, store, play, drawLevels, drawScoreBar, confetti };
})();
