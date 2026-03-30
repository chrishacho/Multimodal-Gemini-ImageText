import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function createSamplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  const page1 = doc.addPage([595, 842]);
  page1.drawText("Executive Summary", { x: 50, y: 780, size: 20, font, color: rgb(0.1, 0.1, 0.1) });
  page1.drawText("The report states that Q4 revenue increased by 18 percent.", {
    x: 50,
    y: 740,
    size: 12,
    font,
  });
  page1.drawText("Main driver: enterprise renewals and upsell programs.", {
    x: 50,
    y: 720,
    size: 12,
    font,
  });

  const page2 = doc.addPage([595, 842]);
  page2.drawText("Risk Analysis", { x: 50, y: 780, size: 20, font, color: rgb(0.1, 0.1, 0.1) });
  page2.drawText("The document highlights supplier concentration as a key risk.", {
    x: 50,
    y: 740,
    size: 12,
    font,
  });
  page2.drawText("Mitigation includes dual sourcing in 2026.", {
    x: 50,
    y: 720,
    size: 12,
    font,
  });

  return await doc.save();
}
