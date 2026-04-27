# Vibes Demo (Next.js)

Modernized Vibes demo with a mobile-first map UI.

## Included Features

- Map-centric vibe creation by tapping anywhere on the map
- Ephemeral vibes that expire after 12 hours
- Expired vibes can be converted to memories
- Attendee participation (`I'm Going`)
- Media contributions on memories
- Heatmap overlay for active vibe density (always on)
- Avatar + name shown for each vibe

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Main Files

- `src/app/page.tsx` - app entry page
- `src/components/vibes-map.tsx` - map, vibe, memory, and heatmap behavior
- `src/app/globals.css` - mobile-first app styling

## Notes

- Current demo persistence uses browser local storage.
- For production backend wiring, use the existing schema from `../vibes-demo/supabase-schema.sql`.
