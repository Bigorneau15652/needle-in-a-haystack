/**
 * Nettoie un chemin de dossier saisi dans les reglages : separateurs unifies,
 * segments vides, "." et ".." retires, dossier technique .obsidian refuse.
 * Le resultat reste toujours a l interieur du coffre.
 */
export function safeFolder(input: string, fallback: string): string {
  const parts = input
    .replace(/\\/g, `/`)
    .split(`/`)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p !== `.` && p !== `..`);
  if (parts.length === 0 || parts[0].toLowerCase() === `.obsidian`) return fallback;
  return parts.join(`/`);
}
