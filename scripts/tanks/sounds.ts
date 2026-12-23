import {SoundShape} from "../audio/sound";
import type {Sound} from "../audio/sound";
import type {SoundCanvas} from "../audio/soundCanvas";
import {armorHit, crateBreak, crateHit, engine, fire, heavyFire, respawn, shellBounce} from "./gunSounds";
import type {Take} from "./gunSounds";
import {menuBack, menuConfirm, menuDenied, menuMove, newRecord, powerUpExpire, powerUpPickup, roundLost, roundWon} from "./signalSounds";
import {pieceLanding, tankExplosion} from "./wreckSounds";

const {Mono, MonoLoop} = SoundShape;
const THREE_PITCHES = [1, 1.09, 0.92];
const LANDING_PITCHES = [1, 1.12, 0.92, 1.06];

function takes(name: string, loudness: number, firstSeed: number, pitches: readonly number[], draw: (take: Take) => SoundCanvas): Sound[] {
    return pitches.map((pitch, index) => ({file: index === 0 ? name : `${name}${index + 1}`, shape: Mono, loudness, draw: () => draw({seed: firstSeed + index, pitch})}));
}

export const TANKS_SOUNDS: readonly Sound[] = [
    ...takes("fire", -21, 1241, THREE_PITCHES, fire),
    ...takes("shellBounce", -23, 1251, THREE_PITCHES, shellBounce),
    ...takes("crateHit", -21.5, 1261, THREE_PITCHES, crateHit),
    ...takes("pieceLanding", -21, 1271, LANDING_PITCHES, pieceLanding),
    {file: "crateBreak", shape: Mono, loudness: -19.5, draw: crateBreak},
    {file: "tankExplosion", shape: Mono, loudness: -15.5, draw: tankExplosion},
    {file: "respawn", shape: Mono, loudness: -14, draw: respawn},
    {file: "roundWon", shape: Mono, loudness: -12.5, draw: roundWon},
    {file: "roundLost", shape: Mono, loudness: -12.5, draw: roundLost},
    {file: "newRecord", shape: Mono, loudness: -12.5, draw: newRecord},
    {file: "engine", shape: MonoLoop, loudness: -15, draw: engine},
    {file: "powerUpPickup", shape: Mono, loudness: -14, draw: powerUpPickup},
    {file: "powerUpExpire", shape: Mono, loudness: -15.5, draw: powerUpExpire},
    {file: "heavyFire", shape: Mono, loudness: -17.5, draw: heavyFire},
    {file: "armorHit", shape: Mono, loudness: -19, draw: armorHit},
    {file: "menuMove", shape: Mono, loudness: -24, draw: menuMove},
    {file: "menuConfirm", shape: Mono, loudness: -18, draw: menuConfirm},
    {file: "menuBack", shape: Mono, loudness: -19, draw: menuBack},
    {file: "menuDenied", shape: Mono, loudness: -19, draw: menuDenied},
];
