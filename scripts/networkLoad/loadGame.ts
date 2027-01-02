import type {World} from "../../src/engine/core";
import type {InputMap} from "../../src/engine/input";
import type {Random} from "../../src/engine/math";
import type {Platform} from "../../src/engine/platform";
import type {ComponentSchemaRegistry} from "../../src/engine/scene";
import type {LoadScenario, Spot} from "./loadScenario";
import type {WalkDirection} from "./walker";

export const LoadGameName = {
    Plain: "plain",
    Underworks: "underworks",
} as const;

export type LoadGameName = typeof LoadGameName[keyof typeof LoadGameName];

export interface WalkActionNames {
    readonly left: string;
    readonly right: string;
    readonly up: string;
    readonly down: string;
}

export interface LoadWalker {
    step(seconds: number, seenSpotOrNone: Spot | undefined, unansweredTicks: number): WalkDirection;
}

export interface ViewedMap {
    readonly pieceUnits: number;
    readonly halfViewWidthUnits: number;
    readonly halfViewHeightUnits: number;
}

export interface LoadGameRules {
    readonly registry: ComponentSchemaRegistry;
    readonly inputMap: InputMap;
    readonly walkActions: WalkActionNames;
    readonly positionStepUnits: number;
    readonly walksBySight: boolean;
    readonly viewedMapOrNone?: ViewedMap;
    walkerFor(connectionId: number, random: Random): LoadWalker;
}

export interface LoadGame {
    platform(): Platform;
    startServer(world: World, scenario: LoadScenario): Promise<void>;
    rules(scenario: LoadScenario): Promise<LoadGameRules>;
}
