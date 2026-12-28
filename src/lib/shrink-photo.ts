/** Bigger than any avatar is ever shown, on a sharp screen too. */
const PHOTO_SIDE = 512;

/**
 * Crops a photo to a centred square and shrinks it, in the browser. A phone
 * photo of several megabytes becomes a few dozen kilobytes, which matters
 * because it is shown on nearly every page.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const image = await createImageBitmap(file);
  const crop = Math.min(image.width, image.height);
  const side = Math.min(crop, PHOTO_SIDE);
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  // JPEG has no transparency, so a see-through logo needs something behind it.
  context.fillStyle = "white";
  context.fillRect(0, 0, side, side);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, side, side);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("No image");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}
