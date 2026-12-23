import {spawnSync} from "child_process";
import {RENDER_RATE_HZ} from "./renderRate";
import {StereoBuffer} from "./stereoBuffer";

const FFMPEG = "ffmpeg";
const VORBIS_ENCODER = "libvorbis";
const STEREO_CHANNELS = 2;
const FLOAT_BYTES = 4;
const LITTLE_ENDIAN = true;
const QUIET = ["-hide_banner", "-loglevel", "error"];
const RAW_STEREO = ["-f", "f32le", "-ar", `${RENDER_RATE_HZ}`, "-ac", `${STEREO_CHANNELS}`];
const REPEATABLE = ["-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact"];
const FROM_STDIN = ["-i", "pipe:0"];
const TO_STDOUT = "pipe:1";

function runFfmpeg(args: readonly string[], input: Uint8Array): Uint8Array {
    const result = spawnSync(FFMPEG, args, {input, maxBuffer: Number.MAX_SAFE_INTEGER});
    if (result.error !== undefined) throw new Error(`${FFMPEG} did not run: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`${FFMPEG} failed: ${result.stderr.toString().trim()}`);
    return new Uint8Array(result.stdout);
}

export function vorbisEncoderIsInstalled(): boolean {
    const result = spawnSync(FFMPEG, ["-hide_banner", "-encoders"], {maxBuffer: Number.MAX_SAFE_INTEGER});
    return result.status === 0 && result.stdout.toString().includes(VORBIS_ENCODER);
}

function interleaved(buffer: StereoBuffer): Uint8Array {
    const bytes = new Uint8Array(buffer.length * STEREO_CHANNELS * FLOAT_BYTES), view = new DataView(bytes.buffer);
    for (let i = 0; i < buffer.length; i++) {
        view.setFloat32(i * STEREO_CHANNELS * FLOAT_BYTES, buffer.left[i], LITTLE_ENDIAN);
        view.setFloat32((i * STEREO_CHANNELS + 1) * FLOAT_BYTES, buffer.right[i], LITTLE_ENDIAN);
    }
    return bytes;
}

export function encodeOgg(buffer: StereoBuffer, quality: number): Uint8Array {
    return runFfmpeg([...QUIET, ...RAW_STEREO, ...FROM_STDIN, ...REPEATABLE, "-c:a", VORBIS_ENCODER, "-q:a", `${quality}`, "-f", "ogg", TO_STDOUT], interleaved(buffer));
}

export function decodeAudio(encoded: Uint8Array): StereoBuffer {
    const bytes = runFfmpeg([...QUIET, ...FROM_STDIN, ...RAW_STEREO, TO_STDOUT], encoded), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const buffer = new StereoBuffer(bytes.length / (STEREO_CHANNELS * FLOAT_BYTES));
    for (let i = 0; i < buffer.length; i++) {
        buffer.left[i] = view.getFloat32(i * STEREO_CHANNELS * FLOAT_BYTES, LITTLE_ENDIAN);
        buffer.right[i] = view.getFloat32((i * STEREO_CHANNELS + 1) * FLOAT_BYTES, LITTLE_ENDIAN);
    }
    return buffer;
}
