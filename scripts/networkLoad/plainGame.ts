import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {nodePlatform} from "../../src/hosts/terminal";
import type {LoadGame} from "./loadGame";
import {halfSizeUnitsOf, playerSpotSeed, POSITION_STEP_UNITS} from "./loadScenario";
import {loadRegistry, loadWorldFiles, startLoadWorld, WALK_ACTIONS, walkInputMap} from "./loadWorld";
import {spotIn} from "./spots";
import {Walker} from "./walker";

const WALKS_BLINDLY = false;

export const PLAIN_GAME: LoadGame = {
    platform: () => ({...nodePlatform(), files: new MemoryPlatform({files: loadWorldFiles()}).files}),
    startServer: async (world, scenario) => startLoadWorld(world, scenario),
    rules: async ({place}) => {
        const halfSizeUnits = halfSizeUnitsOf(place);
        return {
            registry: loadRegistry(),
            inputMap: walkInputMap(),
            walkActions: WALK_ACTIONS,
            positionStepUnits: POSITION_STEP_UNITS,
            walksBySight: WALKS_BLINDLY,
            walkerFor: (connectionId, random) => new Walker(spotIn(halfSizeUnits, playerSpotSeed(connectionId)), halfSizeUnits, random),
        };
    },
};
