// Eine Datei aus einem ZIP lesen, ohne Zusatzbibliothek: Inhaltsverzeichnis am Ende der Datei, entpackt vom Browser.

const MAX_BYTES = 30e6;

/**
 * Erste Datei im ZIP, deren Name passt; null, wenn es keine gibt.
 * @param {ArrayBuffer} buffer @param {(name: string) => boolean} wanted
 * @returns {Promise<Uint8Array|null>}
 */
export async function readFromZip(buffer, wanted) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const broken = () => new Error('Das ZIP ist beschädigt. Bitte noch einmal herunterladen.');
  // Ende des Inhaltsverzeichnisses: 22 Bytes, dahinter höchstens ein Kommentar
  let end = bytes.length - 22;
  while (end >= 0 && end > bytes.length - 22 - 65536 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw broken();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw broken();
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (name.endsWith('/') || !wanted(name)) continue;
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw broken();
    if (size > MAX_BYTES) throw new Error('Die Datei im ZIP ist zu groß.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.slice(start, start + packed);
    if (method === 0) return data;
    if (method !== 8) throw new Error('Dieses ZIP lässt sich hier nicht öffnen. Bitte entpacken und die JSON-Datei wählen.');
    return inflate(data);
  }
  return null;
}

/** @param {Uint8Array<ArrayBuffer>} data */
async function inflate(data) {
  let stream;
  try { stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')); } catch {
    throw new Error('Dieser Browser kann ZIP-Dateien nicht öffnen. Bitte entpacken und die JSON-Datei wählen.');
  }
  const reader = stream.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    // Die Größenangabe im ZIP kann falsch sein: auch beim Entpacken begrenzen
    if (total > MAX_BYTES) { await reader.cancel(); throw new Error('Die Datei im ZIP ist zu groß.'); }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}
