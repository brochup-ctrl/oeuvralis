import { NextRequest, NextResponse } from "next/server";
import { Storage } from "@google-cloud/storage";

const BUCKET_NAME = process.env.GCS_MEDIA_BUCKET || "oeuvralis-media-939863183871";
const SAFE_PATH_REGEX = /^artworks\/[a-f0-9]{32}\.jpg$/;

const storage = new Storage();

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path } = await context.params;
    const objectName = (path || []).join("/");

    if (!SAFE_PATH_REGEX.test(objectName)) {
      return NextResponse.json({ detail: "Invalid media path" }, { status: 400 });
    }

    const gcsFile = storage.bucket(BUCKET_NAME).file(objectName);
    const [exists] = await gcsFile.exists();
    if (!exists) {
      return NextResponse.json({ detail: "Media not found" }, { status: 404 });
    }

    const [buffer] = await gcsFile.download();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Oeuvralis-Exif-Stripped": "true",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Media fetch error" },
      { status: 500 }
    );
  }
}
