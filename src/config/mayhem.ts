// Mayhem: short interactive team attacks. `legs` are ball flights between hitters,
// positions are [distance from the attacked goal line, height, lateral z].
// Hitting SHOOT as the ball reaches each hitter raises quality.
export interface MayhemLeg { to: [number, number, number]; dur: number; arc: number; via?: 'wall'; who: number }
export interface MayhemDef { id: string; name: string; tag: string; legs: MayhemLeg[]; finish: 'volley' | 'bicycle' | 'power' | 'curve' | 'firsttime'; speed: number; dark?: boolean; quake?: boolean; ghosts?: boolean; cam: 'low' | 'side' | 'high' }
export const MAYHEM: MayhemDef[] = [
  { id: 'wrecking_ball', name: 'THE WRECKING BALL', tag: 'WALL TO WALL', finish: 'volley', speed: 33, cam: 'low', legs: [
    { to: [10, 1.4, 9.8], dur: 0.42, arc: 0.2, via: 'wall', who: 0 }, { to: [9, 0.9, 5], dur: 0.36, arc: 0.3, who: 1 },
    { to: [8, 1.8, -9.8], dur: 0.5, arc: 0.2, via: 'wall', who: 1 }, { to: [7.5, 1.05, -1.2], dur: 0.55, arc: 0.5, who: 2 }] },
  { id: 'blackout', name: 'BLACKOUT', tag: "LIGHTS OUT", finish: 'firsttime', speed: 33, dark: true, cam: 'side', legs: [
    { to: [13, 0.17, 6], dur: 0.34, arc: 0, who: 1 }, { to: [9.5, 0.17, -5.5], dur: 0.42, arc: 0, who: 2 }, { to: [11, 0.17, 1], dur: 0.34, arc: 0, who: 0 }, { to: [7, 0.17, 3], dur: 0.36, arc: 0, who: 1 }] },
  { id: 'sky_high', name: 'SKY HIGH', tag: 'NO CEILING', finish: 'bicycle', speed: 31, cam: 'low', legs: [
    { to: [11, 0.6, 4], dur: 0.4, arc: 0.6, who: 1 }, { to: [8, 3.0, 0.5], dur: 0.95, arc: 1.6, who: 2 }] },
  { id: 'ricochet', name: 'RICOCHET', tag: 'COUNT THE WALLS', finish: 'firsttime', speed: 34, cam: 'high', legs: [
    { to: [12, 0.7, 9.8], dur: 0.36, arc: 0.1, via: 'wall', who: 0 }, { to: [18.8, 0.9, 4.5], dur: 0.3, arc: 0.1, via: 'wall', who: 0 }, { to: [11, 0.8, -9.8], dur: 0.44, arc: 0.1, via: 'wall', who: 0 }, { to: [8.5, 0.5, 0], dur: 0.42, arc: 0.3, who: 2 }] },
  { id: 'earthquake', name: 'EARTHQUAKE', tag: 'MIND THE CRACKS', finish: 'power', speed: 37, quake: true, cam: 'low', legs: [
    { to: [13, 0.17, 3.5], dur: 0.4, arc: 0, who: 1 }, { to: [11, 0.17, 0], dur: 0.5, arc: 0, who: 2 }] },
  { id: 'afterimage', name: 'THE AFTERIMAGE', tag: 'WHICH ONE?', finish: 'curve', speed: 30, ghosts: true, cam: 'side', legs: [
    { to: [12, 0.17, 3], dur: 0.36, arc: 0, who: 0 }, { to: [10.5, 0.17, -2.4], dur: 0.38, arc: 0, who: 0 }, { to: [8.5, 0.17, 2], dur: 0.4, arc: 0, who: 0 }] },
];
export const MAYHEM_TIMING = { window: 0.14, perfect: 0.06, counterWindow: 0.13, intro: 0.75 };
