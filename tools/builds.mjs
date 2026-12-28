// The body types in the game and the poses their clothes are draped in.
// Players get the nearest body type for their height and weight.
export const BUILDS = {
  lean: { muscle: 0.7, weight: 0.36, height: 0.55, ideal: 0.75 },
  athletic: { muscle: 0.8, weight: 0.5, height: 0.58, ideal: 0.7 },
  strong: { muscle: 0.98, weight: 0.64, height: 0.6, ideal: 0.65 },
  big: { muscle: 0.8, weight: 0.8, height: 0.6, ideal: 0.5 },
  heavy: { muscle: 0.55, weight: 0.97, height: 0.55, ideal: 0.3 },
  tall: { muscle: 0.7, weight: 0.44, height: 0.95, ideal: 0.75 },
};
export const RACE = { caucasian: 0.5, african: 0.4, asian: 0.1 }, AGE = 0.54;
export const recipe = (name) => ({ race: RACE, age: AGE, ...BUILDS[name] });
// Poses for the folds: the first one is how the clothes hang by default.
export const SHIRT = ['stand', 'set', 'stance', 'contact', 'finish', 'cocked', 'release', 'follow', 'ready', 'run0', 'run1', 'joy', 'crouch', 'hip', 'bat'];
export const PANTS = ['stand', 'set', 'stance', 'contact', 'knee', 'cocked', 'release', 'ready', 'run0', 'run1', 'crouch'];
