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
  /** He walks out with the anger mark over his head (the client, after the cut he did not ask for). */
  angry?: boolean;
}

/** The first one out is the client himself, after the scissors (StatLane sends them out in this order). */
export const LANDING_RUNNERS: LandingRunner[] = [
  { strip: 'run-5', hair: 'The client, cut: his new hair, glasses and hoodie', view: 'three-quarter, mirrored from his drawing', angry: true },
  { strip: 'run-0', hair: 'Bouffant', view: 'facing the camera' },
  { strip: 'run-1', hair: 'Spiky top, shaved line', view: 'three-quarter right, head bowed' },
  { strip: 'run-2', hair: 'Bowl cut', view: 'three-quarter right' },
  { strip: 'run-3', hair: 'Mohawk', view: 'three-quarter right' },
  { strip: 'run-4', hair: 'Bob with a short fringe', view: 'side view, facing right' },
];

/** Who walks across the lane, group after group, round and round: each entry is a group, of the
    walkers above by their place in the list, in the order they set out (the first in front, the
    rest a little behind him, overlapping). The client walks alone and first. No walker is in two
    groups that are out at once while the page is scrolled. Left to itself the lane has its groups
    closer (lib/doodleStory's PASSIVE_GROUP_GAP), and then two of them (1 and 4) are for a moment
    out twice, one just leaving on the right as the other comes in on the left: with five bad cuts
    no round of these groups avoids it (it needs a sixth; lib/doodleStory's test holds it to the
    lane's two ends). */
export const LANE_GROUPS: number[][] = [[0], [1, 2], [3], [4, 5, 1], [2], [3, 4]];
