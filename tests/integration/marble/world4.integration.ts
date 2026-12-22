import {EntityQuery} from "../../../src/engine/core";
import type {DebugWorld} from "../../../src/engine/core";
import {firstLevelOfSet} from "../../../demo/marble/scripts/levelSets";
import {SwitchGate} from "../../../demo/marble/scripts/pieceComponents";
import type {Waypoint} from "../../support/marble/driver";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {jumpWithoutTheSwitch, pressTheRampSwitch, pressTheTimedSwitch, raceUpTheRamp, WORLD4_PLAYS} from "../../support/marble/world4Routes";
import {checkEveryLevel, checkOlderSave, everyLevelId, startLevel} from "../../support/marble/worldChecks";

const FOURTH_WORLD = 3;
const SKI_JUMP_LEVEL = 21;
const HOURGLASS_LEVEL = 22;
const CITADEL_LEVEL = 23;
const ONE_FALL = 1;
const VAULT_GATE = "gateVault";
const KEEP_GATE = "gateKeep";
const NORTH_BULB: Waypoint = [0, 3.2];
const RAMP_FOOT: Waypoint = [0.6, -5];

function gateOpen(world: DebugWorld, name: string): boolean {
    let open = false;
    new EntityQuery(world, [SwitchGate]).stream({read: {gate: SwitchGate}}, {includeEntity: true}).consume(row => {
        if (world.entityManager.nameOf(row.entity) === name) open = row.gate.open;
    });
    return open;
}

async function checkMissedSwitch(unlocked: readonly string[]): Promise<void> {
    log("--- jumping at the closed island gate drops the marble instead of trapping it");
    const session = await startLevel(SKI_JUMP_LEVEL, unlocked), {driver} = session, play = WORLD4_PLAYS[SKI_JUMP_LEVEL - firstLevelOfSet(driver.config, FOURTH_WORLD)];
    expect(play.toCheckpoint(driver), "the bot lands the first jump");
    expect(jumpWithoutTheSwitch(driver), "it jumps at the island without pressing the switch");
    expect(driver.stepUntil(() => driver.state.falls === ONE_FALL) && !driver.won, "the closed gate keeps it out and it falls back to the checkpoint");
    session.world.stop();
}

async function checkMissedTimers(unlocked: readonly string[]): Promise<void> {
    log("--- a gate that closes too early can be opened again");
    const hourglass = await startLevel(HOURGLASS_LEVEL, unlocked), hourglassPlay = WORLD4_PLAYS[HOURGLASS_LEVEL - firstLevelOfSet(hourglass.driver.config, FOURTH_WORLD)];
    expect(hourglassPlay.toCheckpoint(hourglass.driver) && pressTheTimedSwitch(hourglass.driver) && gateOpen(hourglass.world, VAULT_GATE), "the timed switch opens the vault of the Hourglass");
    expect(hourglass.driver.steerUntil(() => NORTH_BULB[0], () => NORTH_BULB[1], () => !gateOpen(hourglass.world, VAULT_GATE)), "waiting too long closes the vault");
    expect(hourglassPlay.fromCheckpoint(hourglass.driver) && hourglass.driver.won, "pressing the switch again still leads to the goal");
    hourglass.world.stop();

    const citadel = await startLevel(CITADEL_LEVEL, unlocked), citadelPlay = WORLD4_PLAYS[CITADEL_LEVEL - firstLevelOfSet(citadel.driver.config, FOURTH_WORLD)];
    expect(citadelPlay.toCheckpoint(citadel.driver) && pressTheRampSwitch(citadel.driver) && gateOpen(citadel.world, KEEP_GATE), "the timed switch opens the keep of the Citadel");
    expect(citadel.driver.follow([RAMP_FOOT]) && citadel.driver.steerUntil(() => RAMP_FOOT[0], () => RAMP_FOOT[1], () => !gateOpen(citadel.world, KEEP_GATE)), "waiting too long closes the keep");
    expect(raceUpTheRamp(citadel.driver) && citadel.driver.won, "pressing the switch again still leads to the goal");
    citadel.world.stop();
}

async function main(): Promise<void> {
    const ids = await everyLevelId();
    await checkEveryLevel(WORLD4_PLAYS, FOURTH_WORLD, ids);
    await checkMissedSwitch(ids);
    await checkMissedTimers(ids);
    await checkOlderSave(FOURTH_WORLD);
    finishMarbleTest("marble world 4");
}

void main();
