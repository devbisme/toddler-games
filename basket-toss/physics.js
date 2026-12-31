// How the ball moves. Nothing here touches the page: positions are in pixels,
// speeds in pixels per second, and y grows downward.

const Physics = (() => {
  "use strict";

  const STEP = 1 / 240;            // seconds per calculation step

  // Share of speed kept after hitting each surface
  const BOUNCE = { floor: 0.8, wall: 0.55, basket: 0.45, inside: 0.25 };

  // Lay out the room for a screen size. The wall is on the right, with the
  // basket fixed to it so that a ball bouncing off the wall can drop in.
  function makeRoom(width, height, level) {
    const r = Math.min(46, Math.max(16, Math.min(width, height) * 0.07));
    const floorY = height - Math.max(18, height * 0.05);
    const wallX = width - 14;
    const g = 1.9 * Math.max(floorY, width * 0.6);

    const basketTop = floorY - floorY * level.basketHeight;
    const basket = {
      left: wallX - r * level.basketWidth,
      right: wallX,
      top: basketTop,
      bottom: Math.min(basketTop + r * 3, floorY - 4),
      taper: r * 0.5,
    };
    const start = { x: Math.max(r * 2, width * 0.15), y: floorY - Math.max(r * 3, floorY * 0.18) };

    return {
      width, height, r, floorY, wallX, g, basket, start,
      handLimit: Math.min(basket.left - r * 2.5, width * 0.42),   // carry no closer than this
      minSpeed: Math.sqrt(g * floorY) * 0.25,
      maxSpeed: Math.max(1.1 * Math.sqrt(2 * g * floorY), 1.15 * Math.sqrt(g * width)),
    };
  }

  // The speed that sends a ball thrown in this direction straight into the
  // basket, or null if no speed would.
  function perfectSpeed(room, from, direction) {
    const { basket, g } = room;
    const dx = (basket.left + basket.right) / 2 - from.x;
    const rise = from.y - basket.top;
    if (direction.x <= 0) return null;
    const slope = -direction.y / direction.x;
    if (slope <= 2 * rise / dx) return null;       // would pass on the way up
    const drop = dx * slope - rise;
    if (drop <= 0) return null;
    return Math.sqrt(g * dx * dx * (1 + slope * slope) / (2 * drop));
  }

  // Turn a flick into a throw. When one speed would send it straight in, the
  // flick is nudged toward that speed. help runs from 0 (none) to 1 (a sure
  // thing); more help also corrects flicks that are further off.
  function throwVelocity(room, from, flick, help) {
    const flickSpeed = Math.hypot(flick.x, flick.y);
    const direction = { x: flick.x / flickSpeed, y: flick.y / flickSpeed };
    let speed = Math.min(flickSpeed, room.maxSpeed);
    if (direction.y > 0) return bounceVelocity(room, from, direction, speed, help);
    const perfect = perfectSpeed(room, from, direction);
    if (perfect && Math.abs(speed / perfect - 1) < help * 1.5) {
      speed += (perfect - speed) * help;
    }
    return { x: direction.x * speed, y: direction.y * speed };
  }

  // For a throw down at the floor: try slightly different angles and speeds,
  // and use the one closest to the flick that ends up in the basket. If none
  // does, the throw is left alone.
  function bounceVelocity(room, from, direction, speed, help) {
    const angle = Math.atan2(direction.y, direction.x);
    const maxTurn = help * 0.7;                    // radians
    const velocity = (turn, power) => ({
      x: Math.cos(angle + turn) * power,
      y: Math.sin(angle + turn) * power,
    });
    const tries = [];
    for (let i = -8; i <= 8; i++) {
      for (let j = -6; j <= 6; j++) {
        const turn = maxTurn * i / 8;
        const power = Math.min(room.maxSpeed, speed * (1 + help * 0.8 * j / 6));
        if (angle + turn > 0.05 && angle + turn < 1.5) {
          tries.push({ turn, power, change: Math.abs(i / 8) + Math.abs(j / 6) });
        }
      }
    }
    tries.sort((a, b) => a.change - b.change);
    const good = tries.find(({ turn, power }) => goesIn(room, from, velocity(turn, power)));
    return good ? velocity(good.turn, good.power) : velocity(0, speed);
  }

  function goesIn(room, from, velocity) {
    const ball = { x: from.x, y: from.y, vx: velocity.x, vy: velocity.y };
    for (let time = 0; time < 5; time += STEP) {
      advance(ball, room);
      if (ball.scored) return true;
      if (isMiss(ball, room)) return false;
    }
    return false;
  }

  // Bounce the ball off a line from a to b. Returns the impact speed.
  function hitLine(ball, r, a, b, keep) {
    const lx = b.x - a.x;
    const ly = b.y - a.y;
    const t = Math.min(1, Math.max(0,
      ((ball.x - a.x) * lx + (ball.y - a.y) * ly) / (lx * lx + ly * ly)));
    const nx = ball.x - (a.x + lx * t);
    const ny = ball.y - (a.y + ly * t);
    const gap = Math.hypot(nx, ny);
    if (gap >= r || gap === 0) return 0;
    const ux = nx / gap;
    const uy = ny / gap;
    ball.x += ux * (r - gap);
    ball.y += uy * (r - gap);
    const into = -(ball.vx * ux + ball.vy * uy);
    if (into <= 0) return 0;
    ball.vx += ux * into * (1 + keep);
    ball.vy += uy * into * (1 + keep);
    return into;
  }

  // Move the ball one step. Returns the hardest hit as { surface, speed },
  // or null if it touched nothing. Sets ball.scored when it drops in.
  function advance(ball, room) {
    const { r, floorY, wallX, basket, g } = room;
    let hit = null;
    const note = (surface, speed) => {
      if (speed > 0 && (!hit || speed > hit.speed)) hit = { surface, speed };
    };

    ball.vy += g * STEP;
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;

    if (ball.y > floorY - r) {
      note("floor", ball.vy);
      ball.y = floorY - r;
      ball.vy = -Math.abs(ball.vy) * BOUNCE.floor;
      ball.vx *= 0.985;
      ball.landed = true;
    }
    if (ball.x > wallX - r) {
      note("wall", ball.vx);
      ball.x = wallX - r;
      ball.vx = -Math.abs(ball.vx) * (ball.scored ? BOUNCE.inside : BOUNCE.wall);
    }
    if (ball.x < r) {                              // left edge of the screen
      note("wall", -ball.vx);
      ball.x = r;
      ball.vx = Math.abs(ball.vx) * BOUNCE.wall;
    }

    const keep = ball.scored ? BOUNCE.inside : BOUNCE.basket;
    const corner = { x: basket.left + basket.taper, y: basket.bottom };
    note("basket", hitLine(ball, r, { x: basket.left, y: basket.top }, corner, keep));
    note("basket", hitLine(ball, r, corner, { x: basket.right, y: basket.bottom }, keep));

    if (!ball.scored && ball.x > basket.left && ball.y > basket.top + r * 0.3 &&
        ball.y < basket.bottom) {
      ball.scored = true;
      ball.vx *= 0.4;
    }
    return hit;
  }

  // True once the ball has landed and can no longer bounce above the basket.
  function isMiss(ball, room) {
    const peak = ball.y - ball.vy * ball.vy / (2 * room.g);
    return !ball.scored && ball.landed && peak > room.basket.top;
  }

  return { STEP, makeRoom, perfectSpeed, throwVelocity, advance, isMiss };
})();
