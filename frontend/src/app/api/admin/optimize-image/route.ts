import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { Storage } from "@google-cloud/storage";
import sharp from "sharp";
import { verifyAdminRequest } from "@/lib/adminAuth";

const BUCKET_NAME = process.env.GCS_MEDIA_BUCKET || "oeuvralis-media-939863183871";
const NANO_BANANA_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3";
const storage = new Storage();

const TIGHT_CROP_DIRECTIVE =
  "CRITICAL FRAMING RULE: Crop tightly edge-to-edge with ZERO space, ZERO wall background, ZERO white/black border, and ZERO margin outside the subject (the canvas edges when frameless, or the outer frame edges when framed). Fill 100% of the output image cleanly edge-to-edge without cutting into or altering any part of the artwork or frame.";

const MODE_PROMPTS: Record<string, string> = {
  remove_glare:
    `Remove ALL glass reflections, fluorescent ceiling light tubes, window glare, and specular glare from this artwork photograph. Preserve 100% of the artwork's original brushwork, colors, textures, paper grain, handwritten signature, and edition number faithfully without inventing new elements. Maintain natural museum lighting and sharp detail. ${TIGHT_CROP_DIRECTIVE}`,
  extract_canvas:
    `Produce a clean, museum-grade, front-facing photograph of ONLY the artwork / canvas / print itself, completely WITHOUT its frame, WITHOUT the outer mat/passe-partout, and WITHOUT any wall background. Remove all glass reflections, ceiling light glare, and hotspots. Correct perspective distortion so the four edges of the artwork are perfectly straight, rectangular, and flush with the four edges of the output image. Preserve 100% of the original colors, textures, signature, and edition number faithfully. ${TIGHT_CROP_DIRECTIVE}`,
  clean_framed:
    `Produce a clean, museum-grade, front-facing photograph of this framed artwork KEEPING its original frame and mat/passe-partout intact. Remove ALL glass reflections, fluorescent light glare, shadows, and ALL wall background outside the frame. Straighten perspective so the four outer edges of the frame are perfectly straight, square, and flush with the four edges of the output image under even gallery lighting. Preserve 100% of the artwork details, signature, and frame finish. ${TIGHT_CROP_DIRECTIVE}`,
  studio_enhance:
    `Optimize this artwork photograph to museum-catalogue quality: remove any glare or uneven shadows, balance white balance and true-to-life pigment colors, gently sharpen fine brushwork and signature details, and straighten perspective while remaining 100% faithful to the original artwork. ${TIGHT_CROP_DIRECTIVE}`,
};

async function loadInputBuffer(form: FormData): Promise<Buffer | null> {
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    return Buffer.from(await file.arrayBuffer());
  }

  const sourceUrl = String(form.get("image_url") || "").trim();
  if (sourceUrl && /^\/api\/media\/artworks\/[a-f0-9]{32}\.jpg$/.test(sourceUrl)) {
    const objectPath = sourceUrl.replace(/^\/api\/media\//, "");
    const [buf] = await storage.bucket(BUCKET_NAME).file(objectPath).download();
    return buf;
  }

  return null;
}

export async function POST(req: NextRequest) {
  const authCheck = await verifyAdminRequest(req);
  if (!authCheck.ok) {
    return NextResponse.json({ detail: authCheck.detail }, { status: authCheck.status });
  }

  try {
    const form = await req.formData();
    const mode = String(form.get("mode") || "remove_glare").trim();
    const customPrompt = String(form.get("custom_prompt") || "").trim();

    const rawBuf = await loadInputBuffer(form);
    if (!rawBuf) {
      return NextResponse.json(
        { detail: "Aucune image fournie (téléversez une photo ou sélectionnez une œuvre avec photo)." },
        { status: 400 }
      );
    }

    // Mode 1: Deterministic Sharp photo adjustments (instant, no AI call)
    if (mode === "sharp_enhance") {
      const brightness = Math.max(0.5, Math.min(1.6, Number(form.get("brightness") || 1)));
      const saturation = Math.max(0.4, Math.min(1.8, Number(form.get("saturation") || 1)));
      const contrast = Math.max(0.6, Math.min(1.6, Number(form.get("contrast") || 1)));
      const sharpenSigma = Math.max(0, Math.min(4, Number(form.get("sharpen") || 0)));
      const rotateDeg = [0, 90, 180, 270].includes(Number(form.get("rotate") || 0))
        ? Number(form.get("rotate") || 0)
        : 0;
      const autoLevel = String(form.get("auto_level") || "false") === "true";

      let pipeline = sharp(rawBuf).rotate();
      if (rotateDeg !== 0) pipeline = pipeline.rotate(rotateDeg);
      if (autoLevel) pipeline = pipeline.normalize();
      pipeline = pipeline.modulate({ brightness, saturation });
      if (contrast !== 1) {
        pipeline = pipeline.linear(contrast, -(128 * (contrast - 1)));
      }
      if (sharpenSigma > 0) {
        pipeline = pipeline.sharpen({ sigma: sharpenSigma });
      }
      const outBuf = await pipeline
        .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 92, mozjpeg: true })
        .toBuffer();

      return NextResponse.json({
        mode: "sharp_enhance",
        engine: "sharp",
        data_url: `data:image/jpeg;base64,${outBuf.toString("base64")}`,
        bytes: outBuf.length,
      });
    }

    // Mode 2: Nano Banana 3 (Gemini Image Editing)
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        { detail: "Clé GEMINI_API_KEY absente sur le serveur." },
        { status: 503 }
      );
    }

    const prepared = await sharp(rawBuf)
      .rotate()
      .resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();

    const baseDirective =
      mode === "custom" && customPrompt
        ? `${customPrompt}. Preserve 100% of the authentic artwork style, colors, signature, and proportions faithfully. ${TIGHT_CROP_DIRECTIVE}`
        : MODE_PROMPTS[mode] || MODE_PROMPTS.remove_glare;

    const fullPrompt =
      customPrompt && mode !== "custom"
        ? `${baseDirective} Additional instruction: ${customPrompt}`
        : baseDirective;

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: NANO_BANANA_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { text: fullPrompt },
            { inlineData: { data: prepared.toString("base64"), mimeType: "image/jpeg" } },
          ],
        },
      ],
      config: {
        responseModalities: ["IMAGE"],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p.inlineData?.data);
    if (!imgPart?.inlineData?.data) {
      return NextResponse.json(
        { detail: "Nano Banana 3 n'a retourné aucune image optimisée. Réessayez avec une autre consigne." },
        { status: 502 }
      );
    }

    // Normalize output to clean stripped JPEG (Law 25) and trim any residual uniform outer margin
    const rawOutBuf = Buffer.from(imgPart.inlineData.data, "base64");
    let cleanedOut: Buffer;
    try {
      cleanedOut = await sharp(rawOutBuf)
        .trim({ threshold: 10 })
        .jpeg({ quality: 92, mozjpeg: true })
        .toBuffer();
    } catch {
      cleanedOut = await sharp(rawOutBuf)
        .jpeg({ quality: 92, mozjpeg: true })
        .toBuffer();
    }

    return NextResponse.json({
      mode,
      engine: NANO_BANANA_MODEL,
      data_url: `data:image/jpeg;base64,${cleanedOut.toString("base64")}`,
      bytes: cleanedOut.length,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur d'optimisation d'image IA" },
      { status: 500 }
    );
  }
}
