import {finishMarbleTest} from "../../support/marble/report";
import {WORLD3_PLAYS} from "../../support/marble/world3Routes";
import {checkEveryLevel, checkOlderSave, everyLevelId} from "../../support/marble/worldChecks";

const THIRD_WORLD = 2;

async function main(): Promise<void> {
    await checkEveryLevel(WORLD3_PLAYS, THIRD_WORLD, await everyLevelId());
    await checkOlderSave(THIRD_WORLD);
    finishMarbleTest("marble world 3");
}

void main();
