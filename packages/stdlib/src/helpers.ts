import {
  isArray,
  isBoolean,
  isNull,
  isNumber,
  isObject,
  isString,
  makeArray,
  makeBoolean,
  makeNull,
  makeNumber,
  makeObject,
  makeString,
  type SValue
} from "@su-lang/runtime";

/** Convert a SuLang runtime value to a plain JavaScript value for serialization. */
export function toJS(value: SValue, seen: Set<SValue> = new Set()): unknown {
  if (isNull(value)) return null;
  if (isBoolean(value)) return value.value;
  if (isNumber(value)) return value.value;
  if (isString(value)) return value.value;
  if (isArray(value)) {
    if (seen.has(value)) throw new Error("Cannot serialize circular array reference.");
    seen.add(value);
    const out = value.items.map((item) => toJS(item, seen));
    seen.delete(value);
    return out;
  }
  if (isObject(value)) {
    if (seen.has(value)) throw new Error("Cannot serialize circular object reference.");
    seen.add(value);
    const result: Record<string, unknown> = {};
    for (const [key, val] of value.properties) {
      result[key] = toJS(val, seen);
    }
    seen.delete(value);
    return result;
  }
  throw new Error("Cannot convert function, class or instance to JavaScript value.");
}

/** Convert a plain JavaScript value to a SuLang runtime value. */
export function fromJS(value: unknown): SValue {
  if (value === null || value === undefined) return makeNull();
  if (typeof value === "boolean") return makeBoolean(value);
  if (typeof value === "number") return makeNumber(value);
  if (typeof value === "string") return makeString(value);
  if (Array.isArray(value)) return makeArray(value.map(fromJS));
  if (typeof value === "object") {
    const entries: [string, SValue][] = [];
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      entries.push([key, fromJS(val)]);
    }
    return makeObject(entries);
  }
  throw new Error("Cannot convert JavaScript value to SuLang value.");
}

export function asString(args: SValue[], index: number, name: string): string {
  const value = args[index];
  if (!value || !isString(value)) {
    throw new Error(`${name} argument ${index} must be a string.`);
  }
  return value.value;
}

export function asNumber(args: SValue[], index: number, name: string): number {
  const value = args[index];
  if (!value || !isNumber(value)) {
    throw new Error(`${name} argument ${index} must be a number.`);
  }
  return value.value;
}

export function asArrayValue(args: SValue[], index: number, name: string): SValue[] {
  const value = args[index];
  if (!value || !isArray(value)) {
    throw new Error(`${name} argument ${index} must be an array.`);
  }
  return value.items;
}
