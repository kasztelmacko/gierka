// The one place for balancing the game. Change a number here, save, reload the page and start a new game.
//
// Units: speeds are in m/s, lengths in mm, times in seconds, weights in kg and turns in full turns,
// unless a comment says otherwise. Shares go from 0 to 1.
//
// The parts marked PHYSICS change how the ball and the rows move. After changing one of them, raise
// PHYSICS_VERSION in core/constants.ts and expect the tests with locked runs to fail until their
// hashes are updated. The sizes of the table and the figures are not here but in core/constants.ts,
// because the drawings are made to fit them.

export const CONFIG = {
  match: {
    /** Goals that win a match. The scoreboard has room for 10. */
    goalsToWin: 10,
    /** From a goal, or from the ball leaving play, to the next ball. The countdown is part of it. */
    pause: 3,
    /** The countdown starts at this number, and each number stays this long. */
    countFrom: 3,
    countStep: 0.8,
    /** After a goal, or after the ball left play, the rows stay where they are for a moment, then glide back to the middle for this long. */
    rowsStay: 0.4,
    rowsGlide: 0.8,
    /** A ball that lies still this long where no figure reaches it is out of play. */
    deadBall: 0.25,
  },

  /** The rule in the game settings that takes back goals with a full spin. */
  spinFoul: {
    /** Turning a row this far in one go, before or after it hits the ball, is a foul. The game settings say 360°, see look-picker.ts. */
    turns: 1,
    /** A row that rests this long starts a new swing. Quicker taps of a key count as one. */
    rest: 0.25,
    /** The row of the other team that gets the ball, from 1 (goalkeeper) to 4 (attack). */
    ballForRow: 3,
  },

  /** The rule in the game settings that takes the ball away from a row that has it for too long. */
  rowLimit: {
    /** A row may have the ball this long, unless the game settings say otherwise. Then there is a new one. 0 means no limit. */
    seconds: 0,
    /** The longest time in the game settings. */
    longest: 30,
    /** The bar under the row number is red for this long before the end. */
    warning: 3,
    /** The bar only appears after this long, so that it does not flicker while the ball flies past the rows. */
    shownAfter: 1,
  },

  /** How the hands tire when they turn a row over and over. Each hand has its own strength. */
  tiredHand: {
    /** Speed of the foot that is left when the strength is used up. */
    speed: 0.2,
    /** Turning the foot this far uses up all the strength. A full turn is about 375 mm. */
    travel: 800,
    /** Resting this long brings all of it back. */
    rest: 4,
    /** The hand gets slower once less than this share of its strength is left. */
    slowerBelow: 0.5,
    /** On the keys, even the shortest tap counts as much as holding the key this long. */
    shortestTap: 0.05,
    /** This much turning one way costs nothing, so that shots and dribbling stay free. Turning back starts a new turn. */
    freeTurns: 0.75,
    /** Swipes or taps one way with a shorter break than this between them count as one turn. */
    turnBreak: 0.5,
  },

  /** The secondary row, which the keys move. */
  keyboard: {
    /**
     * `A` and `D`: speed of the foot, and so of the shot, speed at first, and how long it takes to get to full speed.
     * It gets quicker mostly at the end, so that a short tap only tilts the row and a normal one shoots at full speed.
     */
    flick: 1,
    flickStart: 0.1,
    flickRamp: 0.07,
    /** `W` and `S`: speed at first, speed in the end, and how long it takes to get there. The row glides after it like after the mouse. */
    slideStart: 0.3,
    slideFull: 1.2,
    slideRamp: 0.3,
    /** The same with Shift, always at one speed. */
    slowSlide: 0.1,
    /** `A` and `D` with Shift: speed at first, speed in the end, and how long it takes to get there. */
    tiltStart: 0.02,
    tiltFull: 0.15,
    tiltRamp: 0.3,
  },

  /** The primary row, which the mouse moves. */
  mouse: {
    /** How far the foot goes for one count of the mouse, at sensitivity 0.5. */
    travelPerCount: 0.15,
    /** Sensitivity 1 moves it this many times as far, and sensitivity 0 as much less. */
    sensitivityRange: 4,
    /** The foot glides after a slow hand in about this time, so that it does not jerk. */
    smoothing: 0.05,
    /** This far behind the hand it follows twice as fast, so that quick shots stay direct. */
    smoothingDistance: 4,
  },

  /** How loud each sound is, from 0 to 1. The player sets the volume of the ball and of the effects in the settings. */
  sound: {
    /** The ball hits a figure or a bar, a wall, a post or the crossbar of a goal, or falls on the pitch. */
    row: 1,
    wall: 0.9,
    post: 1,
    ground: 0.6,
    /** The net after a goal, and the countdown to the next ball. */
    goal: 1,
    countdown: 0.5,
    /** The ball rolls, at its loudest. */
    roll: 0.3,
    /** How strong the long echo is, of the roll, and the short one, of the hits and the countdown. 0 is none. */
    longEcho: 0.3,
    shortEcho: 0.9,
    /** Hits slower than this, in m/s, make no sound, and from the other speed on they are as loud as can be. */
    quietest: 0.12,
    loudest: 5,
  },

  /** The small marks that the ball leaves for a moment, as in a comic. The player sets how strong they are in the settings. */
  marks: {
    /** Hits slower than this, in m/s, leave none, and from the other speed on they are as large as can be. */
    hitFrom: 1,
    hitFull: 6,
    /** The same for the dust behind a rolling ball. */
    dustFrom: 1.6,
    dustFull: 6,
    /** One puff of dust for every so many mm. */
    dustEvery: 75,
    /** How long the lines of a hit, the dust and the star at a post are seen, in seconds. */
    lines: 0.17,
    dust: 0.3,
    star: 0.32,
    /** A shot that leaves a figure at least this fast, in m/s, gets a POW!, and from the other speed on a BOOM!, for so many seconds. */
    powFrom: 7,
    boomFrom: 8.5,
    word: 0.5,
  },

  /** PHYSICS. The weight of the rows. */
  row: {
    /** How quickly a held foot speeds up, in m/s every second. Lower makes hard shots need a longer wind-up. */
    acceleration: 125,
    /** Weight of the bar with its handle, and of each figure on it. A heavier row gives way less to a pass. */
    barWeight: 0.9,
    figureWeight: 0.06,
    /** How quickly a row that nobody holds comes to rest: sliding in m/s^2, turning in rad/s^2. */
    looseSlideFriction: 1,
    looseTurnFriction: 12,
  },

  /** PHYSICS. How the ball flies and rolls. */
  ball: {
    weight: 0.027,
    /** The ball never goes faster than this, and neither does a foot. */
    maxSpeed: 10,
    gravity: 9.81,
    /** Braking of a rolling ball, in mm/s^2. Lower makes it roll further. 98.1 is 0.01 g. */
    rollFriction: 98.1,
    /**
     * Halfway between two rows is a strip that no figure reaches. A ball slower than this, in m/s, rolls through it
     * without braking, so that it does not stop there. But one that would need longer than this, in seconds, as it
     * rolls nearly along the rows, does brake. With a time of 0 every ball brakes.
     */
    stripSpeed: 0.0625,
    stripTime: 1,
    /** Friction of a ball that slides on the pitch, until it rolls. */
    pitchFriction: 0.25,
    wallFriction: 0.2,
    footFriction: 0.25,
    /** The raised corners push the ball back into play this hard, in m/s^2. */
    cornerPush: 0.5,
  },

  /** PHYSICS. Share of its speed that the ball keeps when it bounces off something that stands still. */
  bounce: {
    wall: 0.7,
    pitch: 0.6,
    /** The side of a foot, and its front or back, which takes up a pass. */
    footSide: 0.5,
    footFront: 0.3,
    /** The bar of a row and the bodies of the figures. */
    body: 0.15,
  },

  /** PHYSICS. A ball that is held under or against a foot. */
  trap: {
    /** A hand that turns the foot at least this fast onto the ball breaks the grip and shoots it out. */
    breakSpeed: 0.7,
    /** How hard a hand presses the ball, in newton. */
    press: 10,
  },

  /** PHYSICS. The new ball that is thrown into the middle. */
  toss: {
    /**
     * How likely the ball is to stop at each distance from the halfway line, towards either goal:
     * distance and height of the curve, up to 1, with straight lines in between. Row 3 stands at 75,
     * row 4 at 225, row 2 at 375 and row 1 at 525. Per team they get about 24%, 17%, 7% and 2%.
     */
    curve: [
      [10, 0],
      [45, 1],
      [110, 1],
      [225, 0.6],
      [375, 0.25],
      [525, 0.05],
      [580, 0],
    ],
    /** Height from which the ball falls. */
    height: 175,
    /** It lands on the halfway line, at most this far from the centre spot. */
    spread: 30,
  },

  /** What the results after a match count. */
  stats: {
    /** A shot that goes in this soon after the other team touched it was only deflected: no own goal. */
    deflection: 0.5,
    /** A ball at the goal slower than this, in km/h, is no shot that could be saved. */
    slowestShot: 5,
    /** It counts as saved once it stayed out this long. */
    savedAfter: 1,
  },
} as const;
