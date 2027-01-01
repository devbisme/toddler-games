(() => {
  "use strict";

  // ---- Settings you may want to change --------------------------------
  // size:  bubble width, as a share of the play area's shorter side
  // speed: share of the play area's height a bubble rises each second
  // count: bubbles in play at once
  const LEVELS = [
    { size: 0.30, speed: 0.12, count: 6 },
    { size: 0.24, speed: 0.17, count: 8 },
    { size: 0.18, speed: 0.24, count: 10 },
  ];
  const ROUND_TIME = 40;           // seconds, counted from the first pop
  const LARGEST_BUBBLE = 190;      // pixels
  const REACH = 1.25;              // taps count this far out, in bubble radiuses
  const CONFETTI_PIECES = 14;      // pieces of confetti per bubble
  // ---------------------------------------------------------------------

  const COLORS = ["#ee4266", "#ffb300", "#2f86f0", "#1f9a5c", "#a35bd6", "#ff7a2d"];
  const NOTES = [523, 587, 659, 784, 880];
  const POP_TIME = 200;            // ms; matches the burst animation in style.css
  const WIN_DELAY = 1200;          // ms between time running out and the win screen

  const { $, between, play, announce } = Kit;
  const store = Kit.store("bubble-pop");
  const field = $("field");

  let level = LEVELS[Number(store.load("level"))] ? Number(store.load("level")) : 0;
  let bubbles = [];                // x and y are shares of the play area's size
  let pops = 0;
  let timeLeft = ROUND_TIME;
  let state = "ready";             // ready (clock not started), playing, over
  let winTimer = 0;

  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const popCount = () => `${pops} ${pops === 1 ? "pop" : "pops"}`;

  // ---- Bubbles ---------------------------------------------------------

  function radius(bubble) {
    const shorter = Math.min(field.clientWidth, field.clientHeight);
    return Math.min(LARGEST_BUBBLE, shorter * LEVELS[level].size) / 2 * bubble.scale;
  }

  // Of several random spots, use the one farthest from the other bubbles.
  function findSpot(low, high) {
    const room = (spot) => Math.min(Infinity, ...bubbles.map((other) => Math.hypot(
      (spot.x - other.x) * field.clientWidth,
      (spot.y - other.y) * field.clientHeight,
    )));
    const spots = Array.from({ length: 12 }, () => ({ x: Math.random(), y: between(low, high) }));
    return spots.reduce((best, spot) => (room(spot) > room(best) ? spot : best));
  }

  function addBubble(low, high) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bubble";
    button.setAttribute("aria-label", "Bubble");
    button.style.setProperty("--tint", pick(COLORS));
    button.append(document.createElement("span"));

    const bubble = {
      button,
      ...findSpot(low, high),
      scale: between(0.85, 1.1),
      pace: between(0.8, 1.25),
      phase: between(0, Math.PI * 2),
    };
    // Fingers are handled by the field. This is for keyboards and screen readers.
    button.addEventListener("click", () => pop(bubble));
    bubbles.push(bubble);
    $("bubbles").append(button);
    drawBubble(bubble);
  }

  function drawBubble(bubble) {
    const r = radius(bubble);
    const width = field.clientWidth;
    const sway = Math.sin(bubble.phase) * r * 0.25;
    bubble.left = Math.min(width - r, Math.max(r, bubble.x * width + sway));
    bubble.top = bubble.y * field.clientHeight;
    // Tabbing to a bubble that is partly off the screen would scroll the page.
    const inView = bubble.top >= r && bubble.top <= field.clientHeight - r;
    bubble.button.tabIndex = inView ? 0 : -1;
    bubble.button.style.width = bubble.button.style.height = `${r * 2}px`;
    bubble.button.style.transform = `translate(${bubble.left - r}px, ${bubble.top - r}px)`;
  }

  function burst(bubble) {
    bubbles = bubbles.filter((other) => other !== bubble);
    Kit.confetti(bubble.button.getBoundingClientRect(), CONFETTI_PIECES);
    bubble.button.classList.add("popped");
    setTimeout(() => bubble.button.remove(), POP_TIME);
  }

  function pop(bubble) {
    if (state === "over" || !bubbles.includes(bubble)) return;
    state = "playing";
    pops++;
    burst(bubble);
    play([pick(NOTES)]);
    drawPops();
  }

  // Pop on touch rather than on lifting, and forgive a near miss.
  field.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const box = field.getBoundingClientRect();
    const distance = (bubble) => Math.hypot(
      event.clientX - box.left - bubble.left,
      event.clientY - box.top - bubble.top,
    ) / radius(bubble);
    const touched = bubbles.find((bubble) => bubble.button === event.target);
    const nearest = [...bubbles].sort((a, b) => distance(a) - distance(b))[0];
    if (touched) pop(touched);
    else if (nearest && distance(nearest) <= REACH) pop(nearest);
  });

  // ---- Rounds ----------------------------------------------------------

  function drawPops() {
    $("points").textContent = pops;
    $("score").setAttribute("aria-label", `Score: ${popCount()}`);
  }

  function drawTime() {
    $("meter-fill").style.width = `${timeLeft / ROUND_TIME * 100}%`;
  }

  function newGame() {
    clearTimeout(winTimer);
    state = "ready";
    pops = 0;
    timeLeft = ROUND_TIME;
    bubbles = [];
    $("bubbles").replaceChildren();
    $("confetti").replaceChildren();
    $("win").hidden = true;
    drawPops();
    drawTime();
    while (bubbles.length < LEVELS[level].count) addBubble(0.15, 1);
  }

  function finish() {
    state = "over";
    bubbles.forEach(burst);
    play([523, 659, 784, 1047, 784, 1047]);
    // The pause keeps a busy finger from hitting "Play again" by accident.
    winTimer = setTimeout(() => {
      $("result").textContent = `${popCount()}!`;
      $("win").hidden = false;
      $("again").focus({ preventScroll: true });
      announce(`You did it! ${popCount()}.`);
    }, WIN_DELAY);
  }

  function advance(seconds) {
    if (state === "over") return;
    for (const bubble of bubbles) {
      bubble.y -= LEVELS[level].speed * bubble.pace * seconds;
      bubble.phase += 1.6 * seconds;
      drawBubble(bubble);
    }

    // Bubbles leave past the top of the screen, behind the toolbar.
    const gone = (bubble) => bubble.top < -field.offsetTop - radius(bubble);
    bubbles.filter(gone).forEach((bubble) => bubble.button.remove());
    bubbles = bubbles.filter((bubble) => !gone(bubble));
    while (bubbles.length < LEVELS[level].count) addBubble(1.2, 1.4);

    if (state !== "playing") return;
    timeLeft = Math.max(0, timeLeft - seconds);
    drawTime();
    if (!timeLeft) finish();
  }

  // Long gaps between frames are cut short, so a hidden page pauses the game.
  let last = performance.now();
  function animate(now) {
    advance(Math.max(0, Math.min(0.1, (now - last) / 1000)));
    last = now;
    requestAnimationFrame(animate);
  }

  $("again").addEventListener("click", newGame);

  Kit.drawLevels(
    LEVELS.map((_, i) => ({ value: i, text: i + 1, label: `Level ${i + 1}` })),
    level,
    (picked) => {
      level = picked;
      store.save("level", picked);
      newGame();
    },
  );

  newGame();
  requestAnimationFrame(animate);
})();
