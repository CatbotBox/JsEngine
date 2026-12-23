import {SoundShape} from "../audio/sound";
import type {Sound} from "../audio/sound";
import type {SoundCanvas} from "../audio/soundCanvas";
import {bossDefeated, bossIntro, bossWarning, heartbeat} from "./bossSounds";
import {blip, reroll, skip} from "./menuSounds";
import {augmentOffered, augmentPicked, gameOver, newHighScore, unlock, waveStart} from "./runSounds";
import {bomb, burst, enemyShot, hit, shoot} from "./weaponSounds";
import type {Take} from "./weaponSounds";

const {Mono, MonoLoop, Stereo} = SoundShape;

function takesFrom(firstSeed: number): readonly Take[] {
    return [1, 1.12, 0.89].map((pitch, index) => ({seed: firstSeed + index, pitch}));
}

function variants(name: string, loudness: number, firstSeed: number, draw: (take: Take) => SoundCanvas): Sound[] {
    return takesFrom(firstSeed).map((take, index) => ({file: index === 0 ? name : `${name}${index + 1}`, shape: Mono, loudness, draw: () => draw(take)}));
}

export const SWARM_SOUNDS: readonly Sound[] = [
    ...variants("shoot", -28, 1101, shoot),
    ...variants("hit", -29.5, 1104, hit),
    ...variants("enemyShot", -26, 1107, enemyShot),
    ...variants("burst", -24.5, 1110, burst),
    {file: "bomb", shape: Stereo, loudness: -16, draw: bomb},
    {file: "bossDefeated", shape: Stereo, loudness: -16.5, draw: bossDefeated},
    {file: "heartbeat", shape: MonoLoop, loudness: -15, draw: heartbeat},
    {file: "bossWarning", shape: Mono, loudness: -15, draw: bossWarning},
    {file: "bossIntro", shape: Mono, loudness: -16, draw: bossIntro},
    {file: "waveStart", shape: Mono, loudness: -17.5, draw: waveStart},
    {file: "gameOver", shape: Mono, loudness: -16.5, draw: gameOver},
    {file: "unlock", shape: Mono, loudness: -16, draw: unlock},
    {file: "newHighScore", shape: Mono, loudness: -15.5, draw: newHighScore},
    {file: "uiNavigate", shape: Mono, loudness: -26, draw: () => blip(1151, [2093])},
    {file: "uiConfirm", shape: Mono, loudness: -21, draw: () => blip(1152, [1397, 2093, 2794])},
    {file: "augmentOffered", shape: Mono, loudness: -18, draw: augmentOffered},
    {file: "augmentPicked", shape: Mono, loudness: -16, draw: augmentPicked},
    {file: "reroll", shape: Mono, loudness: -20, draw: reroll},
    {file: "skip", shape: Mono, loudness: -21, draw: skip},
];
