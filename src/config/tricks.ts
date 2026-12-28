// Data for every freestyle move. Tricks move the real ball: each `ball` entry is a
// physical touch that launches it so it arrives at a spot (relative to where the
// player will be) at a given time. Between touches it is free, and stealable.
//
// Offsets are [forward, up, side]. `side` is signed by the direction the trick was
// performed, so one entry covers both left and right versions.

export interface BallTouch {
  t: number; // when the body part meets the ball
  to: [number, number, number];
  at: number; // arrival time
  part?: 'foot' | 'heel' | 'sole' | 'knee' | 'chest' | 'head' | 'neck' | 'shoulder' | 'wall';
  stick?: boolean; // ball rests on the body until `at` (stalls only)
}
export interface TrickDef {
  id: string;
  name: string;
  tier: 0 | 1 | 2;
  /** Right-stick gesture. F/B = towards/away from facing, S = side, O = opposite side, C = circle */
  gesture: string;
  mod?: boolean; // hold the trick modifier
  how: string; // plain-language instruction
  dur: number;
  cancel: number; // earliest time a new input can take over
  style: number;
  risk: number; // 0..1, chance-free: scales how exposed the ball is and recovery on failure
  power: number; // how hard it is to read, against awareness
  beat: [number, number]; // defenders committing in this window get beaten
  counter: [number, number]; // a tackle landing here wins the ball cleanly
  exit: number; // exit angle in degrees towards the trick side
  burst: number; // exit speed m/s
  slow: number; // speed multiplier during the move
  ball: BallTouch[];
  req?: { air?: boolean; wall?: boolean; near?: number; moving?: boolean; still?: boolean; mate?: boolean; level?: number };
  hop?: number; // jump height
  setup?: 'shot' | 'pass'; // ends with an automatic finish
}

const T = (t: TrickDef) => t;
export const TRICKS: TrickDef[] = [
  // ---------------------------------------------------------------- BASIC
  T({ id: 'stepover', name: 'STEP-OVER', tier: 0, gesture: 'S', how: 'Flick sideways', dur: 0.42, cancel: 0.3, style: 100, risk: 0.15, power: 0.42, beat: [0.1, 0.42], counter: [0, 0.1], exit: -28, burst: 7, slow: 0.75,
    ball: [{ t: 0.3, to: [1.0, 0, -0.55], at: 0.62 }] }),
  T({ id: 'double_stepover', name: 'DOUBLE STEP-OVER', tier: 0, gesture: 'SS', how: 'Flick sideways twice', dur: 0.66, cancel: 0.52, style: 150, risk: 0.22, power: 0.55, beat: [0.2, 0.66], counter: [0, 0.18], exit: 32, burst: 7.4, slow: 0.65,
    ball: [{ t: 0.12, to: [0.65, 0, 0], at: 0.45 }, { t: 0.52, to: [1.05, 0, 0.6], at: 0.86 }] }),
  T({ id: 'body_feint', name: 'BODY FEINT', tier: 0, gesture: 'S', mod: true, how: 'Hold modifier, flick sideways', dur: 0.36, cancel: 0.24, style: 100, risk: 0.1, power: 0.4, beat: [0.08, 0.36], counter: [0, 0.08], exit: -36, burst: 7.2, slow: 0.7,
    ball: [{ t: 0.24, to: [0.95, 0, -0.65], at: 0.56 }] }),
  T({ id: 'drag_back', name: 'DRAG BACK', tier: 0, gesture: 'B', how: 'Flick back', dur: 0.42, cancel: 0.32, style: 100, risk: 0.12, power: 0.4, beat: [0.06, 0.34], counter: [0.34, 0.42], exit: 180, burst: 3.5, slow: 0.1,
    ball: [{ t: 0.08, to: [-0.35, 0, 0.35], at: 0.4, part: 'sole' }] }),
  T({ id: 'sole_roll', name: 'SOLE ROLL', tier: 0, gesture: 'close:S', how: 'Close control, flick sideways', dur: 0.36, cancel: 0.28, style: 100, risk: 0.12, power: 0.38, beat: [0.06, 0.34], counter: [0, 0.06], exit: 80, burst: 4.8, slow: 0.35,
    ball: [{ t: 0.06, to: [0.4, 0, 0.85], at: 0.34, part: 'sole' }] }),
  T({ id: 'heel_chop', name: 'HEEL CHOP', tier: 0, gesture: 'BS', how: 'Back, then sideways', dur: 0.44, cancel: 0.32, style: 130, risk: 0.2, power: 0.5, beat: [0.1, 0.42], counter: [0, 0.1], exit: 95, burst: 6.6, slow: 0.4,
    ball: [{ t: 0.14, to: [0.2, 0, 1.0], at: 0.46, part: 'heel' }] }),
  T({ id: 'cruyff', name: 'CRUYFF TURN', tier: 0, gesture: 'close:B', how: 'Close control, flick back', dur: 0.52, cancel: 0.4, style: 150, risk: 0.2, power: 0.56, beat: [0.12, 0.5], counter: [0, 0.12], exit: 150, burst: 6.4, slow: 0.25,
    ball: [{ t: 0.2, to: [-0.75, 0, 0.45], at: 0.54 }] }),
  T({ id: 'fake_shot', name: 'FAKE SHOT', tier: 0, gesture: 'fakeshot', how: 'Charge a shot, then tap pass', dur: 0.4, cancel: 0.28, style: 120, risk: 0.15, power: 0.58, beat: [0.05, 0.38], counter: [0.3, 0.4], exit: 48, burst: 7, slow: 0.45,
    ball: [{ t: 0.22, to: [0.85, 0, 0.7], at: 0.52 }] }),
  T({ id: 'fake_pass', name: 'FAKE PASS', tier: 0, gesture: 'close:F', how: 'Close control, flick forward', dur: 0.36, cancel: 0.26, style: 100, risk: 0.14, power: 0.45, beat: [0.05, 0.34], counter: [0.26, 0.36], exit: 40, burst: 6.6, slow: 0.5,
    ball: [{ t: 0.2, to: [0.9, 0, 0.6], at: 0.5 }] }),
  T({ id: 'inside_out', name: 'INSIDE-OUT', tier: 0, gesture: 'FS', how: 'Forward, then sideways', dur: 0.4, cancel: 0.28, style: 130, risk: 0.18, power: 0.5, beat: [0.08, 0.4], counter: [0, 0.08], exit: 42, burst: 7.6, slow: 0.8,
    ball: [{ t: 0.06, to: [0.6, 0, -0.25], at: 0.24 }, { t: 0.24, to: [1.1, 0, 0.75], at: 0.56 }] }),

  // ------------------------------------------------------------- ADVANCED
  T({ id: 'elastico', name: 'ELASTICO', tier: 1, gesture: 'SO', how: 'Side to side, fast', dur: 0.44, cancel: 0.32, style: 250, risk: 0.3, power: 0.74, beat: [0.1, 0.44], counter: [0, 0.12], exit: -42, burst: 7.8, slow: 0.7,
    ball: [{ t: 0.07, to: [0.6, 0, 0.42], at: 0.2 }, { t: 0.2, to: [1.05, 0, -0.75], at: 0.52 }] }),
  T({ id: 'reverse_elastico', name: 'REVERSE ELASTICO', tier: 1, gesture: 'SO', mod: true, how: 'Modifier, side to side', dur: 0.48, cancel: 0.36, style: 300, risk: 0.35, power: 0.8, beat: [0.12, 0.48], counter: [0, 0.14], exit: -58, burst: 7.6, slow: 0.6,
    ball: [{ t: 0.08, to: [0.55, 0, 0.55], at: 0.24 }, { t: 0.24, to: [0.85, 0, -0.95], at: 0.56 }] }),
  T({ id: 'roulette', name: 'ROULETTE', tier: 1, gesture: 'C', how: 'Roll the stick in a circle while moving', dur: 0.62, cancel: 0.48, style: 280, risk: 0.28, power: 0.76, beat: [0.1, 0.58], counter: [0, 0.1], exit: 24, burst: 7.2, slow: 0.72, req: { moving: true },
    ball: [{ t: 0.08, to: [0.3, 0, 0.3], at: 0.32, part: 'sole' }, { t: 0.34, to: [0.85, 0, 0.35], at: 0.66, part: 'sole' }] }),
  T({ id: 'around_world', name: 'AROUND THE WORLD', tier: 1, gesture: 'C', how: 'Roll the stick in a circle standing still', dur: 0.86, cancel: 0.7, style: 300, risk: 0.45, power: 0.5, beat: [0.2, 0.7], counter: [0.05, 0.3], exit: 0, burst: 4, slow: 0.15,
    ball: [{ t: 0.1, to: [0.4, 0.75, 0], at: 0.68 }, { t: 0.7, to: [0.6, 0.1, 0], at: 0.92 }] }),
  T({ id: 'rainbow', name: 'RAINBOW FLICK', tier: 1, gesture: 'BF', how: 'Back, then forward', dur: 0.72, cancel: 0.44, style: 400, risk: 0.45, power: 0.82, beat: [0.2, 0.72], counter: [0, 0.22], exit: 0, burst: 7.8, slow: 0.95,
    ball: [{ t: 0.08, to: [-0.15, 0.12, 0], at: 0.24 }, { t: 0.25, to: [1.7, 0.25, 0], at: 1.02, part: 'heel' }] }),
  T({ id: 'reverse_rainbow', name: 'REVERSE RAINBOW', tier: 1, gesture: 'FB', how: 'Forward, then back', dur: 0.74, cancel: 0.5, style: 380, risk: 0.45, power: 0.76, beat: [0.2, 0.7], counter: [0, 0.2], exit: 180, burst: 6.4, slow: 0.2,
    ball: [{ t: 0.22, to: [-1.5, 0.25, 0], at: 0.98 }] }),
  T({ id: 'nutmeg', name: 'NUTMEG', tier: 1, gesture: 'F', how: 'Flick forward with a defender square in front', dur: 0.4, cancel: 0.26, style: 500, risk: 0.4, power: 0.78, beat: [0.08, 0.4], counter: [0, 0.12], exit: 26, burst: 8.4, slow: 0.8, req: { near: 2.1 },
    ball: [{ t: 0.1, to: [2.5, 0, 0], at: 0.44 }] }),
  T({ id: 'knock_on', name: 'KNOCK & GO', tier: 0, gesture: 'F', how: 'Flick forward into space', dur: 0.26, cancel: 0.16, style: 60, risk: 0.3, power: 0.35, beat: [0.08, 0.26], counter: [0, 0.08], exit: 0, burst: 8.6, slow: 1,
    ball: [{ t: 0.08, to: [2.2, 0, 0.2], at: 0.6 }] }),
  T({ id: 'heel_to_heel', name: 'HEEL-TO-HEEL', tier: 1, gesture: 'FF', how: 'Flick forward twice', dur: 0.44, cancel: 0.3, style: 260, risk: 0.3, power: 0.68, beat: [0.1, 0.44], counter: [0, 0.1], exit: 0, burst: 8.8, slow: 0.85,
    ball: [{ t: 0.08, to: [-0.1, 0, 0], at: 0.2 }, { t: 0.21, to: [1.7, 0.1, 0], at: 0.58, part: 'heel' }] }),
  T({ id: 'sombrero', name: 'SOMBRERO', tier: 1, gesture: 'F', mod: true, how: 'Modifier, flick forward', dur: 0.6, cancel: 0.4, style: 380, risk: 0.42, power: 0.8, beat: [0.12, 0.6], counter: [0, 0.16], exit: 20, burst: 7.6, slow: 0.8,
    ball: [{ t: 0.16, to: [1.6, 0.3, 0], at: 0.92 }] }),
  T({ id: 'rabona', name: 'RABONA FAKE', tier: 1, gesture: 'BS', mod: true, how: 'Modifier, back then sideways', dur: 0.54, cancel: 0.42, style: 320, risk: 0.36, power: 0.78, beat: [0.12, 0.52], counter: [0, 0.14], exit: 62, burst: 7.2, slow: 0.45,
    ball: [{ t: 0.26, to: [0.75, 0, 0.95], at: 0.58 }] }),
  T({ id: 'backheel', name: 'BACKHEEL', tier: 1, gesture: 'B', mod: true, how: 'Modifier, flick back', dur: 0.34, cancel: 0.22, style: 250, risk: 0.25, power: 0.6, beat: [0.05, 0.3], counter: [0, 0.06], exit: 0, burst: 6, slow: 0.7, setup: 'pass',
    ball: [] }),
  T({ id: 'chest_stall', name: 'CHEST STALL', tier: 1, gesture: 'S', how: 'Any side flick while the ball is up', dur: 0.7, cancel: 0.42, style: 260, risk: 0.4, power: 0.45, beat: [0.2, 0.6], counter: [0.4, 0.7], exit: 30, burst: 5.4, slow: 0.45, req: { air: true },
    ball: [{ t: 0.04, to: [0.28, 1.36, 0], at: 0.42, part: 'chest', stick: true }, { t: 0.42, to: [0.75, 0.15, 0.25], at: 0.8, part: 'chest' }] }),

  // -------------------------------------------------------------- EXTREME
  T({ id: 'double_rainbow', name: 'DOUBLE RAINBOW', tier: 2, gesture: 'BFF', how: 'Back, forward, forward', dur: 1.2, cancel: 0.95, style: 650, risk: 0.6, power: 0.9, beat: [0.2, 1.15], counter: [0, 0.25], exit: 0, burst: 8, slow: 0.9,
    ball: [{ t: 0.08, to: [-0.15, 0.12, 0], at: 0.24 }, { t: 0.25, to: [0.25, 0.5, 0], at: 0.8, part: 'heel' }, { t: 0.8, to: [1.7, 0.25, 0], at: 1.5, part: 'knee' }] }),
  T({ id: 'aerial_spin', name: 'AERIAL SPIN', tier: 2, gesture: 'C', mod: true, how: 'Modifier, roll the stick in a circle', dur: 0.88, cancel: 0.72, style: 550, risk: 0.55, power: 0.86, beat: [0.18, 0.85], counter: [0, 0.2], exit: 0, burst: 7.4, slow: 0.9, hop: 0.75,
    ball: [{ t: 0.12, to: [0.55, 0.8, 0.1], at: 0.66 }, { t: 0.66, to: [1.1, 0.1, 0.2], at: 0.98 }] }),
  T({ id: 'wall_rainbow', name: 'WALL RAINBOW', tier: 2, gesture: 'BF', mod: true, how: 'Near a wall: modifier, back then forward', dur: 0.8, cancel: 0.5, style: 600, risk: 0.55, power: 0.9, beat: [0.2, 0.8], counter: [0, 0.22], exit: 0, burst: 8, slow: 0.95, req: { wall: true },
    ball: [{ t: 0.08, to: [-0.15, 0.12, 0], at: 0.24 }, { t: 0.25, to: [1.9, 0.3, 0], at: 1.05, part: 'wall' }] }),
  T({ id: 'wall_run', name: 'WALL RUN', tier: 2, gesture: 'FS', mod: true, how: 'Sprint along a wall: modifier, forward then sideways', dur: 0.8, cancel: 0.66, style: 600, risk: 0.5, power: 0.92, beat: [0.1, 0.8], counter: [0, 0.12], exit: 0, burst: 8.8, slow: 1.12, hop: 1.0, req: { wall: true, moving: true },
    ball: [{ t: 0.1, to: [0.9, 0.15, 0], at: 0.78 }] }),
  T({ id: 'wall_dribble', name: 'WALL ONE-TWO', tier: 2, gesture: 'wall:S', how: 'Near a wall: flick towards it', dur: 0.42, cancel: 0.24, style: 480, risk: 0.35, power: 0.84, beat: [0.08, 0.42], counter: [0, 0.08], exit: -18, burst: 8.4, slow: 0.95, req: { wall: true },
    ball: [{ t: 0.08, to: [2.3, 0, 0], at: 0.68, part: 'wall' }] }),
  T({ id: 'shoulder_stall', name: 'SHOULDER STALL', tier: 2, gesture: 'S', mod: true, how: 'Modifier, side flick while the ball is up', dur: 0.8, cancel: 0.52, style: 480, risk: 0.5, power: 0.55, beat: [0.2, 0.7], counter: [0.5, 0.8], exit: 40, burst: 6, slow: 0.45, req: { air: true },
    ball: [{ t: 0.04, to: [0.02, 1.72, 0.24], at: 0.5, part: 'shoulder', stick: true }, { t: 0.5, to: [0.8, 0.15, 0.6], at: 0.92, part: 'shoulder' }] }),
  T({ id: 'neck_stall', name: 'NECK STALL', tier: 2, gesture: 'B', how: 'Flick back while the ball is up', dur: 0.94, cancel: 0.66, style: 560, risk: 0.55, power: 0.55, beat: [0.25, 0.85], counter: [0.6, 0.94], exit: 0, burst: 5.4, slow: 0.25, req: { air: true },
    ball: [{ t: 0.04, to: [0.12, 1.44, 0], at: 0.64, part: 'neck', stick: true }, { t: 0.64, to: [0.75, 0.15, 0], at: 1.12, part: 'neck' }] }),
  T({ id: 'scorpion_pass', name: 'SCORPION PASS', tier: 2, gesture: 'FB', how: 'Forward then back while the ball is up', dur: 0.7, cancel: 0.52, style: 700, risk: 0.55, power: 0.7, beat: [0.1, 0.6], counter: [0, 0.1], exit: 0, burst: 4, slow: 0.3, req: { air: true }, setup: 'pass', hop: 0.3,
    ball: [] }),
  T({ id: 'mate_alley', name: 'ALLEY-OOP', tier: 2, gesture: 'FF', mod: true, how: 'Modifier, flick forward twice with a teammate ahead', dur: 0.4, cancel: 0.3, style: 550, risk: 0.45, power: 0.7, beat: [0.05, 0.35], counter: [0, 0.08], exit: 0, burst: 6, slow: 0.7, req: { mate: true }, setup: 'pass',
    ball: [] }),
  T({ id: 'flick_bicycle', name: 'SELF-SERVE BICYCLE', tier: 2, gesture: 'BB', mod: true, how: 'Modifier, flick back twice', dur: 1.0, cancel: 0.9, style: 700, risk: 0.7, power: 0.7, beat: [0.2, 0.8], counter: [0, 0.3], exit: 0, burst: 2, slow: 0.4, setup: 'shot',
    ball: [{ t: 0.1, to: [0.05, 1.75, 0], at: 0.62 }] }),
  T({ id: 'flick_heel_volley', name: 'FLYING HEEL VOLLEY', tier: 2, gesture: 'BSF', how: 'Back, side, forward', dur: 0.9, cancel: 0.8, style: 650, risk: 0.65, power: 0.7, beat: [0.2, 0.75], counter: [0, 0.25], exit: 0, burst: 3, slow: 0.6, setup: 'shot',
    ball: [{ t: 0.1, to: [0.35, 1.0, 0.1], at: 0.52 }] }),
  T({ id: 'wall_launch', name: 'WALL LAUNCH VOLLEY', tier: 2, gesture: 'wall:BB', how: 'Near a wall: flick back twice', dur: 1.0, cancel: 0.9, style: 800, risk: 0.7, power: 0.75, beat: [0.2, 0.8], counter: [0, 0.25], exit: 0, burst: 3, slow: 0.7, req: { wall: true }, setup: 'shot',
    ball: [{ t: 0.1, to: [0.5, 1.35, 0], at: 0.6 }] }),
];
export const TRICK_INDEX: Record<string, number> = Object.fromEntries(TRICKS.map((t, i) => [t.id, i]));
export const trickById = (id: string) => TRICKS[TRICK_INDEX[id]];
export const STARTER_TRICKS = ['stepover', 'body_feint', 'drag_back', 'sole_roll', 'heel_chop', 'fake_shot', 'fake_pass', 'inside_out', 'knock_on', 'nutmeg', 'cruyff', 'roulette', 'backheel'];
