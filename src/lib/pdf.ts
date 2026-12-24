import { jsPDF } from "jspdf";
import type { ReceiptModel } from "./receipt";

const INK = "#14283C", MUTED = "#4A6076", BLUE = "#1C5A99", DENIM = "#5798D7", PISTACHIO = "#B9C255", LINE = "#C5D9EC", FROST = "#E6F1FA", BAD = "#9C3328";
const LEFT = 18, RIGHT = 192, BOTTOM = 280;
const FONTS = [["Fredoka", "Fredoka-Medium.ttf", "normal"], ["Poppins", "Poppins-Regular.ttf", "normal"], ["Poppins", "Poppins-SemiBold.ttf", "bold"]] as const;

let fontData: Promise<string[]> | null = null;
const loadFonts = () =>
  (fontData ??= Promise.all(
    FONTS.map(async ([, file]) => {
      const response = await fetch(`/fonts/${file}`);
      if (!response.ok) throw new Error("The PDF fonts didn't load. Try again.");
      let binary = "";
      for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte);
      return btoa(binary);
    }),
  ).catch((error) => {
    fontData = null;
    throw error;
  }));

type TextOptions = { size?: number; color?: string; bold?: boolean; display?: boolean; align?: "left" | "right" | "center" };

/** A4 page writer in millimetres, with the two brand fonts. */
export class PdfWriter {
  y = 0;
  private constructor(readonly doc: jsPDF) {}

  static async create() {
    const data = await loadFonts();
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    FONTS.forEach(([family, file, style], i) => {
      doc.addFileToVFS(file, data[i]);
      doc.addFont(file, family, style);
    });
    return new PdfWriter(doc);
  }

  private font({ size = 9.5, bold, display }: TextOptions) {
    this.doc.setFont(display ? "Fredoka" : "Poppins", bold && !display ? "bold" : "normal").setFontSize(size);
  }

  text(value: string, x: number, y: number, options: TextOptions = {}) {
    this.font(options);
    // The brand fonts only cover Latin. Anything else (Urdu names, for example) is drawn by the browser and placed as an image.
    if (/[^\u0000-\u00FF\u2013-\u2014\u2018-\u201D\u2026\u2212\u20AC]/.test(value)) return this.picture(value, x, y, options);
    this.doc.setTextColor(options.color ?? INK).text(value, x, y, { align: options.align ?? "left" });
  }

  private picture(value: string, x: number, y: number, { size = 9.5, color = INK, bold, align = "left" }: TextOptions) {
    const scale = 6, px = size * scale;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = `${bold ? 600 : 400} ${px}px Poppins, system-ui, sans-serif`;
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(value).width) + 4;
    canvas.height = Math.ceil(px * 2);
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillText(value, 2, px * 1.35);
    const mm = 25.4 / 72 / scale, width = canvas.width * mm;
    this.doc.addImage(canvas.toDataURL("image/png"), "PNG", align === "right" ? x - width : align === "center" ? x - width / 2 : x, y - px * 1.35 * mm, width, canvas.height * mm);
  }

  wrap(value: string, width: number, options: TextOptions = {}): string[] {
    this.font(options);
    return this.doc.splitTextToSize(value, width) as string[];
  }

  rule(y = this.y, color = LINE) {
    this.doc.setDrawColor(color).setLineWidth(0.25).line(LEFT, y, RIGHT, y);
  }

  /** Starts a new page when fewer than `needed` millimetres are left. */
  room(needed: number) {
    if (this.y + needed > BOTTOM) {
      this.doc.addPage();
      this.y = 24;
    }
  }

  band(height: number) {
    this.doc.setFillColor(DENIM).rect(0, 0, 210, height, "F");
    this.doc.setFillColor(PISTACHIO).rect(0, height, 210, 2, "F");
  }

  table(head: string[], widths: number[], rows: string[][], rightFrom = 1) {
    const edges = widths.map((_, i) => LEFT + widths.slice(0, i).reduce((a, b) => a + b, 0));
    const place = (cells: string[][], i: number, y: number, options: TextOptions) =>
      cells[i].forEach((line, n) => (i >= rightFrom ? this.text(line, edges[i] + widths[i], y + n * 4.6, { ...options, align: "right" }) : this.text(line, edges[i], y + n * 4.6, options)));
    const header = () => {
      head.forEach((_, i) => place(head.map((h) => [h]), i, this.y, { size: 8, color: MUTED }));
      this.y += 3;
      this.rule();
      this.y += 5.5;
    };
    this.room(24);
    header();
    for (const row of rows) {
      const cells = row.map((cell, i) => this.wrap(cell, widths[i] - 3, { size: 9 }));
      const height = Math.max(...cells.map((c) => c.length)) * 4.6 + 3;
      if (this.y + height > BOTTOM) {
        this.doc.addPage();
        this.y = 24;
        header();
      }
      cells.forEach((_, i) => place(cells, i, this.y, { size: 9 }));
      this.y += height;
      this.rule(this.y - 4.2);
      this.y += 1.4;
    }
  }

  blob() {
    return this.doc.output("blob");
  }
}

export async function receiptPdf(m: ReceiptModel): Promise<Blob> {
  const p = await PdfWriter.create();
  p.band(40);
  p.text(m.business.name, LEFT, 19, { display: true, size: 21 });
  p.text(m.business.lines.join("  ·  "), LEFT, 27, { size: 8 });
  p.text(m.title, RIGHT, 19, { display: true, size: 14, align: "right" });
  p.text(m.number, RIGHT, 27, { size: 9.5, align: "right" });

  p.y = 54;
  p.text(m.party.heading, LEFT, p.y, { size: 8, color: MUTED });
  p.text(m.party.name, LEFT, p.y + 6.5, { size: 11.5, bold: true });
  const partyLines = m.party.lines.flatMap((l) => p.wrap(l, 85, { size: 9 }));
  partyLines.forEach((l, i) => p.text(l, LEFT, p.y + 12 + i * 4.8, { size: 9, color: MUTED }));
  m.meta.forEach((row, i) => {
    p.text(row.label, 128, p.y + i * 6, { size: 9, color: MUTED });
    p.text(row.value, RIGHT, p.y + i * 6, { size: 9, align: "right" });
  });
  p.y += Math.max(16 + partyLines.length * 4.8, m.meta.length * 6) + 8;

  if (m.stamp) p.text(m.stamp, RIGHT, p.y - 4, { display: true, size: 18, color: BAD, align: "right" });

  if (m.items.length) {
    p.table(["Item", "Qty", "Price", "Amount"], [92, 18, 32, 32], m.items.map((i) => [i.description ? `${i.name}\n${i.description}` : i.name, i.quantity, i.price, i.total]));
    p.y += 3;
  }
  const pair = (row: { label: string; value: string; strong?: boolean }, x: number) => {
    p.room(8);
    p.text(row.label, x, p.y, { size: 9.5, color: row.strong ? INK : MUTED, bold: row.strong });
    const value = p.wrap(row.value, RIGHT - x - 42, { size: 9.5, bold: row.strong });
    value.forEach((line, i) => p.text(line, RIGHT, p.y + i * 4.8, { size: 9.5, bold: row.strong, align: "right" }));
    p.y += 6.5 + (value.length - 1) * 4.8;
  };
  m.totals.forEach((row) => pair(row, 112));

  p.room(26);
  p.y += 2;
  const [x, width] = m.items.length ? [112, 80] : [LEFT, 174];
  p.doc.setFillColor(FROST).roundedRect(x, p.y, width, 17, 3, 3, "F");
  p.text(m.hero.label, x + 6, p.y + 10.5, { size: 9.5 });
  p.text(m.hero.value, x + width - 6, p.y + 11.2, { display: true, size: 16, color: BLUE, align: "right" });
  p.y += 28;
  m.details.forEach((row) => pair(row, LEFT));
  if (m.footer) {
    p.room(18);
    p.y += 8;
    p.text(m.footer, 105, p.y, { display: true, size: 11, color: BLUE, align: "center" });
  }
  return p.blob();
}
