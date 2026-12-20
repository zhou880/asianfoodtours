// Lightweight neutral SVG shimmer placeholder for next/image blurDataURL (client-safe)
const shimmerSvg = `<svg width="400" height="300" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="300" fill="#e5e7eb"/></svg>`

export const IMAGE_BLUR_DATA_URL = `data:image/svg+xml;base64,${
  typeof Buffer !== 'undefined'
    ? Buffer.from(shimmerSvg).toString('base64')
    : 'PHN2ZyB3aWR0aD0iNDAwIiBoZWlnaHQ9IjMwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iNDAwIiBoZWlnaHQ9IjMwMCIgZmlsbD0iI2U1ZTdlYiIvPjwvc3ZnPg=='
}`
