/** Output widths: projector and phone. */
export const IMAGE_SIZES = [1600, 800] as const
export type ImageSize = typeof IMAGE_SIZES[number]

export function imageFileName(id: string, size: ImageSize) {
  return `${id}-${size}.webp`
}

export function imageUrl(id: string, size: ImageSize = 1600) {
  return `/images/${imageFileName(id, size)}`
}
