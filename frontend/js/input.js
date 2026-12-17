export const MAX_CHARS = 8000;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const RESIZE_PX = 1600;

/** "url" when the whole input is one http(s) link, else "text". */
export function detect(raw) {
  const s = raw.trim();
  if (/^https?:\/\/\S+$/i.test(s)) {
    try { new URL(s); return "url"; } catch {}
  }
  return "text";
}

/** Returns an i18n error key or null. */
export function checkImageFile(file) {
  if (!IMAGE_TYPES.includes(file.type)) return "error.imageType";
  if (file.size > MAX_IMAGE_BYTES * 3) return "error.imageTooLarge"; // hard stop before decoding
  return null;
}

/** Resizes to at most 1600 px on the long side. Returns {dataUrl} or {errorKey}. */
export async function prepareImage(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, RESIZE_PX / Math.max(bmp.width, bmp.height));
  let dataUrl;
  if (scale === 1 && file.size <= MAX_IMAGE_BYTES) {
    dataUrl = await new Promise((ok, no) => {
      const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file);
    });
  } else {
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    dataUrl = c.toDataURL(type, 0.9);
  }
  bmp.close && bmp.close();
  const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75);
  if (bytes > MAX_IMAGE_BYTES) return { errorKey: "error.imageTooLarge" };
  return { dataUrl };
}
