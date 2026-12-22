# Roland Pangrati

A dark 3D museum for the paintings of Roland Pangrati. Scrolling walks the visitor through the hall, and each work paints itself on arrival.

Next.js, React and three.js. Visitors without WebGL, or who prefer reduced motion, get a plain gallery.

```bash
npm install
npm run dev
```

- `src/lib/works.ts`: the works, their order and their place in the hall
- `src/lib/story.json`: the texts of the story scrolls
- `src/lib/museum.ts`: the hall, the light and the walk
- `src/lib/sakura.ts`: the cherry trees
- `scripts/`: prepares the images and the brush strokes in `public/art`

The paintings, photographs and texts belong to their authors.
