import { AppError } from "../../../src/shared/errors";

/** Accepts a PNG or JPEG data URL and checks the bytes really are that format. */
export function decodeImage(dataUrl: string, maxBytes: number) {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  const bad = (message: string) => AppError.badRequest(message, [{ field: "image", message }]);
  if (!match) throw bad("Choose a PNG, JPG or WEBP image.");
  const image = Buffer.from(match[2]!, "base64");
  const png = image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpeg = image.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (match[1] === "image/png" ? !png : !jpeg) throw bad("The file is not a valid image.");
  if (image.length > maxBytes) throw bad(`The image must be at most ${maxBytes / 1024 / 1024} MB.`);
  return { image: new Uint8Array(image), mime: match[1]! };
}
