import type { NigerianState } from "./nigeria";

/**
 * States where the marketplace is open (listings, room shares, search, campuses).
 * Homebase launches in Lagos only. To expand, add a state here and redeploy; the database
 * already accepts every Nigerian state, so no migration is needed.
 * Property and tenancy management for existing landlords is not limited by this list.
 */
export const LAUNCH_STATES = ["Lagos"] as const satisfies readonly NigerianState[];

export const LAUNCH_AREA_LABEL = LAUNCH_STATES.length === 1 ? LAUNCH_STATES[0] : `${LAUNCH_STATES.length} states`;

export function isLaunchState(state: string): boolean {
  return (LAUNCH_STATES as readonly string[]).includes(state);
}

export const NOT_IN_LAUNCH_AREA = `Homebase is only open in ${LAUNCH_STATES.join(", ")} for now. We'll add more states soon.`;
