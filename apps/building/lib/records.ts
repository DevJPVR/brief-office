/** Small helpers for what is stored and for what people send. */
export type Fields = Record<string, string>;

export class BuildingError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const parse = <T>(text: string | undefined | null): T | null => (text ? (JSON.parse(text) as T) : null);
export const stripName = (text: string) => text.replace(/\p{C}/gu, "").trim();

/** Text written by a person. Line breaks stay only where they make sense. */
export const cleanText = (value: unknown, max: number, { required = true, lines = false } = {}): string => {
  if (typeof value !== "string") throw new BuildingError(400, "Pedido inválido.");
  const text = lines ? value.replace(/\r\n?/g, "\n").replace(/[^\P{C}\n\t]/gu, "").trim() : stripName(value.replace(/\s+/g, " "));
  if (required && !text) throw new BuildingError(400, "Falta escrever o texto.");
  if (text.length > max) throw new BuildingError(400, `O texto não pode passar de ${max} letras.`);
  return text;
};

export const hasOnlyKeys = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => key in value);

/** Entries whose field starts with `prefix`, with the rest of the field as id. */
export const entries = <T>(fields: Fields, prefix: string) =>
  Object.entries(fields)
    .filter(([field]) => field.startsWith(prefix))
    .map(([field, value]) => ({ field, id: field.slice(prefix.length), value: JSON.parse(value) as T }));
