// The people who walk out of the landing's problem figure (components/StatLane): the walking
// doodle, bald, wearing real bad haircuts. One entry per strip in public/landing_doodles (baked by
// scripts/landing-doodles.mjs, whose HAIR table holds how each cut is fitted to the head).

export interface LandingRunner {
  /** public/landing_doodles/<strip>.webp: three redraws side by side. */
  strip: string;
  /** The haircut, for the review page. */
  hair: string;
  /** How its wearer was photographed, which decides how it is turned to sit on the runner. */
  view: string;
  /** The client himself, after the cut he did not ask for (on a phone he walks smaller than the others). */
  client?: boolean;
  /** The red of the anger mark over his head, picked to stand out from what is under it (his hair,
      or his bald head): bright on dark hair, deep on light skin. Unset, the stylesheet's (the client's). */
  anger?: string;
}

/** The first one out is the client himself, after the scissors (StatLane sends them out in this order). */
export const LANDING_RUNNERS: LandingRunner[] = [
  { strip: 'run-5', hair: 'The client, cut: his new hair, glasses and hoodie', view: 'three-quarter, mirrored from his drawing', client: true },
  { strip: 'run-0', hair: 'Bouffant', view: 'facing the camera', anger: '#ff6b61' },
  { strip: 'run-1', hair: 'Spiky top, shaved line', view: 'three-quarter right, head bowed', anger: '#ff6b61' },
  { strip: 'run-2', hair: 'Bowl cut', view: 'three-quarter right', anger: '#ff7a70' },
  { strip: 'run-3', hair: 'Mohawk', view: 'three-quarter right', anger: '#b3121b' },
  { strip: 'run-4', hair: 'Bob with a short fringe', view: 'side view, facing right', anger: '#ff7a70' },
];

/** Who walks across the lane, group after group, round and round: each entry is a group, of the
    walkers above by their place in the list, in the order they set out (the first in front, the
    rest a little behind him, overlapping). The client walks alone and first. Seven walk in a
    round (it was ten: the lane read as a crowd): one pair behind the client, then one at a time.
    The one walker who is in two groups (2) has three groups between his walks, both ways round,
    so he is never out twice at once: not while the page is scrolled, and not when the lane is
    left to itself with its groups closer (lib/doodleStory's PASSIVE_GROUP_GAP). Whoever is last
    in a group stands as tall as the client (the bob, 5, does not: he walks in front of 1). */
export const LANE_GROUPS: number[][] = [[0], [5, 1], [2], [3], [4], [2]];
