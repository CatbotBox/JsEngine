import type {MarbleDriver} from "./driver";
import {
    playBumperAlley,
    playFerries,
    playFirstRoll,
    playGrandTour,
    playLabyrinthFromMiddleCheckpoint,
    playLabyrinthToMiddleCheckpoint,
    playLanes,
    playSlipstream,
    playSummitFromPlateau,
    playSummitToPlateau,
} from "./levelRoutes";
import {playClockwork, playSwitchback, playThinIce, playWindmills} from "./world2Routes";
import {playBreakwater, playCitadel, playHourglass, playNautilus, playSkiJump, playTurnstile} from "./world4Routes";
import {WORLD3_PLAYS} from "./world3Routes";
import {playThrough} from "./worldPlays";

export type LevelPlay = (driver: MarbleDriver) => boolean;

export const PLAYS_BY_LEVEL: readonly LevelPlay[] = [
    playFirstRoll,
    playLanes,
    driver => playLabyrinthToMiddleCheckpoint(driver) && playLabyrinthFromMiddleCheckpoint(driver),
    playFerries,
    driver => playSummitToPlateau(driver) && playSummitFromPlateau(driver),
    playBumperAlley,
    playSlipstream,
    playGrandTour,
    playSwitchback,
    playThinIce,
    playWindmills,
    playClockwork,
    ...WORLD3_PLAYS.map(playThrough),
    playNautilus,
    playTurnstile,
    playBreakwater,
    playSkiJump,
    playHourglass,
    playCitadel,
];
