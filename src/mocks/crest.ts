/** A simple shield crest as an SVG data URL, used for the demo schools' logos. */
export function crest(letters: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 4 L90 16 V48 C90 72 72 88 50 96 C28 88 10 72 10 48 V16 Z" fill="${color}"/><path d="M50 12 L82 22 V48 C82 67 68 80 50 87 C32 80 18 67 18 48 V22 Z" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2.5"/><path d="M30 34 H70" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2"/><text x="50" y="62" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="700" fill="#ffffff">${letters}</text></svg>`
  return `data:image/svg+xml;base64,${btoa(svg)}`
}
