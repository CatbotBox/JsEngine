export const WAV_HEADER_BYTES = 44;
export const PCM16_BYTES_PER_SAMPLE = 2;
export const MONO_CHANNELS = 1;
export const STEREO_CHANNELS = 2;

const RIFF_CHUNK_ID = "RIFF";
const WAVE_FORMAT_ID = "WAVE";
const FORMAT_CHUNK_ID = "fmt ";
const DATA_CHUNK_ID = "data";
const RIFF_SIZE_EXCLUDED_BYTES = 8;
const PCM_FORMAT_CHUNK_BYTES = 16;
const PCM_FORMAT_TAG = 1;
const BITS_PER_BYTE = 8;
const PCM16_MAX = 0x7fff;
const PCM16_MIN = -0x8000;
const MIN_SAMPLE = -1;
const MAX_SAMPLE = 1;
const LITTLE_ENDIAN = true;

const RIFF_ID_OFFSET = 0;
const RIFF_SIZE_OFFSET = 4;
const WAVE_ID_OFFSET = 8;
const FORMAT_ID_OFFSET = 12;
const FORMAT_SIZE_OFFSET = 16;
const FORMAT_TAG_OFFSET = 20;
const CHANNELS_OFFSET = 22;
const SAMPLE_RATE_OFFSET = 24;
const BYTE_RATE_OFFSET = 28;
const BLOCK_ALIGN_OFFSET = 32;
const BITS_PER_SAMPLE_OFFSET = 34;
const DATA_ID_OFFSET = 36;
const DATA_SIZE_OFFSET = 40;

function writeAscii(view: DataView, offset: number, text: string): void {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function pcm16Of(sample: number): number {
    const clamped = Math.min(MAX_SAMPLE, Math.max(MIN_SAMPLE, sample));
    return clamped < 0 ? Math.round(clamped * -PCM16_MIN) : Math.round(clamped * PCM16_MAX);
}

function wavWithHeader(sampleRateHz: number, frameCount: number, bytesPerSample: number, channels: number): Uint8Array {
    const dataBytes = frameCount * channels * bytesPerSample;
    const bytes = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
    const view = new DataView(bytes.buffer);
    const blockAlign = channels * bytesPerSample;
    writeAscii(view, RIFF_ID_OFFSET, RIFF_CHUNK_ID);
    view.setUint32(RIFF_SIZE_OFFSET, bytes.length - RIFF_SIZE_EXCLUDED_BYTES, LITTLE_ENDIAN);
    writeAscii(view, WAVE_ID_OFFSET, WAVE_FORMAT_ID);
    writeAscii(view, FORMAT_ID_OFFSET, FORMAT_CHUNK_ID);
    view.setUint32(FORMAT_SIZE_OFFSET, PCM_FORMAT_CHUNK_BYTES, LITTLE_ENDIAN);
    view.setUint16(FORMAT_TAG_OFFSET, PCM_FORMAT_TAG, LITTLE_ENDIAN);
    view.setUint16(CHANNELS_OFFSET, channels, LITTLE_ENDIAN);
    view.setUint32(SAMPLE_RATE_OFFSET, sampleRateHz, LITTLE_ENDIAN);
    view.setUint32(BYTE_RATE_OFFSET, sampleRateHz * blockAlign, LITTLE_ENDIAN);
    view.setUint16(BLOCK_ALIGN_OFFSET, blockAlign, LITTLE_ENDIAN);
    view.setUint16(BITS_PER_SAMPLE_OFFSET, bytesPerSample * BITS_PER_BYTE, LITTLE_ENDIAN);
    writeAscii(view, DATA_ID_OFFSET, DATA_CHUNK_ID);
    view.setUint32(DATA_SIZE_OFFSET, dataBytes, LITTLE_ENDIAN);
    return bytes;
}

export function encodeWav16(sampleRateHz: number, samples: Float32Array): Uint8Array {
    const bytes = wavWithHeader(sampleRateHz, samples.length, PCM16_BYTES_PER_SAMPLE, MONO_CHANNELS);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < samples.length; i++) view.setInt16(WAV_HEADER_BYTES + i * PCM16_BYTES_PER_SAMPLE, pcm16Of(samples[i]), LITTLE_ENDIAN);
    return bytes;
}

export function encodeStereoWav16(sampleRateHz: number, left: Float32Array, right: Float32Array): Uint8Array {
    const bytes = wavWithHeader(sampleRateHz, left.length, PCM16_BYTES_PER_SAMPLE, STEREO_CHANNELS);
    const view = new DataView(bytes.buffer), frameBytes = STEREO_CHANNELS * PCM16_BYTES_PER_SAMPLE;
    for (let i = 0; i < left.length; i++) {
        view.setInt16(WAV_HEADER_BYTES + i * frameBytes, pcm16Of(left[i]), LITTLE_ENDIAN);
        view.setInt16(WAV_HEADER_BYTES + i * frameBytes + PCM16_BYTES_PER_SAMPLE, pcm16Of(right[i]), LITTLE_ENDIAN);
    }
    return bytes;
}
