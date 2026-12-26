import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";

const MAX_WIDTH = 1400;

function parseHexColor(hex: string): { r: number; g: number; b: number; alpha: number } {
  const clean = hex.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
      alpha: 1,
    };
  }
  return { r: 38, g: 33, b: 29, alpha: 1 };
}

function buildWatermarkSvg(width: number, height: number, text: string, opacity: number): Buffer {
  const safeOp = Math.max(0.16, Math.min(0.24, opacity));
  const strokeOp = Number((safeOp * 0.65).toFixed(3));
  const fontSize = Math.max(22, Math.round(Math.min(width, height) * 0.052));
  const badgeFont = Math.max(12, Math.round(Math.min(width, height) * 0.02));
  const badgeW = Math.max(190, Math.round(badgeFont * 15));
  const badgeH = Math.round(badgeFont * 2.2);
  const bx = width - badgeW - 16;
  const by = height - badgeH - 16;

  const lines: string[] = [];
  const stepX = Math.max(240, fontSize * 8);
  const stepY = Math.max(120, fontSize * 3.8);
  for (let y = -height; y <= height * 2; y += stepY) {
    const offset = Math.round(y / stepY) % 2 === 0 ? 0 : stepX / 2;
    for (let x = -width; x <= width * 2; x += stepX) {
      lines.push(
        `<text x="${x + offset}" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-weight="800" font-size="${fontSize}" letter-spacing="4" fill="rgba(255,255,255,${safeOp})" stroke="rgba(15,23,42,${strokeOp})" stroke-width="1">${text}</text>`
      );
    }
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <g transform="rotate(-28 ${width / 2} ${height / 2})">
        ${lines.join("")}
      </g>
      <rect x="${bx}" y="${by}" width="${badgeW}" height="${badgeH}" rx="6" fill="rgba(15,23,42,0.72)"/>
      <text x="${bx + badgeW / 2}" y="${by + badgeH * 0.66}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="${badgeFont}" letter-spacing="2" fill="rgba(255,255,255,0.92)">OEUVRALIS • ${text}</text>
    </svg>
  `;
  return Buffer.from(svg);
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const roomFile = form.get("room_image");
    const artFile = form.get("artwork_image");

    if (!(roomFile instanceof File) || !(artFile instanceof File)) {
      return NextResponse.json({ detail: "room_image and artwork_image are required" }, { status: 400 });
    }

    const centerX = Number(form.get("center_x") ?? 0.5);
    const centerY = Number(form.get("center_y") ?? 0.38);
    const scale = Math.max(0.08, Math.min(0.8, Number(form.get("scale") ?? 0.3)));
    const rotationDeg = Number(form.get("rotation_deg") ?? 0);
    const frameColor = String(form.get("frame_color") ?? "#26211d");
    const opacity = Math.max(0.16, Math.min(0.24, Number(form.get("opacity") ?? 0.2)));
    const embedMetadata = String(form.get("embed_metadata") ?? "true") !== "false";
    const purgeAfterRender = String(form.get("purge_after_render") ?? "true") !== "false";
    const watermarkText = process.env.WATERMARK_TEXT || "SIMULATION";

    const roomBuf = Buffer.from(await roomFile.arrayBuffer());
    const artBuf = Buffer.from(await artFile.arrayBuffer());

    // Normalize orientation & cap width at 1400px (strips private EXIF from room photo)
    let roomPipeline = sharp(roomBuf).rotate();
    const roomMeta = await roomPipeline.metadata();
    const origW = roomMeta.width || 1280;
    const origH = roomMeta.height || 800;
    const rw = origW > MAX_WIDTH ? MAX_WIDTH : origW;
    const rh = origW > MAX_WIDTH ? Math.round((origH * MAX_WIDTH) / origW) : origH;
    roomPipeline = roomPipeline.resize(rw, rh, { fit: "fill" });

    // Resize & frame artwork
    const artMeta = await sharp(artBuf).rotate().metadata();
    const artAspect = (artMeta.height || 420) / Math.max(1, artMeta.width || 600);
    const targetW = Math.max(48, Math.round(rw * scale));
    const targetH = Math.max(48, Math.round(targetW * artAspect));
    const border = Math.max(6, Math.round(targetW * 0.032));

    let framedArt = await sharp(artBuf)
      .rotate()
      .resize(targetW, targetH, { fit: "fill" })
      .extend({
        top: border,
        bottom: border,
        left: border,
        right: border,
        background: parseHexColor(frameColor),
      })
      .png()
      .toBuffer();

    if (Math.abs(rotationDeg) > 0.2) {
      framedArt = await sharp(framedArt)
        .rotate(rotationDeg, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
    }

    const framedMeta = await sharp(framedArt).metadata();
    const fw = framedMeta.width || targetW + border * 2;
    const fh = framedMeta.height || targetH + border * 2;

    const left = Math.max(0, Math.min(rw - fw, Math.round(rw * centerX - fw / 2)));
    const top = Math.max(0, Math.min(rh - fh, Math.round(rh * centerY - fh / 2)));

    // Soft drop shadow SVG
    const shadowPad = 24;
    const shadowSvg = Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="${fw + shadowPad * 2}" height="${fh + shadowPad * 2}">
        <defs>
          <filter id="s" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="10"/>
          </filter>
        </defs>
        <rect x="${shadowPad + 8}" y="${shadowPad + 12}" width="${fw}" height="${fh}" rx="2" fill="rgba(0,0,0,0.48)" filter="url(#s)"/>
      </svg>
    `);

    const watermarkSvg = buildWatermarkSvg(rw, rh, watermarkText, opacity);

    let outputPipeline = roomPipeline.composite([
      {
        input: shadowSvg,
        left: Math.max(0, left - shadowPad),
        top: Math.max(0, top - shadowPad),
      },
      { input: framedArt, left, top },
      { input: watermarkSvg, left: 0, top: 0 },
    ]);

    if (embedMetadata) {
      outputPipeline = outputPipeline.withExif({
        IFD0: {
          ImageDescription: "Generated simulation - Oeuvralis",
          Software: "Oeuvralis 3D Wall Simulator",
          Copyright: "Oeuvralis - Visualisation non contractuelle",
        },
      });
    }

    const finalPng = await outputPipeline.png({ compressionLevel: 8 }).toBuffer();

    return new NextResponse(new Uint8Array(finalPng), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": 'attachment; filename="oeuvralis-simulation.png"',
        "X-Oeuvralis-Watermark": watermarkText,
        "X-Oeuvralis-Metadata": embedMetadata ? "Generated simulation - Oeuvralis" : "disabled",
        "X-Oeuvralis-Loi25-Purged": purgeAfterRender ? "true" : "session-only",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: `Erreur rendu serveur : ${err instanceof Error ? err.message : "inconnue"}` },
      { status: 500 }
    );
  }
}
