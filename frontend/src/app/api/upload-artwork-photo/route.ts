import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Storage } from "@google-cloud/storage";
import sharp from "sharp";

const BUCKET_NAME = process.env.GCS_MEDIA_BUCKET || "oeuvralis-media-939863183871";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const storage = new Storage();

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "Fichier image requis (champ 'file')." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ detail: "L'image dépasse la taille maximale de 15 Mo." }, { status: 413 });
    }
    if (file.type && !file.type.startsWith("image/")) {
      return NextResponse.json({ detail: "Seuls les fichiers image (JPG, PNG, WebP) sont acceptés." }, { status: 400 });
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());

    // Loi 25 Québec : auto-orientation + suppression complète de toutes les métadonnées EXIF/GPS
    const sanitizedJpeg = await sharp(rawBuffer)
      .rotate()
      .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();

    const objectId = crypto.randomUUID().replace(/-/g, "");
    const objectName = `artworks/${objectId}.jpg`;

    const bucket = storage.bucket(BUCKET_NAME);
    const gcsFile = bucket.file(objectName);

    await gcsFile.save(sanitizedJpeg, {
      contentType: "image/jpeg",
      resumable: false,
      metadata: {
        cacheControl: "public, max-age=31536000, immutable",
        metadata: {
          loi25ExifStripped: "true",
          uploadedAt: new Date().toISOString(),
        },
      },
    });

    return NextResponse.json({
      objectName,
      imageUrl: `/api/media/${objectName}`,
      bytes: sanitizedJpeg.length,
      exifStripped: true,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: `Erreur téléversement Cloud Storage : ${err instanceof Error ? err.message : "inconnue"}` },
      { status: 500 }
    );
  }
}
