import { unb64 } from "./message-crypto";

const prefix = "chat-files:v1:";
const encoder = new TextEncoder();
const maxFile = 20 * 1024 * 1024;

export const isChatImage = (type) => /^image\/(jpeg|png|webp|gif|avif)$/i.test(type || "");
export const isChatAudio = (type) => /^audio\//i.test(type || "");
export const isChatVideo = (type) => /^video\//i.test(type || "");

function validId(value) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

export function parseChatFiles(value) {
  if (typeof value !== "string" || !value.startsWith(prefix)) return null;
  try {
    const body = JSON.parse(value.slice(prefix.length));
    if (
      typeof body.text !== "string" ||
      body.text.length > 2000 ||
      !Array.isArray(body.files) ||
      body.files.length < 1 ||
      body.files.length > 4
    )
      return null;
    for (const file of body.files) {
      if (
        !validId(file.id) ||
        typeof file.name !== "string" ||
        file.name.length > 120 ||
        typeof file.type !== "string" ||
        !Number.isInteger(file.size) ||
        file.size < 0 ||
        file.size > maxFile ||
        unb64(file.key).length !== 32 ||
        unb64(file.iv).length !== 12
      )
        return null;
    }
    return body;
  } catch {
    return null;
  }
}

export async function decryptChatFile(bytes, file, sender, recipient) {
  const encrypted =
    bytes instanceof ArrayBuffer
      ? bytes
      : bytes instanceof Uint8Array
        ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
        : bytes?.buffer;
  if (!encrypted || encrypted.byteLength !== file.size + 16) throw Error("附件大小无效");
  const context = encoder.encode(["qpwfl-chat-file-v1", sender, recipient, file.id].join("|"));
  const key = await crypto.subtle.importKey("raw", unb64(file.key), "AES-GCM", false, ["decrypt"]);
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(file.iv), additionalData: context },
    key,
    encrypted,
  );
  return new Blob([clear], { type: file.type || "application/octet-stream" });
}

export function attachmentKind(type) {
  if (isChatImage(type)) return "image";
  if (isChatAudio(type)) return "audio";
  if (isChatVideo(type)) return "video";
  return "file";
}
