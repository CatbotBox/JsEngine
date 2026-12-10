import type * as FileSystem from "fs";
import {gateMesh, sweeperMesh} from "./hazardMeshes";
import {barsButtonMesh, checkpointPadMesh, checksButtonMesh, checksGateMesh, goalPadMesh, startPadMesh} from "./markerMeshes";
import {boostPadMesh, bumperMesh, gemMesh} from "./pieceMeshes";

const MODELS_DIRECTORY = "demo/marble/models";

const fs = require("fs") as typeof FileSystem;
const written = [
    gemMesh().write(fs, `${MODELS_DIRECTORY}/gem`, "gem"),
    bumperMesh().write(fs, `${MODELS_DIRECTORY}/bumper`, "bumper"),
    boostPadMesh().write(fs, `${MODELS_DIRECTORY}/boostPad`, "boostPad"),
    gateMesh().write(fs, `${MODELS_DIRECTORY}/gate`, "gate"),
    sweeperMesh().write(fs, `${MODELS_DIRECTORY}/sweeper`, "sweeper"),
    startPadMesh().write(fs, `${MODELS_DIRECTORY}/startPad`, "startPad"),
    checkpointPadMesh().write(fs, `${MODELS_DIRECTORY}/checkpointPad`, "checkpointPad"),
    goalPadMesh().write(fs, `${MODELS_DIRECTORY}/goalPad`, "goalPad"),
    barsButtonMesh().write(fs, `${MODELS_DIRECTORY}/switchButton`, "barsButton"),
    checksButtonMesh().write(fs, `${MODELS_DIRECTORY}/switchButton`, "checksButton"),
    checksGateMesh().write(fs, `${MODELS_DIRECTORY}/gate`, "checksGate"),
];
console.log(`wrote ${written.join(", ")} and their materials`);
