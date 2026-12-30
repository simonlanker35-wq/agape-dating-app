// Helpers for adding several profile photos at once.

export const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

// Same result as the crop dialog at zoom 1 with no dragging: the photo covers
// a 3:4 frame, centred. Members can tap the photo afterwards to adjust it.
export async function coverCrop(src, background = "#1A1612", outW = 900, outH = 1200) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = src; });
  const scale = Math.max(outW / img.naturalWidth, outH / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, (outW - w) / 2, (outH - h) / 2, w, h);
  return canvas.toDataURL("image/jpeg", 0.85);
}
