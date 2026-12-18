const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That image could not be read. Try a JPEG or PNG."));
    image.src = url;
  });
}

/**
 * Turn any browser-readable image into a reasonably sized JPEG data URL.
 * Instagram's photo upload path in the client library expects JPEG bytes.
 */
export async function fileToJpegDataUrl(file: File, maxDimension = 1600, quality = 0.84): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("That image is too large. Choose one under 16 MB.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("That image could not be read. Try a JPEG or PNG.");
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const outWidth = Math.max(1, Math.round(width * scale));
    const outHeight = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = outWidth;
    canvas.height = outHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot prepare images for upload.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, outWidth, outHeight);
    context.drawImage(image, 0, 0, outWidth, outHeight);
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (!dataUrl.startsWith("data:image/jpeg;base64,")) {
      throw new Error("This browser could not convert that image. Try a JPEG or PNG.");
    }
    // Server accepts up to 6 MB of JPEG bytes; base64 grows data by roughly a third.
    if (dataUrl.length > 8_000_000) {
      throw new Error("That image is still too large after resizing. Choose a smaller one.");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
