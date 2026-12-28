# Portfolio

A static site. GitHub Pages serves these files as they are, with no build step.

## Publish

1. Create a public repository named `USERNAME.github.io`, using your own GitHub username.
2. Copy everything in this folder into it, then:

   ```
   git init -b main
   git add .
   git commit -m "Portfolio"
   git remote add origin git@github.com:USERNAME/USERNAME.github.io.git
   git push -u origin main
   ```

3. In the repository, open Settings, then Pages, and check that the source is the `main` branch, root folder.
4. In `index.html`, change `og:image` to the full URL of `assets/preview.jpg` so shared links show a picture.

## Edit

- Words, papers and links: `index.html`
- Colors and layout: `styles.css`
- 3D scene: `src/street.js` (the avenue), `src/clouds.js` (the platforms), `src/echoes.js` (one hologram per project), `src/main.js` (camera and scrolling). The `KEYS` table at the top of each world sets how light changes along the scroll. After changing these, run `npm install` once and then `npm run build`.

Each project is a `<section class="stop">` in `index.html`, matched in order with `STATIONS` in `src/echoes.js`. Add or remove them in pairs, and update the `.route` list.

The look is chosen by `data-theme` on the `<html>` tag, together with its own `styles.css` and font.

## Credits

three.js (MIT), Saira and Oxanium typefaces (SIL OFL 1.1), Stanford bunny (Stanford 3D Scanning Repository), Utah teapot (Martin Newell).
