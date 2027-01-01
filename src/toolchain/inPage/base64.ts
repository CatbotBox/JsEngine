const BYTES_AT_ONCE = 0x2000;

export function base64Of(text: string): string {
    const bytes = new TextEncoder().encode(text), parts: string[] = [];
    for (let start = 0; start < bytes.length; start += BYTES_AT_ONCE) parts.push(String.fromCharCode(...bytes.subarray(start, start + BYTES_AT_ONCE)));
    return btoa(parts.join(""));
}
