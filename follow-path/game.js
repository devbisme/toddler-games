(() => {
  "use strict";

  // ---- Settings you may want to change --------------------------------
  const LEVELS = [                 // width is the path's width on a phone, in pixels
    { bends: 2, width: 72, obstacles: 5 },
    { bends: 3, width: 60, obstacles: 8 },
    { bends: 5, width: 50, obstacles: 12 },
  ];
  const PERFECT_ZONE = 0.35;       // full points within this share of the half-width
  const BUMP_COST = 5;             // points of path that can't be earned after a bump
  const CONFETTI_PIECES = 144;
  // ---------------------------------------------------------------------

  const POINTS = 100;              // the path is cut into 100 steps worth a point each
  const OBSTACLE_KINDS = ["rock", "tree", "mushroom", "cactus"];
  const SCALE_NOTES = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880];

  const { $, between, play, announce } = Kit;
  const store = Kit.store("follow-path");
  const map = $("map");
  const field = $("field");
  const duck = $("duck");

  let level = LEVELS[Number(store.load("level"))] ? Number(store.load("level")) : 0;
  let world = null;                // the current map; see buildWorld
  let position = { x: 0, y: 0 };   // where the duck is
  let reached = 0;                 // furthest step along the path
  let score = 0;
  let noPointsUntil = 0;           // steps up to here earn nothing after a bump
  let pointer = null;              // id of the finger holding the duck
  let hopping = false;
  let finished = false;
  let trail = null;                // the blue line being drawn
  let timers = [];

  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function later(action, delay) {
    timers.push(setTimeout(action, delay));
  }

  function svg(name, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  const toPathData = (points) =>
    "M" + points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L");

  // ---- Making a map ----------------------------------------------------

  // A smooth curve through all the given points (Catmull-Rom spline).
  function smooth(points) {
    const curve = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] || points[i];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;
      for (let step = 0; step < 40; step++) {
        const t = step / 40;
        const blend = (a, b, c, d) => 0.5 * (
          2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t
        );
        curve.push({ x: blend(p0.x, p1.x, p2.x, p3.x), y: blend(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    curve.push(points[points.length - 1]);
    return curve;
  }

  // Pick evenly spaced points along a curve.
  function evenSteps(curve, count) {
    const lengths = [0];
    for (let i = 1; i < curve.length; i++) {
      lengths.push(lengths[i - 1] + distance(curve[i - 1], curve[i]));
    }
    const total = lengths[lengths.length - 1];
    const steps = [];
    let i = 1;
    for (let step = 0; step <= count; step++) {
      const target = total * step / count;
      while (i < curve.length - 1 && lengths[i] < target) i++;
      const t = (target - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      steps.push({
        x: curve[i - 1].x + (curve[i].x - curve[i - 1].x) * t,
        y: curve[i - 1].y + (curve[i].y - curve[i - 1].y) * t,
      });
    }
    return { steps, total };
  }

  // Wind from one end of the screen to the other, swinging side to side.
  // Upright screens go bottom to top so a hand doesn't cover the way ahead.
  function makePath(width, height, pathWidth, bends) {
    const upright = height >= width;
    const long = upright ? height : width;
    const wide = upright ? width : height;
    const endMargin = pathWidth * 0.9;
    const sideMargin = pathWidth * 0.75;
    const swing = Math.max(0, wide / 2 - sideMargin);
    const gap = (long - 2 * endMargin) / (bends + 1);
    let side = Math.random() < 0.5 ? -1 : 1;

    const points = [];
    for (let i = 0; i <= bends + 1; i++) {
      const isEnd = i === 0 || i === bends + 1;
      const along = endMargin + gap * i + (isEnd ? 0 : gap * between(-0.12, 0.12));
      const across = wide / 2 + swing * (isEnd ? between(-0.6, 0.6) : side * between(0.65, 1));
      if (!isEnd) side = -side;
      points.push(upright ? { x: across, y: height - along } : { x: along, y: across });
    }
    return smooth(points);
  }

  // True if two different parts of the path run too close together.
  function pinches({ steps, total }, pathWidth) {
    const apart = Math.ceil(pathWidth * 2.2 / (total / POINTS));
    for (let i = 0; i < steps.length; i += 2) {
      for (let j = i + apart; j < steps.length; j += 2) {
        if (distance(steps[i], steps[j]) < pathWidth * 1.25) return true;
      }
    }
    return false;
  }

  // Obstacles always sit outside the path, so staying on it is always safe.
  function placeObstacles(width, height, pathWidth, curve, steps, count) {
    const half = pathWidth / 2;
    const spots = [];
    for (let i = 0; i < 700; i++) {
      const r = pathWidth * between(0.4, 0.62);
      const spot = { x: between(r, width - r), y: between(r, height - r), r };
      const room = Math.min(...curve.map((p) => distance(p, spot))) - half - r;
      const ends = Math.min(distance(spot, steps[0]), distance(spot, steps[POINTS]));
      if (room < 4 || ends < pathWidth * 1.1 + r) continue;
      spot.order = room + between(0, pathWidth);   // prefer spots beside the path
      spots.push(spot);
    }
    const chosen = [];
    for (const spot of spots.sort((a, b) => a.order - b.order)) {
      if (chosen.length === count) break;
      if (chosen.every((other) => distance(other, spot) > other.r + spot.r + 6)) chosen.push(spot);
    }
    return chosen;
  }

  function buildWorld() {
    const width = field.clientWidth;
    const height = field.clientHeight;
    const settings = LEVELS[level];
    const scale = Math.min(1.7, Math.max(0.65, Math.min(width, height) / 366));
    const pathWidth = settings.width * scale;

    let curve, even;
    for (let attempt = 0, bends = settings.bends; attempt < 120; attempt++) {
      if (attempt % 40 === 39 && bends > 1) bends--;   // too cramped: use fewer bends
      curve = makePath(width, height, pathWidth, bends);
      even = evenSteps(curve, POINTS);
      if (!pinches(even, pathWidth)) break;
    }
    const { steps, total } = even;
    const obstacles = placeObstacles(width, height, pathWidth, curve, steps, settings.obstacles);
    return { width, height, scale, pathWidth, half: pathWidth / 2, curve, steps, total, obstacles };
  }

  function drawWorld() {
    const { width, height, pathWidth, curve, steps, obstacles } = world;
    map.setAttribute("viewBox", `0 0 ${width} ${height}`);

    const line = toPathData(curve);
    const pond = steps[POINTS];
    const water = svg("g", { transform: `translate(${pond.x} ${pond.y}) scale(${pathWidth / 60})` });
    water.append(
      svg("ellipse", { class: "water", rx: 50, ry: 42 }),
      svg("path", { class: "ripple", d: "M-30-12q8-7 16 0t16 0M-4 20q8-7 16 0t16 0" }),
      svg("ellipse", { class: "lily", cx: -24, cy: 14, rx: 11, ry: 8 }),
      svg("ellipse", { class: "lily", cx: 26, cy: -16, rx: 10, ry: 7 }),
    );
    $("ground").replaceChildren(
      svg("path", { class: "path-edge", d: line, "stroke-width": pathWidth }),
      svg("path", { class: "path-sand", d: line, "stroke-width": pathWidth - 8 }),
      svg("path", { class: "path-middle", d: line }),
      water,
    );

    let kind = Math.floor(Math.random() * OBSTACLE_KINDS.length);
    $("obstacles").replaceChildren(...obstacles
      .sort((a, b) => a.y - b.y)
      .map((spot) => {
        spot.element = svg("g", { class: "obstacle" });
        spot.element.append(svg("use", {
          href: `#${OBSTACLE_KINDS[kind++ % OBSTACLE_KINDS.length]}`,
          transform: `translate(${spot.x} ${spot.y}) scale(${spot.r / 50})`,
        }));
        return spot.element;
      }));
  }

  // ---- Score -----------------------------------------------------------

  function drawScore() {
    const points = Math.round(score);
    $("meter-fill").style.width = `${score / POINTS * 100}%`;
    $("points").textContent = points;
    $("score").setAttribute("aria-label", `Score: ${points}`);
  }

  // 1 near the middle of the path, falling to 0 at its edge.
  function closeness(offset) {
    const share = offset / world.half;
    return Math.min(1, Math.max(0, (1 - share) / (1 - PERFECT_ZONE)));
  }

  // ---- Moving the duck -------------------------------------------------

  function placeDuck(point) {
    const dx = point.x - position.x;
    if (Math.abs(dx) > 0.5) {
      $("duck-turn").setAttribute("transform", dx > 0 ? "scale(-1 1)" : "scale(1 1)");
    }
    position = { x: point.x, y: point.y };
    duck.style.transform =
      `translate(${point.x}px, ${point.y}px) scale(${world.pathWidth / 78})`;
  }

  function extendTrail(point) {
    if (!trail) {
      const element = svg("path", { class: "trail", "stroke-width": world.pathWidth * 0.2 });
      $("ground").insertBefore(element, $("ground").lastElementChild);
      trail = { element, points: [] };
    }
    trail.points.push({ x: point.x, y: point.y });
    trail.element.setAttribute("d", toPathData(trail.points));
  }

  // Send the duck back to the furthest point it has reached on the path.
  function hopBack() {
    pointer = null;
    trail = null;
    hopping = true;
    duck.classList.add("hopping");
    placeDuck(world.steps[reached]);
    later(() => {
      hopping = false;
      duck.classList.remove("hopping");
    }, 380);
  }

  function bump(obstacle) {
    noPointsUntil = reached + BUMP_COST;
    obstacle.element.classList.remove("bumped");
    obstacle.element.getBoundingClientRect();      // restart the shake
    obstacle.element.classList.add("bumped");
    play([196, 165]);
    announce("Bump! Try again.");
    hopBack();
  }

  function finish() {
    finished = true;
    pointer = null;
    duck.classList.add("hopping");
    placeDuck(world.steps[POINTS]);
    const box = $("ground").lastElementChild.getBoundingClientRect();
    Kit.confetti(box, CONFETTI_PIECES);
    play([523, 659, 784, 1047, 784, 1047]);
    announce(`You did it! Score: ${Math.round(score)}`);
    later(() => {
      $("win").hidden = false;
      $("again").focus({ preventScroll: true });
    }, 1500);
  }

  // Move one small step. Returns false when the duck stops following.
  function step(point) {
    const { steps, total, obstacles, half, pathWidth } = world;
    const hit = obstacles.find((spot) => distance(spot, point) < spot.r);
    if (hit) {
      bump(hit);
      return false;
    }

    // Only look a little way ahead, so cutting across a bend doesn't count.
    const last = Math.min(POINTS, reached + Math.ceil(pathWidth * 1.2 / (total / POINTS)));
    let nearest = 0;
    let offset = Infinity;
    for (let i = 0; i <= last; i++) {
      const d = distance(steps[i], point);
      if (d < offset) {
        offset = d;
        nearest = i;
      }
    }
    if (offset > half * 3) {                       // wandered off
      hopBack();
      return false;
    }

    placeDuck(point);
    extendTrail(point);
    if (nearest > reached) {
      const before = Math.floor(score / 10);
      for (let i = reached + 1; i <= nearest; i++) {
        if (i > noPointsUntil) score += closeness(offset);
      }
      reached = nearest;
      drawScore();
      const after = Math.min(9, Math.floor(score / 10));
      if (after > before) play([SCALE_NOTES[after]]);
    }
    if (reached >= POINTS) {
      finish();
      return false;
    }
    return true;
  }

  // Fingers can jump a long way between events, so walk there in small steps.
  function moveTo(target) {
    const start = position;
    const count = Math.max(1, Math.ceil(distance(start, target) / 4));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const point = {
        x: start.x + (target.x - start.x) * t,
        y: start.y + (target.y - start.y) * t,
      };
      if (!step(point)) return;
    }
  }

  // ---- Fingers, mouse and keyboard -------------------------------------

  function toMap(event) {
    const point = new DOMPoint(event.clientX, event.clientY);
    return point.matrixTransform(map.getScreenCTM().inverse());
  }

  // A pressed finger picks up the duck by touching it or sliding onto it.
  // Other fingers, or a resting palm, are ignored.
  function follow(event) {
    if (!world || finished || hopping || !(event.buttons & 1)) return;
    const point = toMap(event);
    if (pointer === null) {
      if (distance(point, position) > world.pathWidth * 0.75) return;
      pointer = event.pointerId;
      duck.classList.remove("waiting");
    }
    if (event.pointerId === pointer) moveTo(point);
  }

  function release(event) {
    if (event.pointerId !== pointer) return;
    pointer = null;
    // Let go off the path? Put the duck back on it.
    if (distance(position, world.steps[reached]) > world.half) hopBack();
  }

  field.addEventListener("pointerdown", follow);
  window.addEventListener("pointermove", follow);
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  document.addEventListener("keydown", (event) => {
    const move = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    }[event.key];
    if (!move || !world || finished || hopping) return;
    event.preventDefault();
    duck.classList.remove("waiting");
    const reach = world.pathWidth * 0.15;
    moveTo({ x: position.x + move[0] * reach, y: position.y + move[1] * reach });
  });

  // ---- Rounds ----------------------------------------------------------

  function newGame() {
    timers.forEach(clearTimeout);
    timers = [];
    reached = 0;
    score = 0;
    noPointsUntil = 0;
    pointer = null;
    hopping = false;
    finished = false;
    trail = null;
    $("win").hidden = true;
    $("confetti").replaceChildren();

    world = buildWorld();
    drawWorld();
    duck.classList.remove("hopping");
    duck.classList.add("waiting");
    position = world.steps[0];
    const ahead = world.steps[8].x > position.x;
    $("duck-turn").setAttribute("transform", ahead ? "scale(-1 1)" : "scale(1 1)");
    placeDuck(position);
    drawScore();
  }

  Kit.drawLevels(
    LEVELS.map((_, i) => ({ value: i, text: i + 1, label: `Level ${i + 1}` })),
    level,
    (picked) => {
      level = picked;
      store.save("level", picked);
      newGame();
    },
  );
  $("again").addEventListener("click", newGame);

  // Draws the first map too. If the screen turns mid-game, the map keeps its
  // shape and shrinks to fit; otherwise make one for the new screen shape.
  new ResizeObserver(() => {
    if (reached === 0 && pointer === null) newGame();
  }).observe(field);
})();
