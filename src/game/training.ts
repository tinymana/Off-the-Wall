import type { Match } from '../sim/match';
import type { SimEvent, UserInput } from '../sim/types';
import type { Hud } from '../ui/hud';
import type { Stage } from '../render/stage';
/** A practice activity: hooks around the normal simulation. */
export interface Drill { id: string; before(m: Match, dt: number): void; after(m: Match, dt: number, inp?: UserInput): void; events?(ev: SimEvent[]): void; draw(st: Stage, hud: Hud): void; clock?(): string }
