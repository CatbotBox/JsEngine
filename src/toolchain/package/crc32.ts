const CRC32_POLYNOMIAL = 0xedb88320;
const CRC32_INITIAL = 0xffffffff;
const CRC32_FINAL_XOR = 0xffffffff;
const BYTE_VALUES = 256;
const BITS_PER_BYTE = 8;
const LOW_BYTE_MASK = 0xff;

const CRC32_TABLE = (() => {
    const table = new Uint32Array(BYTE_VALUES);
    for (let n = 0; n < BYTE_VALUES; n++) {
        let c = n;
        for (let bit = 0; bit < BITS_PER_BYTE; bit++) c = c & 1 ? CRC32_POLYNOMIAL ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();

export function crc32(bytes: Uint8Array): number {
    let crc = CRC32_INITIAL;
    for (let i = 0; i < bytes.length; i++) crc = CRC32_TABLE[(crc ^ bytes[i]) & LOW_BYTE_MASK] ^ (crc >>> BITS_PER_BYTE);
    return (crc ^ CRC32_FINAL_XOR) >>> 0;
}
