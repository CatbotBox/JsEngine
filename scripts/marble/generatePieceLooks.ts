import type * as FileSystem from "fs";
import {beltArrowMesh, beltDrumMesh, beltRibMesh, beltSlabMesh} from "./looks/beltLook";
import {bumperBodyMesh, bumperCapMesh} from "./looks/bumperLook";
import {raceGhostLookMesh, RIPPLE_INNER_RADII, rippleMesh, sparkMesh} from "./looks/effectLook";
import {barsCellMesh, checksCellMesh, gatePostMesh, gateRailMesh} from "./looks/gateLook";
import {haloMesh, jewelMesh} from "./looks/gemLook";
import {flagClothMesh, flagPoleMesh, goalCheckMesh} from "./looks/goalLook";
import {jumpBellowsMesh, jumpSocketLookMesh, jumpTargetMesh, landingTargetMesh} from "./looks/jumpLook";
import {boostPlateMesh, checkpointEmblemMesh, chevronMesh, padPlateMesh, startEmblemMesh} from "./looks/padLooks";
import {axisArrowsMesh, guideRailMesh, hazardRimMesh, plankMesh, skirtMesh} from "./looks/platformLook";
import {armEndMesh, armStripeMesh, hubMesh, lampMesh, sweepDashMesh} from "./looks/sweeperLook";
import {barsSymbolMesh, checksSymbolMesh, countdownPipMesh, switchCapMesh, switchHousingMesh} from "./looks/switchLook";
import {trimBarMesh, trimCornerMesh} from "./looks/trimParts";
import {materialLibraryText} from "./paintedMesh";
import type {PaintedMesh} from "./paintedMesh";

const LIBRARY = "looks.mtl";
const LOOKS_DIRECTORY = "demo/marble/models/looks";
const LOOKS: Readonly<Record<string, PaintedMesh>> = {
    jewel: jewelMesh(),
    halo: haloMesh(),
    bumperBody: bumperBodyMesh(),
    bumperCap: bumperCapMesh(),
    boostPlate: boostPlateMesh(),
    chevron: chevronMesh(),
    trimBar: trimBarMesh(),
    trimCorner: trimCornerMesh(),
    padPlate: padPlateMesh(),
    startEmblem: startEmblemMesh(),
    checkpointEmblem: checkpointEmblemMesh(),
    goalLight: goalCheckMesh("checkLight"),
    goalDark: goalCheckMesh("checkDark"),
    flagPole: flagPoleMesh(),
    flagCloth: flagClothMesh(),
    beltSlab: beltSlabMesh(),
    beltRib: beltRibMesh(),
    beltDrum: beltDrumMesh(),
    beltArrow: beltArrowMesh(),
    plank: plankMesh("plank"),
    plankAlternate: plankMesh("plankAlternate"),
    skirt: skirtMesh(),
    hazardRim: hazardRimMesh(),
    axisArrows: axisArrowsMesh(),
    guideRail: guideRailMesh(),
    barsCell: barsCellMesh(),
    checksCell: checksCellMesh(),
    gatePost: gatePostMesh(),
    gateRail: gateRailMesh(),
    switchHousing: switchHousingMesh(),
    switchCap: switchCapMesh(),
    barsSymbol: barsSymbolMesh(),
    checksSymbol: checksSymbolMesh(),
    countdownPip: countdownPipMesh(),
    armStripe: armStripeMesh(),
    armEnd: armEndMesh(),
    hub: hubMesh(),
    lamp: lampMesh(),
    sweepDash: sweepDashMesh(),
    jumpSocket: jumpSocketLookMesh(),
    jumpTarget: jumpTargetMesh(),
    jumpBellows: jumpBellowsMesh(),
    landingTarget: landingTargetMesh(),
    ...Object.fromEntries(RIPPLE_INNER_RADII.map((radius, stage) => [`ripple${stage + 1}`, rippleMesh(radius)])),
    spark: sparkMesh(),
    raceGhost: raceGhostLookMesh(),
};

const fs = require("fs") as typeof FileSystem;
fs.mkdirSync(LOOKS_DIRECTORY, {recursive: true});
for (const [name, mesh] of Object.entries(LOOKS)) fs.writeFileSync(`${LOOKS_DIRECTORY}/${name}.obj`, mesh.objText(LIBRARY));
fs.writeFileSync(`${LOOKS_DIRECTORY}/${LIBRARY}`, materialLibraryText(Object.values(LOOKS)));
console.log(`wrote ${Object.keys(LOOKS).length} piece models to ${LOOKS_DIRECTORY}`);
