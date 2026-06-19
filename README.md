# A4 Sheet Slicer

A simple web app that turns a long-form cheatsheet PDF into clean A4 printable pages.

It is tuned for study sheets:

- Keeps text sharp by slicing from the original PDF.
- Adds a spiral-binding margin on the left.
- Keeps the right margin tight.
- Uses heading-aware page breaks so points, notes, and images are less likely to be cut awkwardly.
- Removes browser print headers/footers when detected.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Build

```bash
npm run build
```

## Notes

The converter works best with one very tall cheatsheet PDF, like a browser-printed single-page sheet.
