// One-click room layouts. Positions are in meters, default room is 6 (x)
// by 5 (z), origin at floor center. rotation is in degrees (0 = facing +z,
// i.e. toward viewer). Items are clamped inside the room on placement, so
// layouts also work in the smaller room sizes.

export const PRESETS = {
  living: [
    { type: 'rug', x: 0, z: 0.2, rotation: 0 },
    { type: 'sofa', x: -0.4, z: 1.4, rotation: 180 },
    { type: 'coffee-table', x: -0.4, z: 0.2, rotation: 0 },
    { type: 'tv-stand', x: -0.4, z: -2.2, rotation: 0 },
    { type: 'armchair', x: 1.9, z: 0.9, rotation: 225 },
    { type: 'floor-lamp', x: -2.6, z: -2.0, rotation: 0 },
    { type: 'bookshelf', x: -2.75, z: -0.6, rotation: 90 },
    { type: 'plant', x: 2.6, z: -2.1, rotation: 0 },
  ],
  bedroom: [
    { type: 'rug', x: 0.2, z: 0.6, rotation: 0 },
    { type: 'bed', x: -1.2, z: -1.2, rotation: 0 },
    { type: 'floor-lamp', x: -2.6, z: -2.0, rotation: 0 },
    { type: 'bookshelf', x: -2.75, z: 0.4, rotation: 90 },
    { type: 'plant', x: 2.6, z: -2.1, rotation: 0 },
    { type: 'desk-set', x: 1.9, z: -1.6, rotation: 90 },
    { type: 'armchair', x: 1.8, z: 1.3, rotation: 225 },
  ],
  office: [
    { type: 'rug', x: 0.6, z: 0.2, rotation: 0 },
    { type: 'desk-set', x: 0.6, z: -1.7, rotation: 0 },
    { type: 'bookshelf', x: -2.75, z: -1.2, rotation: 90 },
    { type: 'bookshelf', x: -2.75, z: 0.0, rotation: 90 },
    { type: 'plant', x: 2.6, z: -2.1, rotation: 0 },
    { type: 'floor-lamp', x: -2.6, z: 1.9, rotation: 0 },
    { type: 'armchair', x: 2.2, z: 1.2, rotation: 225 },
    { type: 'coffee-table', x: 0.6, z: 0.6, rotation: 0 },
  ],
  dining: [
    { type: 'rug', x: 0, z: 0.2, rotation: 0 },
    { type: 'dining-set', x: 0, z: 0.2, rotation: 0 },
    { type: 'wardrobe', x: 2.7, z: -0.9, rotation: 90 },
    { type: 'bookshelf', x: -2.75, z: -1.2, rotation: 90 },
    { type: 'floor-lamp', x: -2.6, z: 1.9, rotation: 0 },
    { type: 'plant', x: 2.6, z: -2.1, rotation: 0 },
    { type: 'armchair', x: 2.0, z: 1.5, rotation: 225 },
  ],
};
