(() => {
  "use strict";

  // ---- Settings you may want to change --------------------------------
  // basketWidth:  in ball radiuses (a ball is 2 wide)
  // basketHeight: height of the rim, as a share of the room's height
  // help:         how much a nearly right throw is nudged, from 0 to 1
  const LEVELS = [
    { basketWidth: 5.6, basketHeight: 0.28, help: 0.95 },
    { basketWidth: 4.6, basketHeight: 0.38, help: 0.65 },
    { basketWidth: 3.6, basketHeight: 0.48, help: 0.3 },
  ];
  const CONFETTI_PIECES = 90;
  // ---------------------------------------------------------------------

  const LONGEST_THROW = 9;         // seconds before a stuck ball counts as a miss
  const FLICK_TIME = 90;           // ms of finger movement used to measure a throw

  const { $, play, announce } = Kit;
  const store = Kit.store("basket-toss");
  const field = $("field");
  const map = $("map");

  let level = LEVELS[Number(store.load("level"))] ? Number(store.load("level")) : 0;
  let room = null;
  let ball = null;
  let state = "waiting";           // waiting, held, flying, done
  let pointer = null;
  let trace = [];                  // recent finger positions: { x, y, time }
  let score = 0;                   // baskets minus misses
  let thrown = false;              // hides the hint after the first throw
  let frame = 0;
  let resetTimer = 0;

  function svg(name, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  // ---- Drawing ---------------------------------------------------------

  function drawRoom() {
    const { width, height, r, floorY, wallX, basket, start } = room;
    map.setAttribute("viewBox", `0 0 ${width} ${height}`);

    // The floor and wall run past the edges to reach the sides of the screen.
    $("room").replaceChildren(
      svg("rect", { x: wallX, y: 0, width: 80, height: floorY + 80, rx: 6, fill: "url(#bricks)" }),
      svg("rect", { class: "floor", x: -40, y: floorY, width: width + 80, height: 120 }),
      svg("path", { class: "floor-line", d: `M-40 ${floorY + 2.5}H${width + 40}` }),
      svg("path", {
        class: "stool-legs",
        d: `M${start.x - r * 0.7} ${start.y + r}L${start.x - r} ${floorY}` +
           `M${start.x + r * 0.7} ${start.y + r}L${start.x + r} ${floorY}`,
      }),
      svg("rect", {
        class: "stool", x: start.x - r * 1.3, y: start.y + r, width: r * 2.6, height: r * 0.4, rx: r * 0.2,
      }),
    );

    const { left, right, top, bottom, taper } = basket;
    const rx = (right - left) / 2;
    const ry = r * 0.4;
    $("basket-back").replaceChildren(
      svg("ellipse", { class: "basket-inside", cx: left + rx, cy: top, rx, ry }),
    );
    $("basket-front").replaceChildren(
      svg("path", {
        fill: "url(#wicker)",
        d: `M${left} ${top}A${rx} ${ry} 0 0 0 ${right} ${top}V${bottom}` +
           `H${left + taper + 8}q-8 0-10-8Z`,
      }),
      svg("path", { class: "basket-rim", d: `M${left} ${top}A${rx} ${ry} 0 0 0 ${right} ${top}` }),
    );

    drawHint();
  }

  // A dotted line showing one good throw, until the first try.
  function drawHint() {
    const { start, basket, g } = room;
    const angle = Math.atan2(basket.top - start.y, basket.right - start.x) / 2 - Math.PI / 4 - 0.12;
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const speed = Physics.perfectSpeed(room, start, direction);
    $("hint").replaceChildren();
    if (thrown || !speed) return;

    const points = [];
    for (let t = 0.08; ; t += 0.02) {
      const x = start.x + direction.x * speed * t;
      const y = start.y + direction.y * speed * t + g * t * t / 2;
      if (x > (basket.left + basket.right) / 2) break;
      points.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    $("hint").append(svg("path", { d: "M" + points.join("L") }));
  }

  function drawBall() {
    $("ball").style.transform =
      `translate(${ball.x}px, ${ball.y}px) rotate(${ball.turn}rad) scale(${room.r / 50})`;
  }

  // ---- Throwing --------------------------------------------------------

  function resetBall() {
    cancelAnimationFrame(frame);
    clearTimeout(resetTimer);
    pointer = null;
    state = "waiting";
    ball = { ...room.start, vx: 0, vy: 0, turn: 0, landed: false, scored: false };
    $("ball").classList.add("waiting");
    drawBall();
  }

  function throwBall(flick) {
    const velocity = Physics.throwVelocity(room, ball, flick, LEVELS[level].help);
    ball.vx = velocity.x;
    ball.vy = velocity.y;
    pointer = null;
    state = "flying";
    thrown = true;
    $("hint").replaceChildren();
    play([392]);

    let last = performance.now();
    let flown = 0;
    let owed = 0;                  // time not yet simulated
    const animate = (now) => {
      const passed = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      flown += passed;
      owed += passed;
      while (owed >= Physics.STEP) {
        owed -= Physics.STEP;
        const wasIn = ball.scored;
        const hit = Physics.advance(ball, room);
        ball.turn += ball.vx / room.r * Physics.STEP;
        if (hit && !wasIn && hit.speed > room.minSpeed * 0.6) {
          play([{ floor: 196, wall: 262, basket: 330 }[hit.surface]]);
        }
        if (state === "flying") {
          if (ball.scored) finishThrow(true);
          else if (Physics.isMiss(ball, room) || flown > LONGEST_THROW) finishThrow(false);
        }
      }
      drawBall();
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
  }

  function finishThrow(success) {
    state = "done";
    score += success ? 1 : -1;
    Kit.drawScoreBar(score);
    if (success) {
      Kit.confetti($("basket-front").getBoundingClientRect(), CONFETTI_PIECES);
      play([523, 659, 784, 1047]);
      announce("In the basket!");
    } else {
      play([330, 294]);
      announce("Missed. Try again.");
    }
    resetTimer = setTimeout(resetBall, success ? 1300 : 900);
  }

  // ---- Fingers and mouse -----------------------------------------------

  function toMap(event) {
    const point = new DOMPoint(event.clientX, event.clientY);
    return point.matrixTransform(map.getScreenCTM().inverse());
  }

  // Finger speed over the last moment, so a pause before letting go isn't a throw.
  function flickSpeed(now) {
    const recent = trace.filter((point) => now - point.time <= FLICK_TIME);
    if (recent.length < 2) return { x: 0, y: 0 };
    const first = recent[0];
    const last = recent[recent.length - 1];
    const seconds = Math.max(0.012, (now - first.time) / 1000);
    return { x: (last.x - first.x) / seconds, y: (last.y - first.y) / seconds };
  }

  // Only a real flick toward the basket is a throw. Anything else is free.
  const isThrow = (flick) => flick.x > 0 && Math.hypot(flick.x, flick.y) >= room.minSpeed;

  // A pressed finger picks up the ball by touching it or sliding onto it.
  function follow(event) {
    if (!room || !(event.buttons & 1)) return;
    const point = toMap(event);
    if (state === "waiting") {
      if (Math.hypot(point.x - ball.x, point.y - ball.y) > room.r * 1.9) return;
      state = "held";
      pointer = event.pointerId;
      trace = [];
      $("ball").classList.remove("waiting");
    }
    if (state !== "held" || event.pointerId !== pointer) return;

    trace.push({ x: point.x, y: point.y, time: event.timeStamp });
    if (trace.length > 60) trace.shift();
    ball.x = Math.min(room.handLimit, Math.max(room.r, point.x));
    ball.y = Math.min(room.floorY - room.r, Math.max(room.r, point.y));
    drawBall();

    // The ball can't be carried to the basket: a fast swipe lets go here.
    if (point.x > room.handLimit) {
      const flick = flickSpeed(event.timeStamp);
      if (isThrow(flick)) throwBall(flick);
    }
  }

  function release(event) {
    if (state !== "held" || event.pointerId !== pointer) return;
    const flick = flickSpeed(event.timeStamp);
    if (event.type === "pointerup" && isThrow(flick)) throwBall(flick);
    else resetBall();
  }

  field.addEventListener("pointerdown", follow);
  window.addEventListener("pointermove", follow);
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  // ---- Rounds ----------------------------------------------------------

  function setUpRoom() {
    room = Physics.makeRoom(field.clientWidth, field.clientHeight, LEVELS[level]);
    drawRoom();
    resetBall();
  }

  Kit.drawLevels(
    LEVELS.map((_, i) => ({ value: i, text: i + 1, label: `Level ${i + 1}` })),
    level,
    (picked) => {
      level = picked;
      store.save("level", picked);
      score = 0;
      Kit.drawScoreBar(score);
      $("confetti").replaceChildren();
      setUpRoom();
    },
  );

  Kit.drawScoreBar(score);
  new ResizeObserver(setUpRoom).observe(field);    // also draws the first room
})();
