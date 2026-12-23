import {duckUnder, glueLoop, limitPeaks, WrapsAround} from "./dynamics";
import type {DuckSettings, GlueSettings} from "./dynamics";
import {loopedPingPong} from "./echo";
import type {EchoSettings} from "./echo";
import {FilterMode, StateVariableFilter} from "./filters";
import {integratedLoudness, SILENT_LUFS} from "./loudness";
import {gainOfDecibels, samplesIn} from "./renderRate";
import {COMMON_TIME} from "./metre";
import {loopedReflections} from "./reflections";
import type {Reflection} from "./reflections";
import {loopedReverb} from "./reverb";
import type {RoomSettings} from "./reverb";
import {samplesPerStepOf, SongArranger} from "./songArranger";
import type {Arrangement, TrackInstrument} from "./songArranger";
import {CENTRE_PAN, mixWrapped, StereoBuffer} from "./stereoBuffer";
import {addBandsToLoop} from "./toneBands";
import type {ToneBand} from "./toneBands";

export interface TrackSettings extends TrackInstrument {
    readonly level: number;
    readonly pan?: number;
    readonly room?: number;
    readonly echo?: number;
    readonly duck?: DuckSettings;
    readonly lowCutHz?: number;
}

export interface Song extends Arrangement {
    readonly file: string;
    readonly tracks: Readonly<Record<string, TrackSettings>>;
    readonly drumLevel: number;
    readonly drumRoom: number;
    readonly echo: EchoSettings;
    readonly room: RoomSettings;
    readonly glue: GlueSettings;
    readonly loudness: number;
    readonly endingFadeSeconds?: number;
    readonly reflections?: readonly Reflection[];
    readonly colour?: readonly ToneBand[];
}

const MIX_LEVEL_LUFS = -20;
const LOWEST_USEFUL_HZ = 28;
const MASTER_CEILING_DECIBELS = -1.5;
const FLAT = Math.SQRT1_2;
const PASSES_FOR_LOOP = 2;
const SECONDS_PER_MINUTE = 60;
const NO_SEND = 0;
const FULL = 1;
const HALF = 0.5;

function lowCutLoop(buffer: StereoBuffer, hz: number): void {
    for (const channel of [buffer.left, buffer.right]) {
        const filter = new StateVariableFilter(FilterMode.HighPass, hz, FLAT), source = channel.slice();
        for (let pass = 0; pass < PASSES_FOR_LOOP; pass++) for (let i = 0; i < channel.length; i++) channel[i] = filter.filter(source[i]);
    }
}

function levelTo(buffer: StereoBuffer, lufs: number): void {
    const now = integratedLoudness(buffer);
    if (now !== SILENT_LUFS) buffer.scale(gainOfDecibels(lufs - now));
}

function fadeEnding(buffer: StereoBuffer, seconds: number): void {
    const count = samplesIn(seconds);
    for (let i = 0; i < count; i++) {
        const at = buffer.length - FULL - i, gain = HALF - HALF * Math.cos(Math.PI * i / count);
        buffer.left[at] *= gain;
        buffer.right[at] *= gain;
    }
}

export function renderSong(song: Song): StereoBuffer {
    const arranged = new SongArranger(song), mix = new StereoBuffer(arranged.length), room = new StereoBuffer(arranged.length), echo = new StereoBuffer(arranged.length);
    for (const [name, settings] of Object.entries(song.tracks)) {
        const track = arranged.tracks.get(name)!;
        if (settings.lowCutHz !== undefined) lowCutLoop(track, settings.lowCutHz);
        levelTo(track, MIX_LEVEL_LUFS + settings.level);
        if (settings.duck !== undefined) duckUnder(track, arranged.kickStarts, settings.duck);
        const pan = settings.pan ?? CENTRE_PAN;
        mixWrapped(mix, track, 0, FULL, pan);
        mixWrapped(room, track, 0, settings.room ?? NO_SEND, pan);
        mixWrapped(echo, track, 0, settings.echo ?? NO_SEND, pan);
    }
    levelTo(arranged.drumBus, MIX_LEVEL_LUFS + song.drumLevel);
    mixWrapped(mix, arranged.drumBus, 0, FULL, CENTRE_PAN);
    mixWrapped(room, arranged.drumBus, 0, song.drumRoom, CENTRE_PAN);
    const echoes = loopedPingPong(echo, Math.round(song.echo.delaySteps * samplesPerStepOf(song)), song.echo);
    mixWrapped(mix, echoes, 0, FULL, CENTRE_PAN);
    mixWrapped(room, echoes, 0, song.drumRoom, CENTRE_PAN);
    mixWrapped(mix, loopedReverb(room, song.room), 0, FULL, CENTRE_PAN);
    if (song.reflections !== undefined) mixWrapped(mix, loopedReflections(room, song.reflections), 0, FULL, CENTRE_PAN);
    if (song.colour !== undefined) addBandsToLoop(mix, song.colour);
    lowCutLoop(mix, LOWEST_USEFUL_HZ);
    levelTo(mix, MIX_LEVEL_LUFS);
    glueLoop(mix, song.glue);
    levelTo(mix, song.loudness);
    limitPeaks(mix, gainOfDecibels(MASTER_CEILING_DECIBELS), WrapsAround.Yes);
    if (song.endingFadeSeconds !== undefined) fadeEnding(mix, song.endingFadeSeconds);
    return mix;
}

export function songSeconds(song: Arrangement): number {
    const bars = song.sections.reduce((total, section) => total + section.chords.length, 0), {stepsPerBar, stepsPerBeat} = song.metre ?? COMMON_TIME;
    return bars * stepsPerBar / stepsPerBeat * SECONDS_PER_MINUTE / song.beatsPerMinute;
}
