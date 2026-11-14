import type { EntryTrigger } from "./triggers";

const loadImage = (source: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read this logo image."));
    image.src = source;
  });

export async function qrCodeImage(value: string, options: EntryTrigger["qr"]) {
  const qr = await import("qrcode");
  const canvas = document.createElement("canvas");
  await qr.toCanvas(canvas, value, {
    width: options.size,
    margin: 4,
    errorCorrectionLevel: "H",
    color: { dark: options.foreground, light: options.background },
  });
  if (options.logo) {
    const image = await loadImage(options.logo);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image rendering is unavailable.");
    const box = canvas.width * 0.18;
    const scale = Math.min(box / image.width, box / image.height);
    const width = image.width * scale,
      height = image.height * scale;
    const x = (canvas.width - width) / 2,
      y = (canvas.height - height) / 2;
    if (options.removeBackground) {
      const padding = canvas.width * 0.01;
      context.fillStyle = options.background;
      context.fillRect(
        x - padding,
        y - padding,
        width + padding * 2,
        height + padding * 2,
      );
    }
    context.drawImage(image, x, y, width, height);
  }
  return canvas.toDataURL("image/png");
}

export async function qrLogo(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw new Error("Choose a PNG, JPEG or WebP logo up to 5 MB.");
  const source = URL.createObjectURL(file);
  try {
    const image = await loadImage(source);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 128 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image rendering is unavailable.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL("image/webp", 0.9);
    if (result.length > 60000)
      throw new Error("Use a simpler or smaller logo.");
    return result;
  } finally {
    URL.revokeObjectURL(source);
  }
}
