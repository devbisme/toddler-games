# Toddler Games

Simple browser games for a three-year-old, written in plain HTML, CSS and
JavaScript. There is no build step and nothing to install.

## Games

| Game | Folder | How it works |
| --- | --- | --- |
| Find the Match | `memory-match/` | Turn over two cards at a time to find matching pictures. |

## Find the Match

- The numbers at the top set how many cards are on the board: 4, 6, 12 or 16.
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
stylesheet and script links in `index.html` and `memory-match/index.html` so
players get the new versions together.

## Add another game

1. Create a folder for it with its own `index.html`.
2. Link `../shared/base.css` for the shared colors and fonts, and add a link
   back to `../`.
3. Copy the `<li>` block in the top-level `index.html` and point it at the new
   folder.
