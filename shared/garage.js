// What a rider can buy with delivery earnings. Play money only.
export const UPGRADES = [
  { id: 'engine', name: 'Engine', line: 'Higher top speed, quicker pull', prices: [150, 400, 900], gains: ['59 km/h', '65 km/h', '72 km/h'], stock: '54 km/h' },
  { id: 'tyres', name: 'Tyres and brakes', line: 'Shorter stops, better grip in the rain', prices: [120, 320, 750], gains: ['Grippy', 'Rain-ready', 'Glued down'], stock: 'Worn in' },
  { id: 'box', name: 'Cushioned box', line: 'Less spills when you hit something', prices: [120, 320, 750], gains: ['25% softer', '45% softer', '60% softer'], stock: 'Plain foam' },
  { id: 'lamp', name: 'Headlamp', line: 'See further on night rides', prices: [80, 200, 450], gains: ['Bright', 'Brighter', 'Floodlight'], stock: 'Dim bulb' },
];
export const PAINTS = [
  { id: 'pearl', name: 'Pearl', hex: '#e9edf5', price: 0 }, { id: 'mirchi', name: 'Mirchi red', hex: '#c42a22', price: 100 }, { id: 'nimbu', name: 'Nimbu', hex: '#d7f23a', price: 100 },
  { id: 'samundar', name: 'Samundar teal', hex: '#0f8a8c', price: 150 }, { id: 'jamun', name: 'Jamun', hex: '#5a2a78', price: 150 }, { id: 'kaala', name: 'Kaala', hex: '#1d1f26', price: 250 },
];
export const STOCK = { engine: 0, tyres: 0, box: 0, lamp: 0 };
/** How the levels change the ride. */
export const tune = l => ({
  top: [15, 16.5, 18, 20][l.engine], pull: [6.2, 7, 7.9, 9][l.engine], brake: [7.2, 8, 8.8, 9.6][l.tyres], turn: [1.95, 2.02, 2.1, 2.18][l.tyres],
  wet: [.52, .68, .82, .95][l.tyres], cushion: [0, .25, .45, .6][l.box], lamp: [1, 1.5, 2.1, 3][l.lamp],
});
/** Fixed scores to chase, so the board is worth climbing on day one. */
export const HOUSE = [['Tiffin Tai', 120], ['Signal Sameer', 260], ['Bandra Bijli', 450], ['Horn-OK Hema', 700], ['Phataphat Phiroz', 1100]];
