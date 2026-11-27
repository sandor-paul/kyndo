# kyndo — join the waitlist

*the light that keeps the memories alive*

A one-page waitlist site: a sheet of paper on a table under a warm lamp. The photos drop onto the table and can be dragged around; the film roll plays its clips on hover and opens full screen on click. Press **join the waitlist** and a letter slides up to fill in.

## See it

Live: https://sandor-paul.github.io/kyndo/

Or run it on your own computer (any static server works):

```sh
python3 -m http.server 4173
# then open http://127.0.0.1:4173
```

Add `?reset` to the address to forget that you already joined.

## Files

- `index.html`, `styles.css`, `script.js` — the page
- `crumple.js` — the WebGL crumple-into-a-ball effect (switch it on with `SEND_EFFECT = 'crumple'` in `script.js`)
- `assets/optimized/` — the web-sized images, clips and fonts the page uses
- `assets/Movables/`, `assets/videos/`, … — originals

Sign-ups aren't stored anywhere yet: set `WAITLIST_ENDPOINT` in `script.js`.
