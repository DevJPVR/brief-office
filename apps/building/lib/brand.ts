/**
 * Optional name and symbol of whoever runs the building, set when it is built.
 * The symbol is an SVG view box and path separated by "|": "0 0 24 24|M0 0h24v24z".
 */
const [viewBox = "", path = ""] = (process.env.NEXT_PUBLIC_BRAND_SYMBOL ?? "").split("|");
const [, , width, height] = viewBox.split(" ").map(Number);

export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME || "Prédio",
  symbol: path && width > 0 && height > 0 ? { viewBox, path, width, height } : null,
};

/** Draws the symbol centred at (x, y), if there is one. Returns the width used. */
export const drawSymbol = (context: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) => {
  if (!BRAND.symbol) return 0;
  const scale = size / BRAND.symbol.height;
  context.save();
  context.translate(x - (BRAND.symbol.width * scale) / 2, y - size / 2);
  context.scale(scale, scale);
  context.fillStyle = color;
  context.fill(new Path2D(BRAND.symbol.path), "evenodd");
  context.restore();
  return BRAND.symbol.width * scale;
};
