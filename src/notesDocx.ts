import * as fs from "node:fs/promises";
import * as path from "node:path";
import { zipSync } from "fflate";
import type { SessionData } from "./types";

export async function createNotesDocx(
  session: SessionData,
): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const imageRelationships: string[] = [];
  const noteContents: string[] = [];
  let imageIndex = 0;

  for (const note of session.notes) {
    noteContents.push(
      docxParagraph((note.type || "observation").toUpperCase(), true),
      docxParagraph(`Created: ${note.timestamp}`),
      ...note.text.split(/\r?\n/).map((line) => docxParagraph(line)),
    );

    if (!note.screenshotId) {
      noteContents.push(docxParagraph("Attached screenshot: none"));
      continue;
    }

    const screenshot = session.screenshots.find(
      (item) => item.id === note.screenshotId,
    );
    if (!screenshot) {
      throw new Error(
        `Note ${note.id} references a screenshot that is missing from this session.`,
      );
    }

    const image = await fs.readFile(
      path.join(session.folderPath, screenshot.filename),
    );
    imageIndex += 1;
    const relationshipId = `rIdImage${imageIndex}`;
    const imageName = `image${imageIndex}.png`;
    const width = Math.max(1, image.readUInt32BE(16));
    const height = Math.max(1, image.readUInt32BE(20));
    const scale = Math.min(5_800_000 / width, 7_800_000 / height);
    const extentWidth = Math.round(width * scale);
    const extentHeight = Math.round(height * scale);
    files[`word/media/${imageName}`] = image;
    imageRelationships.push(
      `<Relationship Id="${relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${imageName}"/>`,
    );
    noteContents.push(
      docxParagraph(`Attached screenshot: ${screenshot.filename}`),
      `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${extentWidth}" cy="${extentHeight}"/><wp:docPr id="${imageIndex}" name="${xmlEscape(screenshot.filename)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${imageIndex}" name="${xmlEscape(screenshot.filename)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${extentWidth}" cy="${extentHeight}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
    );
  }

  if (session.notes.length === 0) {
    noteContents.push(docxParagraph("No notes were recorded."));
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${docxParagraph(session.name, true)}${noteContents.join("")}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`;
  const filesRootRelationships = [
    `<Relationship Id="rIdDocument" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>`,
  ];
  files["[Content_Types].xml"] = new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  files["_rels/.rels"] = new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${filesRootRelationships.join("")}</Relationships>`,
  );
  files["word/document.xml"] = new TextEncoder().encode(documentXml);
  files["word/_rels/document.xml.rels"] = new TextEncoder().encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${imageRelationships.join("")}</Relationships>`,
  );
  return zipSync(files, { level: 6 });
}

function docxParagraph(value: string, bold = false): string {
  const runProperties = bold ? "<w:rPr><w:b/></w:rPr>" : "";
  return `<w:p><w:r>${runProperties}<w:t xml:space="preserve">${xmlEscape(value)}</w:t></w:r></w:p>`;
}

function xmlEscape(value: string): string {
  const validXmlText = [...value]
    .filter((character) => {
      const codePoint = character.codePointAt(0);
      if (codePoint === undefined) {
        return false;
      }
      return (
        codePoint === 0x9 ||
        codePoint === 0xa ||
        codePoint === 0xd ||
        (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
        (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
        (codePoint >= 0x10000 && codePoint <= 0x10ffff)
      );
    })
    .join("");
  return validXmlText.replace(/[<>&"']/g, (character) => {
    switch (character) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      default:
        return "&apos;";
    }
  });
}
