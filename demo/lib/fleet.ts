// Several machines per run. Both values are switched on together, once the saved machine image that
// knows how to hand work out is ready. While FLEET_IMAGE is null nothing here changes how runs start.
//
// FLEET_IMAGE: the saved Boat image every run starts from (falls back to the folder's own image, then
//   to the plain one, if it cannot be used).
// HAND_OUT: the steps the run may hand to helper machines (job.json options.hand_out). The runner
//   ignores names it does not know.
export const FLEET_IMAGE: string | null = "tito-studio-next"; // null turns several machines off
// The last image that passed a full rehearsal: used when FLEET_IMAGE cannot be started from.
export const FLEET_FALLBACK: string | null = "tito-studio-next";
// The small image of the machine that shares a run's work out (studio/fleet/conduct.sh).
export const CONDUCTOR_IMAGE = "tito-conductor";
export const HAND_OUT: string[] = ["listen", "rounds", "render"];
