// Character records (binding: ARCHITECTURE.md "Characters"). The session's characters() returns the same data; keep them equal.
export const CHARACTERS = [
  { id: 'super-colby', name: 'Super Colby', role: 'player', species: 'orange tabby cat', heightM: 1.0,
    palette: { fur: '#e07a2f', ink: '#1a1420', eye: '#7ec8e3' } },
  { id: 'dumb-bunny', name: 'Dumb Bunny', role: 'companion', species: 'rubber-face plush rabbit', heightM: 0.9,
    palette: { fur: '#f4e4c4', ink: '#2a241c', nose: '#e07070' } },
  { id: 'perring-parkway-pete', name: 'Perring Parkway Pete', role: 'boss', species: 'road-rage rat', heightM: 1.7,
    palette: { fur: '#6b5344', ink: '#1a1210', eye: '#c42828', scrap: '#8a8f98' } },
];

export function characterById(id) { return CHARACTERS.find((c) => c.id === id) || null; }
