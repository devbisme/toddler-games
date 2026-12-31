(() => {
  "use strict";

  // ---- Settings you may want to change --------------------------------
  const LEVELS = [2, 3, 6, 8];     // pairs of cards in each level
  const DEFAULT_PAIRS = 3;         // level used on the first visit
  const LOOK_TIME = 1400;          // ms a mismatched pair stays visible
  const MATCH_TIME = 900;          // ms a matched pair shows before it bursts
  const CONFETTI_PIECES = 72;      // pieces of confetti per card
  const MIN_BAR_SEGMENTS = 6;      // room on each side of zero; grows if needed
  // ---------------------------------------------------------------------

  const { $, play, announce } = Kit;
  const store = Kit.store("memory-match");
  const board = $("board");
  const table = $("table");
  const win = $("win");

  let pictures = [];               // images that loaded: { src, name }
  let pairs = DEFAULT_PAIRS;
  let cards = [];
  let firstPick = null;
  let locked = false;
  let matches = 0;
  let misses = 0;
  let timers = [];

  // ---- Small helpers ---------------------------------------------------

  function shuffle(list) {
    const result = [...list];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function later(action, delay) {
    timers.push(setTimeout(action, delay));
  }

  // ---- Sound -----------------------------------------------------------

  const sounds = {
    flip: () => play([440]),
    match: () => play([523, 659, 784]),
    miss: () => play([330, 294]),
    win: () => play([523, 659, 784, 1047, 784, 1047]),
  };

  // ---- Scoring bar -----------------------------------------------------

  // The score is matches minus mismatches. Green segments grow to the right of
  // the zero line and red ones to the left, so the bar gains or loses a
  // segment at its outer end each turn. At zero only the line shows.
  function drawScore() {
    const score = matches - misses;
    const room = Math.max(MIN_BAR_SEGMENTS, pairs, Math.abs(score));
    $("bar").style.setProperty("--room", room);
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

  // ---- Cards -----------------------------------------------------------

  function makeCard(picture, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "card";

    const inner = document.createElement("span");
    inner.className = "card-inner";
    const back = document.createElement("span");
    back.className = "face face-back";
    const front = document.createElement("span");
    front.className = "face face-front";
    const image = document.createElement("img");
    image.src = picture.src;
    image.alt = "";
    image.draggable = false;
    front.append(image);
    inner.append(back, front);
    button.append(inner);

    const card = { button, picture, index, up: false, matched: false };
    labelCard(card);

    // Flip as soon as a finger lands: small fingers often slide before
    // lifting, which would cancel an ordinary click. The click that follows
    // is ignored; clicks from a keyboard or screen reader still work.
    let handled = false;
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      handled = true;
      pick(card);
    });
    button.addEventListener("click", () => {
      if (!handled) pick(card);
      handled = false;
    });
    return card;
  }

  function labelCard(card) {
    const state = card.matched ? `${card.picture.name}, matched`
      : card.up ? card.picture.name
      : "face down";
    card.button.setAttribute("aria-label", `Card ${card.index + 1}: ${state}`);
  }

  function turn(card, up) {
    card.up = up;
    card.button.classList.toggle("up", up);
    card.button.classList.remove("missed");
    labelCard(card);
  }

  function pick(card) {
    if (locked || card.up || card.matched) return;
    turn(card, true);

    if (!firstPick) {
      firstPick = card;
      sounds.flip();
      announce(card.picture.name);
      return;
    }

    const other = firstPick;
    firstPick = null;
    if (other.picture === card.picture) {
      foundMatch(other, card);
    } else {
      foundMismatch(other, card);
    }
  }

  // Dissolve a matched pair. The empty spaces stay, so other cards don't move.
  function burst(pair) {
    const hadFocus = pair.some((card) => card.button.matches(":focus-visible"));
    for (const card of pair) {
      Kit.confetti(card.button.getBoundingClientRect(), CONFETTI_PIECES);
      card.button.classList.add("gone");
    }
    // Keep keyboard players on the board when their card disappears.
    const next = cards.find((card) => !card.matched);
    if (hadFocus && next) next.button.focus({ preventScroll: true });
  }

  function foundMatch(...pair) {
    matches++;
    for (const card of pair) {
      card.matched = true;
      card.button.classList.add("matched");
      labelCard(card);
    }
    drawScore();
    sounds.match();
    announce(`${pair[0].picture.name}. A match!`);

    later(() => burst(pair), MATCH_TIME);

    if (matches === pairs) {
      later(() => {
        win.hidden = false;
        $("again").focus({ preventScroll: true });
        sounds.win();
        announce("You did it!");
      }, MATCH_TIME + 1000);
    }
  }

  function foundMismatch(...pair) {
    misses++;
    locked = true;
    pair.forEach((card) => card.button.classList.add("missed"));
    drawScore();
    sounds.miss();
    announce(`${pair[1].picture.name}. Not a match. Try again.`);
    later(() => {
      pair.forEach((card) => turn(card, false));
      locked = false;
    }, LOOK_TIME);
  }

  // Choose the row/column split that gives the biggest squares.
  function fitBoard() {
    const count = cards.length;
    if (!count) return;
    const width = table.clientWidth;
    const height = table.clientHeight;
    const gap = Math.max(8, Math.round(Math.min(width, height) * 0.025));
    let best = { size: 0, columns: 1 };
    for (let columns = 1; columns <= count; columns++) {
      if (count % columns) continue;
      const rows = count / columns;
      const size = Math.floor(Math.min(
        (width - gap * (columns - 1)) / columns,
        (height - gap * (rows - 1)) / rows,
        260,
      ));
      if (size > best.size) best = { size, columns };
    }
    board.style.setProperty("--size", `${best.size}px`);
    board.style.setProperty("--gap", `${gap}px`);
    board.style.gridTemplateColumns = `repeat(${best.columns}, auto)`;
  }

  // ---- Rounds ----------------------------------------------------------

  function newGame() {
    timers.forEach(clearTimeout);
    timers = [];
    firstPick = null;
    locked = false;
    matches = 0;
    misses = 0;
    win.hidden = true;
    $("confetti").replaceChildren();

    const chosen = shuffle(pictures).slice(0, pairs);
    cards = shuffle([...chosen, ...chosen]).map(makeCard);
    board.replaceChildren(...cards.map((card) => card.button));
    fitBoard();
    drawScore();
  }

  function drawLevels(available) {
    const levels = available.map((level) => (
      { value: level, text: level * 2, label: `${level * 2} cards` }
    ));
    Kit.drawLevels(levels, pairs, (level) => {
      pairs = level;
      store.save("pairs", level);
      newGame();
    });
  }

  // A picture that fails to load is left out instead of showing as broken.
  function loadPicture(file) {
    return new Promise((resolve) => {
      const src = "images/" + encodeURIComponent(file);
      const name = file.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
      const image = new Image();
      image.onload = () => resolve({ src, name });
      image.onerror = () => {
        console.warn(`Could not load ${src}`);
        resolve(null);
      };
      image.src = src;
    });
  }

  async function start() {
    const files = window.MEMORY_IMAGES || [];
    pictures = (await Promise.all(files.map(loadPicture))).filter(Boolean);

    const available = LEVELS.filter((level) => level <= pictures.length);
    if (!available.length) {
      $("message").textContent =
        "This game needs at least 2 pictures. Add some to the images folder, then run tools/update_images.py.";
      $("message").hidden = false;
      return;
    }

    const saved = Number(store.load("pairs"));
    pairs = [saved, DEFAULT_PAIRS].find((level) => available.includes(level)) || available[0];
    drawLevels(available);
    newGame();
    new ResizeObserver(fitBoard).observe(table);
  }

  $("again").addEventListener("click", newGame);

  start();
})();
