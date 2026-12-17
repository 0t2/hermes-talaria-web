// object-fit: contain can leave empty space *inside* the transformed img element.
export function onPhoto(image: HTMLImageElement, point: { x: number; y: number }) {
  if (!image.naturalWidth || !image.naturalHeight) return true;
  const rect = image.getBoundingClientRect();
  const scale = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  return Math.abs(point.x - (rect.left + rect.width / 2)) <= image.naturalWidth * scale / 2 &&
    Math.abs(point.y - (rect.top + rect.height / 2)) <= image.naturalHeight * scale / 2;
}
