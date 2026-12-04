/* Icône d'onglet : un carré rouge Zenika avec les lettres du logo. */
export function favicon(letters: string): string {
  const size = letters.length > 1 ? 13 : 16;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>` +
    `<rect width='32' height='32' rx='8' fill='#df2147'/>` +
    `<text x='16' y='21.5' font-size='${size}' font-family='sans-serif' font-weight='900' text-anchor='middle' fill='#fff'>${letters}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
