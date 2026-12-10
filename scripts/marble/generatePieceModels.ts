import type * as FileSystem from "fs";
import {gateMesh, sweeperMesh} from "./hazardMeshes";
import {boostPadMesh, bumperMesh, gemMesh} from "./pieceMeshes";

const MODELS_DIRECTORY = "demo/marble/models";

const fs = require("fs") as typeof FileSystem;
const written = [
    gemMesh().write(fs, `${MODELS_DIRECTORY}/gem`, "gem"),
    bumperMesh().write(fs, `${MODELS_DIRECTORY}/bumper`, "bumper"),
    boostPadMesh().write(fs, `${MODELS_DIRECTORY}/boostPad`, "boostPad"),
    gateMesh().write(fs, `${MODELS_DIRECTORY}/gate`, "gate"),
    sweeperMesh().write(fs, `${MODELS_DIRECTORY}/sweeper`, "sweeper"),
];
console.log(`wrote ${written.join(", ")} and their materials`);
