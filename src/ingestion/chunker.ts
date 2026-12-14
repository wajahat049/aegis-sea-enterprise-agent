export type ChunkOptions = {
  targetChars?: number;
  overlapChars?: number;
};

/**
 * Split markdown on headings; merge/split to approximate target size with overlap.
 */
export function chunkMarkdown(
  body: string,
  options: ChunkOptions = {},
): string[] {
  const targetChars = options.targetChars ?? 800;
  const overlapChars = options.overlapChars ?? 100;

  const sections = body
  
    .split(/(?=^#{1,3}\s)/m)
    .map((s) => s.trim())
    .filter(Boolean);

  const pieces: string[] = [];
  let buffer = "";

  const flush = () => {
    if (buffer.trim()) pieces.push(buffer.trim());
    buffer = "";
  };

  for (const section of sections.length ? sections : [body]) {
    if (!buffer) {
      buffer = section;
    } else if (buffer.length + section.length + 2 <= targetChars) {
      buffer = `${buffer}\n\n${section}`;
    } else {
      flush();
      buffer = section;
    }

    while (buffer.length > targetChars * 1.5) {
      const cut = buffer.lastIndexOf(" ", targetChars);
      const idx = cut > targetChars * 0.5 ? cut : targetChars;
      pieces.push(buffer.slice(0, idx).trim());
      const overlapStart = Math.max(0, idx - overlapChars);
      buffer = buffer.slice(overlapStart).trim();
    }
  }
  flush();

  return pieces.filter(Boolean);
}
