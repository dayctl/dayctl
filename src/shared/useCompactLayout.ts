import { useMediaQuery } from "./useMediaQuery";

export function useCompactLayout(): boolean {
  return useMediaQuery("(width <= 768px), (height <= 500px)");
}
