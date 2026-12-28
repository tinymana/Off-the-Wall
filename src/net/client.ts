import type { Match } from '../sim/match';
import type { SimEvent, UserInput } from '../sim/types';
import type { ViewFrame } from '../render/stage';
export interface NetClient { match: Match | null; step(i: UserInput | undefined): void; takeEvents(): SimEvent[]; view(k: number): ViewFrame; leave(): void }
