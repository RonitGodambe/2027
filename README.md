# Happy New Year 2027

A one-screen cinematic greeting, wished with love by [Ronit Godambe](https://ronitgodambe.github.io/Portfolio/).

## Publish on GitHub Pages
1. Create a repository and upload **the contents of this folder** (so `index.html` is at the top level).
2. Go to **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
3. Open the address GitHub shows after a minute or two.

## Run locally
The code uses JavaScript modules, so double-clicking `index.html` will not work. Run a small server instead:

    python3 -m http.server 8000

Then open http://localhost:8000

## Controls
- Click or tap anywhere to launch a firework (Space or Enter also works).
- Move the pointer to tilt the camera and push the particles.
- The button at top right turns sound on. It is off by default.

## Files
    index.html           page and wording
    css/style.css        layout and typography
    js/main.js           layout, opening sequence, interaction
    js/swarm.js          particles that assemble the words
    js/fireworks.js      fireworks shaders and burst patterns
    js/lettering.js      3D gold text and reflection
    js/environment.js    sky, light rays, stars, dust, energy core
    js/sound.js          synthesised sound effects
    js/glyphs.js         letter outlines (only the letters in the 3D title)
    vendor/, fonts/      local copies of the libraries and fonts

Note: `js/glyphs.js` holds only the characters of "HAPPY NEW YEAR 2027". Other 3D wording would need new outlines.

## Credits
Three.js (MIT), GSAP (GreenSock standard licence, https://gsap.com/standard-license), Cinzel and Cormorant Garamond (SIL OFL). Licence texts are in `licenses/`.
