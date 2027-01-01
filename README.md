# Toddler Games

Simple browser games for a three-year-old, written in plain HTML, CSS and
JavaScript. There is no build step and nothing to install.

## Games

| Game | Folder | How it works |
| --- | --- | --- |
| Find the Match | `memory-match/` | Turn over two cards at a time to find matching pictures. |
| Follow the Path | `follow-path/` | Drive a tow truck along a winding desert road to the garage without touching the obstacles. |
| Basket Toss | `basket-toss/` | Throw a ball into a basket, straight in or off the floor or wall. |
| Bubble Pop | `bubble-pop/` | Tap floating bubbles to pop as many as you can before time runs out. |

## Find the Match

- The numbers at the top set how many cards are on the board: 4, 6, 12 or 16.
- Each game puts a different random letter on the face-down side of every card.
  The letters are landmarks; they don't show which cards match.
- Matching cards dissolve in a burst of confetti, leaving their spaces empty.
- The scoring bar shows matches minus mismatches. Each match adds a green
  segment to the right of the black zero line, or removes a red one. Each
  mismatch adds a red segment to the left, or removes a green one.
- The speaker button turns sound on or off.

### Use your own pictures

1. Put the image files in `memory-match/images/` and delete the samples you
   don't want. PNG, JPG, GIF, WebP, SVG and AVIF work. iPhone HEIC photos need
   to be converted to JPG first.
2. Run `python tools/update_images.py` to update the picture list.
3. Commit and push.

Pictures of any shape are scaled to fit the squares without cropping. Each
round picks pictures at random, and you need at least 8 to unlock every level.

Card counts and timing are set at the top of `memory-match/game.js`.

## Follow the Path

- Drag the tow truck along the road to the garage. Every round makes a new road.
- The score climbs from 0 to 100. Keeping to the dashed middle line earns the
  most, the edges earn little, and going off the path earns nothing.
- Touching an obstacle sends the truck back to the road, and the next stretch
  earns no points. The score never goes down.
- Letting go is fine: the truck waits there to be picked up again.
- The numbers at the top set the level. Higher levels have a narrower path,
  more bends and more obstacles.

Path width, bends, obstacles and scoring are set at the top of
`follow-path/game.js`.

## Basket Toss

- Pick up the ball, flick it toward the basket and let go. It can go straight
  in, or bounce off the floor or the wall first.
- The scoring bar shows baskets minus misses, growing green to the right of the
  black zero line or red to the left.
- Dropping the ball or moving it slowly doesn't count as a miss.
- The numbers at the top set the level and restart the score. Higher levels
  have a smaller, higher basket and give less help with aiming.

Basket size, height and aiming help are set at the top of
`basket-toss/game.js`. Gravity and bounciness are in `basket-toss/physics.js`.

## Bubble Pop

- Tap a bubble to pop it. A near miss still counts.
- The yellow bar shows the time left, and the number counts the pops. The clock
  starts at the first pop.
- Bubbles that float away cost nothing. More always come.
- The numbers at the top set the level and start a new round. Higher levels
  have smaller, faster bubbles.

Round time and bubble size, speed and count are set at the top of
`bubble-pop/game.js`.

## Run it on your computer

```
python -m http.server
```

Then open <http://localhost:8000>.

## Publish with GitHub Pages

In the repo on GitHub, go to **Settings > Pages**. Under **Build and
deployment**, choose **Deploy from a branch**, then select `main` and
`/ (root)`. The site appears at `https://<user>.github.io/<repo>/`.

### After changing CSS or JavaScript

Browsers keep saved copies of these files. Raise the `?v=` number on the
stylesheet and script links in every `index.html` so players get the new versions together.

## Add another game

1. Create a folder for it with its own `index.html`.
2. Copy the toolbar, win screen and links from an existing game's `index.html`.
   `shared/base.css` has the colors and fonts, `shared/game.css` the toolbar and
   win screen, and `shared/kit.js` the sounds, level buttons and confetti.
3. Copy the `<li>` block in the top-level `index.html` and point it at the new
   folder.
