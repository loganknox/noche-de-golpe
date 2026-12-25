import type { GameEvent, PlayerSnap, Team } from '../../../shared/types.ts';
export type { GameEvent };
/** A player as drawn this frame: the latest snapshot with interpolated (remote) or predicted (local) motion. */
export type Drawn = PlayerSnap & { local: boolean };
/** Lets the UI resolve ids inside events. */
export interface PhaseInfo { myId: number; myTeam: Team; byId(id: number): Drawn | undefined }
