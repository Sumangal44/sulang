import { clsx, type ClassValue } from "clsx";

/**
 * Class name merge utility matching shadcn/ui's `src/lib/utils.ts` convention.
 * Uses `clsx` (already installed in @su-lang/website).
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
