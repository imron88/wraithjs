// Standard Base64 VLQ decoder for Source Map v3

const CHAR_TO_INT: Record<string, number> = {};
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
for (let i = 0; i < B64.length; i++) {
  const char = B64.charAt(i);
  CHAR_TO_INT[char] = i;
}

export function decodeVlqSegment(str: string): number[] {
  const result: number[] = [];
  let shift = 0;
  let value = 0;

  for (let i = 0; i < str.length; i++) {
    const c = str.charAt(i);
    const integer = CHAR_TO_INT[c];
    if (integer === undefined) {
      throw new Error(`Invalid base64 character in VLQ: ${c}`);
    }

    const hasContinuation = (integer & 32) !== 0;
    const chunk = integer & 31;
    value += chunk << shift;

    if (hasContinuation) {
      shift += 5;
    } else {
      const isNegative = (value & 1) === 1;
      const finalValue = value >> 1;
      result.push(isNegative ? -finalValue : finalValue);
      value = 0;
      shift = 0;
    }
  }

  return result;
}
