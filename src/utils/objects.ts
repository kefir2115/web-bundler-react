type DeepPartial<T> = T extends object
  ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T;

export function deepMerge<T>(target: T, source: DeepPartial<T>): T {
  if (!isObject(target) || !isObject(source)) {
    return source !== undefined ? (source as T) : target;
  }

  const output = { ...target } as any;

  for (const key of Object.keys(source as object)) {
    const targetValue = output[key];
    const sourceValue = (source as any)[key];

    if (Array.isArray(targetValue) && Array.isArray(sourceValue)) {
      output[key] = [...sourceValue];
    } else if (isObject(targetValue) && isObject(sourceValue)) {
      output[key] = deepMerge(targetValue, sourceValue);
    } else {
      output[key] = sourceValue;
    }
  }

  return output;
}

function isObject(item: any): boolean {
  return item !== null && typeof item === "object" && !Array.isArray(item);
}
