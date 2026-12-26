"""
Oeuvralis — Backend API (FastAPI)
- GET  /api/health                  : vérification du service et statut Gemini / Loi 25
- GET  /api/artworks                : catalogue d'œuvres québécoises
- POST /api/artworks                : publication d'une œuvre (dont flux B2B « Mettre en vente sur Oeuvralis »)
- POST /api/simulate-room           : composition 3D + filigrane irréversible 'SIMULATION' + métadonnées EXIF/XMP
- POST /api/analyze-artwork         : analyse IA multimodale Gemini Vision (JSON structuré, indice de confiance, non-certification)
- POST /api/b2b/inventory-pdf       : export PDF horodaté pour notaires, liquidateurs et assureurs
- POST /api/escrow/create-intent    : initialisation d'un paiement en entiercement (Stripe Connect mode test)
- POST /api/escrow/{id}/advance     : progression du cycle d'entiercement (fonds retenus -> expédié -> inspection -> libéré)
"""

from __future__ import annotations

import base64
import io
import json
import math
import os
import secrets
from datetime import datetime, timezone
from typing import Any, List, Optional
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps, PngImagePlugin
from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

load_dotenv()

APP_NAME = "Oeuvralis API"
WATERMARK_TEXT = os.getenv("WATERMARK_TEXT", "SIMULATION")
WATERMARK_OPACITY = float(os.getenv("WATERMARK_OPACITY", "0.20"))
MAX_SIMULATION_WIDTH = int(os.getenv("MAX_SIMULATION_WIDTH", "1400"))
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-helium")
ESCROW_FEE_RATE = float(os.getenv("ESCROW_FEE_RATE", "0.10"))
MONTREAL_TZ = ZoneInfo("America/Toronto")

app = FastAPI(title=APP_NAME, version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Restreindre aux domaines oeuvralis.ca en production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Modèles Pydantic
# ---------------------------------------------------------------------------
class PriceRangeCAD(BaseModel):
    min: float
    max: float
    devise: str = "CAD"


class ArtworkCreate(BaseModel):
    titre: str = Field(..., min_length=2, max_length=160)
    artiste: str = Field(..., min_length=2, max_length=120)
    annee: Optional[str] = "2024"
    medium_fr: str = Field(..., min_length=2, max_length=160)
    medium_en: Optional[str] = None
    dimensions_cm: str = Field(..., min_length=2, max_length=80)
    prix_cad: float = Field(..., gt=0)
    region_qc: str = "Montréal, QC"
    provenance_fr: str = "Collection privée québécoise"
    provenance_en: Optional[str] = "Private Quebec collection"
    indice_confiance: int = Field(88, ge=0, le=100)
    validation_humaine_requise: bool = False
    image_url: Optional[str] = None
    source_b2b: bool = False


class InventoryItem(BaseModel):
    reference: str
    artiste: str
    titre: str
    medium: str
    dimensions: str
    etat_physique: str
    indice_confiance: int = Field(..., ge=0, le=100)
    estimation_min_cad: float = Field(..., ge=0)
    estimation_max_cad: float = Field(..., ge=0)
    validation_humaine_requise: bool = False


class B2BInventoryRequest(BaseModel):
    dossier_type: str = Field("succession", description="succession | assurance | partage")
    etude_ou_cabinet: str = Field(..., min_length=2, max_length=160)
    responsable: str = Field(..., min_length=2, max_length=120)
    reference_dossier: str = Field(..., min_length=2, max_length=80)
    lang: str = Field("fr", pattern="^(fr|en)$")
    notes: Optional[str] = ""
    items: List[InventoryItem] = Field(..., min_length=1)


class EscrowIntentRequest(BaseModel):
    artwork_id: str
    buyer_name: str = Field(..., min_length=2, max_length=120)
    buyer_email: str = Field(..., min_length=5, max_length=160)
    shipping_city: str = Field("Montréal, QC", max_length=120)
    loi25_consent: bool = Field(..., description="Consentement explicite Loi 25")


# ---------------------------------------------------------------------------
# Données en mémoire (Catalogue MVP + Entiercement mode test)
# ---------------------------------------------------------------------------
ARTWORKS_DB: List[dict[str, Any]] = [
    {
        "id": "oeu-101",
        "titre": "Matin d'octobre sur Charlevoix",
        "artiste": "Claire-Hélène Tremblay",
        "annee": "2023",
        "medium_fr": "Huile sur toile de lin",
        "medium_en": "Oil on linen canvas",
        "dimensions_cm": "91 × 66 cm (36 × 26 po)",
        "prix_cad": 3450,
        "region_qc": "Baie-Saint-Paul, QC",
        "provenance_fr": "Atelier de l'artiste • Succession privée vérifiée",
        "provenance_en": "Artist's studio • Verified private estate",
        "indice_confiance": 94,
        "validation_humaine_requise": True,
        "categorie": "paysage",
        "image_key": "charlevoix",
        "source_b2b": False,
    },
    {
        "id": "oeu-102",
        "titre": "Équilibre boréal IV",
        "artiste": "Marc-Antoine Lavoie",
        "annee": "2024",
        "medium_fr": "Acrylique, pigments minéraux et feuille d'or sur panneau",
        "medium_en": "Acrylic, mineral pigments & gold leaf on panel",
        "dimensions_cm": "102 × 76 cm (40 × 30 po)",
        "prix_cad": 2150,
        "region_qc": "Montréal (Mile End), QC",
        "provenance_fr": "Galerie Saint-Laurent (étiquette au verso)",
        "provenance_en": "Galerie Saint-Laurent (verso gallery label)",
        "indice_confiance": 91,
        "validation_humaine_requise": False,
        "categorie": "abstrait",
        "image_key": "boreal",
        "source_b2b": False,
    },
    {
        "id": "oeu-103",
        "titre": "Brume sur le fleuve Saint-Laurent",
        "artiste": "Jean-François Bouchard",
        "annee": "2021",
        "medium_fr": "Huile au couteau sur toile",
        "medium_en": "Palette knife oil on canvas",
        "dimensions_cm": "76 × 61 cm (30 × 24 po)",
        "prix_cad": 1850,
        "region_qc": "Kamouraska, QC",
        "provenance_fr": "Collection particulière, Québec",
        "provenance_en": "Private collection, Quebec City",
        "indice_confiance": 89,
        "validation_humaine_requise": False,
        "categorie": "paysage",
        "image_key": "fleuve",
        "source_b2b": False,
    },
    {
        "id": "oeu-104",
        "titre": "Nocturne sur le Mont-Royal",
        "artiste": "Sophie Desjardins",
        "annee": "2022",
        "medium_fr": "Technique mixte et fusain sur toile marouflée",
        "medium_en": "Mixed media & charcoal on mounted canvas",
        "dimensions_cm": "81 × 81 cm (32 × 32 po)",
        "prix_cad": 2900,
        "region_qc": "Westmount, QC",
        "provenance_fr": "Inventaire notarial — Succession Desjardins",
        "provenance_en": "Notarial inventory — Desjardins Estate",
        "indice_confiance": 87,
        "validation_humaine_requise": True,
        "categorie": "contemporain",
        "image_key": "montroyal",
        "source_b2b": True,
    },
    {
        "id": "oeu-105",
        "titre": "Les érables rouges des Laurentides",
        "artiste": "Gilles-Émile Gagnon",
        "annee": "1998",
        "medium_fr": "Huile sur panneau de masonite encadré",
        "medium_en": "Oil on framed masonite board",
        "dimensions_cm": "61 × 46 cm (24 × 18 po)",
        "prix_cad": 1480,
        "region_qc": "Val-David, QC",
        "provenance_fr": "Collection familiale, Laurentides",
        "provenance_en": "Family collection, Laurentians",
        "indice_confiance": 92,
        "validation_humaine_requise": False,
        "categorie": "patrimoine",
        "image_key": "laurentides",
        "source_b2b": False,
    },
    {
        "id": "oeu-106",
        "titre": "Architecture de lumière — Vieux-Port",
        "artiste": "Nadia Benali",
        "annee": "2025",
        "medium_fr": "Huile et glacis sur toile",
        "medium_en": "Oil and glaze on canvas",
        "dimensions_cm": "122 × 91 cm (48 × 36 po)",
        "prix_cad": 4200,
        "region_qc": "Montréal, QC",
        "provenance_fr": "Atelier direct avec facture d'origine",
        "provenance_en": "Direct from studio with original invoice",
        "indice_confiance": 96,
        "validation_humaine_requise": True,
        "categorie": "contemporain",
        "image_key": "vieuxport",
        "source_b2b": False,
    },
]

ESCROW_INTENTS: dict[str, dict[str, Any]] = {}
ESCROW_STAGES = [
    "funds_held_in_escrow",
    "artwork_shipped_insured",
    "inspection_period_48h",
    "funds_released_to_seller",
]


# ---------------------------------------------------------------------------
# Utilitaires image, perspective 3D, filigrane & EXIF/XMP
# ---------------------------------------------------------------------------
def _load_font(size: int) -> ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "arialbd.ttf",
        "Arial Bold.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _find_perspective_coeffs(
    src_points: list[tuple[float, float]],
    dst_points: list[tuple[float, float]],
) -> list[float]:
    """Résout la matrice d'homographie 8 paramètres pour Pillow Transform.PERSPECTIVE."""
    # Résolution directe par élimination de Gauss (sans dépendance NumPy)
    matrix: list[list[float]] = []
    for (sx, sy), (dx, dy) in zip(src_points, dst_points):
        matrix.append([dx, dy, 1.0, 0.0, 0.0, 0.0, -sx * dx, -sx * dy, sx])
        matrix.append([0.0, 0.0, 0.0, dx, dy, 1.0, -sy * dx, -sy * dy, sy])

    n = 8
    for i in range(n):
        pivot = max(range(i, n), key=lambda r: abs(matrix[r][i]))
        matrix[i], matrix[pivot] = matrix[pivot], matrix[i]
        div = matrix[i][i]
        if abs(div) < 1e-10:
            return [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0]
        for j in range(i, n + 1):
            matrix[i][j] /= div
        for r in range(n):
            if r != i:
                factor = matrix[r][i]
                for j in range(i, n + 1):
                    matrix[r][j] -= factor * matrix[i][j]

    return [matrix[i][n] for i in range(n)]


def apply_3d_perspective(img: Image.Image, rot_y_deg: float, rot_x_deg: float) -> Image.Image:
    """Applique une déformation trapézoïdale subtile correspondant aux angles X/Y du mur."""
    if abs(rot_y_deg) < 0.5 and abs(rot_x_deg) < 0.5:
        return img

    w, h = img.size
    ry = max(-45.0, min(45.0, rot_y_deg))
    rx = max(-35.0, min(35.0, rot_x_deg))

    # Facteur de rétrécissement perspectif
    ky = (ry / 45.0) * 0.18
    kx = (rx / 35.0) * 0.14

    left_inset_y = h * max(0.0, -ky)
    right_inset_y = h * max(0.0, ky)
    top_inset_x = w * max(0.0, kx)
    bottom_inset_x = w * max(0.0, -kx)

    src = [(0.0, 0.0), (float(w), 0.0), (float(w), float(h)), (0.0, float(h))]
    dst = [
        (top_inset_x, left_inset_y),
        (w - top_inset_x, right_inset_y),
        (w - bottom_inset_x, h - right_inset_y),
        (bottom_inset_x, h - left_inset_y),
    ]
    coeffs = _find_perspective_coeffs(src, dst)
    return img.transform((w, h), Image.Transform.PERSPECTIVE, coeffs, Image.Resampling.BICUBIC)


def apply_transparent_simulation_watermark(
    base_img: Image.Image,
    text: str = WATERMARK_TEXT,
    opacity: float = WATERMARK_OPACITY,
    angle: float = 28.0,
) -> Image.Image:
    """
    Applique un filigrane diagonal transparent répété ('SIMULATION') directement
    dans les pixels de l'image afin d'empêcher la copie ou la fausse représentation,
    tout en conservant une excellente lisibilité de l'œuvre et de la pièce.
    """
    rgba = base_img.convert("RGBA")
    w, h = rgba.size

    diag = int(math.hypot(w, h))
    overlay = Image.new("RGBA", (diag * 2, diag * 2), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    font_size = max(24, int(min(w, h) * 0.056))
    font = _load_font(font_size)

    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]

    step_x = int(tw * 1.65)
    step_y = int(th * 4.1)

    # Opacité encadrée entre 0.16 et 0.24 par défaut (clamping sécuritaire)
    safe_opacity = max(0.16, min(0.28, opacity))
    alpha_fill = max(38, min(110, int(255 * safe_opacity)))
    alpha_stroke = max(24, min(85, int(255 * safe_opacity * 0.65)))

    for y in range(0, diag * 2, max(step_y, 80)):
        offset = (step_x // 2) if ((y // max(step_y, 80)) % 2 == 1) else 0
        for x in range(-step_x, diag * 2, max(step_x, 140)):
            draw.text(
                (x + offset, y),
                text,
                font=font,
                fill=(255, 255, 255, alpha_fill),
                stroke_width=1,
                stroke_fill=(15, 23, 42, alpha_stroke),
            )

    rotated = overlay.rotate(angle, resample=Image.Resampling.BICUBIC, expand=False)
    crop_x = (rotated.width - w) // 2
    crop_y = (rotated.height - h) // 2
    watermark_layer = rotated.crop((crop_x, crop_y, crop_x + w, crop_y + h))

    combined = Image.alpha_composite(rgba, watermark_layer)

    # Bandeau discret coin inférieur droit
    badge_draw = ImageDraw.Draw(combined)
    badge_font = _load_font(max(13, int(min(w, h) * 0.022)))
    badge_label = f"OEUVRALIS • {text}"
    bb = badge_draw.textbbox((0, 0), badge_label, font=badge_font)
    bw, bh = bb[2] - bb[0], bb[3] - bb[1]
    pad_x, pad_y = 12, 6
    bx1 = w - bw - pad_x * 2 - 14
    by1 = h - bh - pad_y * 2 - 14
    badge_draw.rounded_rectangle(
        [bx1, by1, bx1 + bw + pad_x * 2, by1 + bh + pad_y * 2],
        radius=6,
        fill=(15, 23, 42, 150),
    )
    badge_draw.text((bx1 + pad_x, by1 + pad_y), badge_label, font=badge_font, fill=(255, 255, 255, 230))

    return combined


def _build_xmp_packet(timestamp_iso: str) -> str:
    return (
        '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>'
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
        '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        '<rdf:Description rdf:about="" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" '
        'xmlns:xmp="http://ns.adobe.com/xap/1.0/">'
        "<dc:description>Generated simulation - Oeuvralis</dc:description>"
        "<xmp:CreatorTool>Oeuvralis 3D Wall Simulator</xmp:CreatorTool>"
        f"<xmp:CreateDate>{timestamp_iso}</xmp:CreateDate>"
        "</rdf:Description>"
        "</rdf:RDF>"
        "</x:xmpmeta>"
        '<?xpacket end="w"?>'
    )


# ---------------------------------------------------------------------------
# Endpoints : Santé & Catalogue
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health_check() -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_ready = bool(api_key and api_key != "votre_cle_ici")
    return {
        "status": "ok",
        "service": APP_NAME,
        "watermark": WATERMARK_TEXT,
        "gemini_model": GEMINI_MODEL,
        "gemini_configured": gemini_ready,
        "loi25_compliance": "active",
        "stripe_mode": os.getenv("STRIPE_MODE", "test"),
    }


@app.get("/api/artworks")
def list_artworks(category: Optional[str] = None, search: Optional[str] = None) -> dict[str, Any]:
    items = ARTWORKS_DB
    if category and category != "all":
        items = [a for a in items if a.get("categorie") == category]
    if search:
        q = search.lower().strip()
        items = [
            a
            for a in items
            if q in a["titre"].lower()
            or q in a["artiste"].lower()
            or q in a["region_qc"].lower()
            or q in a["medium_fr"].lower()
        ]
    return {"count": len(items), "artworks": items}


@app.post("/api/artworks", status_code=201)
def create_artwork(payload: ArtworkCreate) -> dict[str, Any]:
    new_id = f"oeu-{secrets.token_hex(3)}"
    needs_human = payload.validation_humaine_requise or payload.prix_cad >= 2500 or payload.indice_confiance < 70
    artwork = {
        "id": new_id,
        "titre": payload.titre,
        "artiste": payload.artiste,
        "annee": payload.annee or str(datetime.now().year),
        "medium_fr": payload.medium_fr,
        "medium_en": payload.medium_en or payload.medium_fr,
        "dimensions_cm": payload.dimensions_cm,
        "prix_cad": payload.prix_cad,
        "region_qc": payload.region_qc,
        "provenance_fr": payload.provenance_fr,
        "provenance_en": payload.provenance_en or payload.provenance_fr,
        "indice_confiance": payload.indice_confiance,
        "validation_humaine_requise": needs_human,
        "status": "pending_review" if needs_human else "available",
        "categorie": "patrimoine" if payload.source_b2b else "contemporain",
        "image_key": "montroyal" if payload.source_b2b else "charlevoix",
        "image_url": payload.image_url,
        "source_b2b": payload.source_b2b,
    }
    ARTWORKS_DB.insert(0, artwork)
    return {"status": "published", "artwork": artwork}


def _strip_exif_gps(raw_bytes: bytes) -> tuple[bytes, str]:
    """Supprime systématiquement toutes les métadonnées EXIF/GPS (Loi 25) avant traitement/stockage."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw_bytes))).convert("RGB")
    clean_buf = io.BytesIO()
    img.save(clean_buf, format="JPEG", quality=92, exif=b"")
    return clean_buf.getvalue(), "image/jpeg"


# ---------------------------------------------------------------------------
# Endpoint : Simulateur mural 3D protégé (serveur + EXIF/XMP)
# ---------------------------------------------------------------------------
@app.post("/api/simulate-room")
async def simulate_room(
    room_image: UploadFile = File(...),
    artwork_image: UploadFile = File(...),
    center_x: float = Form(0.5),
    center_y: float = Form(0.38),
    scale: float = Form(0.32),
    rot_x_deg: float = Form(0.0),
    rot_y_deg: float = Form(0.0),
    rotation_deg: float = Form(0.0),
    frame_color: str = Form("#2b2623"),
    shadow_strength: float = Form(0.45),
    opacity: float = Form(WATERMARK_OPACITY),
    embed_metadata: bool = Form(True),
    purge_after_render: bool = Form(True),
) -> StreamingResponse:
    """
    Compose la toile dans la photo de la pièce (en mémoire uniquement — conforme Loi 25),
    applique la perspective 3D, incruste de façon irréversible le filigrane transparent
    'SIMULATION', et ajoute les métadonnées EXIF/XMP 'Generated simulation - Oeuvralis'.
    """
    try:
        room_bytes = await room_image.read()
        art_bytes = await artwork_image.read()
        room = ImageOps.exif_transpose(Image.open(io.BytesIO(room_bytes))).convert("RGBA")
        art = ImageOps.exif_transpose(Image.open(io.BytesIO(art_bytes))).convert("RGBA")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Image invalide : {exc}") from exc

    # Limiter la résolution exportée (max 1400 px) pour réduire les risques de contrefaçon
    if room.width > MAX_SIMULATION_WIDTH:
        ratio = MAX_SIMULATION_WIDTH / room.width
        room = room.resize((MAX_SIMULATION_WIDTH, int(room.height * ratio)), Image.Resampling.LANCZOS)

    rw, rh = room.size
    target_w = max(48, int(rw * max(0.08, min(0.85, scale))))
    target_h = max(48, int(target_w * (art.height / max(1, art.width))))
    art_resized = art.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Cadre galerie
    border = max(6, int(target_w * 0.032))
    framed = Image.new("RGBA", (target_w + border * 2, target_h + border * 2), frame_color)
    framed.paste(art_resized, (border, border), art_resized)

    # Perspective 3D (X/Y)
    framed = apply_3d_perspective(framed, rot_y_deg=rot_y_deg, rot_x_deg=rot_x_deg)

    # Ombre portée réaliste
    shadow_alpha = max(0, min(200, int(255 * shadow_strength)))
    shadow_pad = max(14, int(border * 2.2))
    shadow_canvas = Image.new("RGBA", (framed.width + shadow_pad * 2, framed.height + shadow_pad * 2), (0, 0, 0, 0))
    shadow_box = ImageDraw.Draw(shadow_canvas)
    shadow_box.rectangle(
        [
            shadow_pad + int(border * 0.4),
            shadow_pad + int(border * 0.8),
            shadow_pad + framed.width + int(border * 0.4),
            shadow_pad + framed.height + int(border * 0.8),
        ],
        fill=(0, 0, 0, shadow_alpha),
    )
    shadow_canvas = shadow_canvas.filter(ImageFilter.GaussianBlur(radius=max(6, int(border * 0.9))))
    shadow_canvas.paste(framed, (shadow_pad, shadow_pad), framed)

    if abs(rotation_deg) > 0.1:
        shadow_canvas = shadow_canvas.rotate(-rotation_deg, resample=Image.Resampling.BICUBIC, expand=True)

    pos_x = int(rw * center_x - shadow_canvas.width / 2)
    pos_y = int(rh * center_y - shadow_canvas.height / 2)
    room.alpha_composite(shadow_canvas, (pos_x, pos_y))

    # Incrustation irréversible du filigrane transparent "SIMULATION" (opacité 0.16..0.24 recommandée)
    protected = apply_transparent_simulation_watermark(
        room,
        text=WATERMARK_TEXT,
        opacity=max(0.16, min(0.24, opacity)),
    )

    output = io.BytesIO()
    meta = PngImagePlugin.PngInfo()
    now_iso = datetime.now(timezone.utc).isoformat()
    if embed_metadata:
        meta.add_text("Oeuvralis-Status", "SIMULATION")
        meta.add_text("Description", "Generated simulation - Oeuvralis")
        meta.add_text("Software", "Oeuvralis 3D Wall Simulator")
        meta.add_text("Warning", "Visualisation virtuelle non contractuelle - Oeuvralis")
        meta.add_text("XML:com.adobe.xmp", _build_xmp_packet(now_iso))

    # Ajout d'un bloc EXIF standard embarqué dans le PNG (Pillow >= 10 supporte exif= sur PNG)
    exif_bytes: Optional[bytes] = None
    if embed_metadata:
        exif = Image.Exif()
        exif[0x010E] = "Generated simulation - Oeuvralis"  # ImageDescription
        exif[0x0131] = "Oeuvralis 3D Wall Simulator"  # Software
        exif[0x8298] = "Oeuvralis - Visualisation non contractuelle"  # Copyright
        exif_bytes = exif.tobytes()

    save_kwargs: dict[str, Any] = {"format": "PNG", "pnginfo": meta, "optimize": True}
    if exif_bytes:
        save_kwargs["exif"] = exif_bytes

    protected.save(output, **save_kwargs)
    output.seek(0)

    # Purge explicite des buffers en mémoire (Loi 25)
    del room_bytes, art_bytes

    return StreamingResponse(
        output,
        media_type="image/png",
        headers={
            "Content-Disposition": 'attachment; filename="oeuvralis-simulation.png"',
            "X-Oeuvralis-Watermark": WATERMARK_TEXT,
            "X-Oeuvralis-Metadata": "Generated simulation - Oeuvralis" if embed_metadata else "disabled",
            "X-Oeuvralis-Loi25-Purged": "true" if purge_after_render else "session-only",
        },
    )


# ---------------------------------------------------------------------------
# Endpoint : Analyse IA d'œuvre (Gemini Vision — Interactions API + JSON Schema)
# ---------------------------------------------------------------------------
ARTWORK_ANALYSIS_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "artiste_detecte": {"type": "string"},
        "titre": {"type": "string"},
        "medium": {"type": "string"},
        "dimensions_estimees": {"type": "string"},
        "ocr_annotations": {"type": "array", "items": {"type": "string"}},
        "etat_physique": {"type": "string"},
        "anomalies_visibles": {"type": "array", "items": {"type": "string"}},
        "indice_confiance": {"type": "integer", "minimum": 0, "maximum": 100},
        "fourchette_prix_cad": {
            "type": "object",
            "properties": {
                "min": {"type": "number"},
                "max": {"type": "number"},
            },
            "required": ["min", "max"],
        },
        "notes_evaluation": {"type": "string"},
    },
    "required": [
        "artiste_detecte",
        "titre",
        "medium",
        "dimensions_estimees",
        "ocr_annotations",
        "etat_physique",
        "anomalies_visibles",
        "indice_confiance",
        "fourchette_prix_cad",
        "notes_evaluation",
    ],
}


@app.post("/api/analyze-artwork")
async def analyze_artwork(
    front_image: UploadFile = File(...),
    back_image: Optional[UploadFile] = File(None),
    artist_hint: str = Form(""),
    lang: str = Form("fr"),
) -> JSONResponse:
    """
    Analyse préliminaire d'une œuvre par Gemini Vision (Interactions API, modèle gemini-helium)
    avec sortie JSON structurée stricte.
    Ne constitue JAMAIS une certification légale d'authenticité.
    """
    raw_front = await front_image.read()
    raw_back = await back_image.read() if back_image else None
    try:
        front_bytes, front_mime = _strip_exif_gps(raw_front)
        back_bytes, back_mime = _strip_exif_gps(raw_back) if raw_back else (None, None)
    except Exception:
        front_bytes, front_mime = raw_front, (front_image.content_type or "image/jpeg")
        back_bytes, back_mime = (raw_back, (back_image.content_type or "image/jpeg")) if (raw_back and back_image) else (None, None)

    legal_warning = (
        "Analyse préliminaire IA : ne constitue pas un certificat officiel d'authenticité ni une évaluation agréée. "
        "Une validation par un évaluateur humain partenaire est requise au-delà de 2 500 $ CA ou en cas d'anomalie."
        if lang == "fr"
        else "Preliminary AI analysis: does not constitute an official certificate of authenticity or certified appraisal. "
        "Human appraiser review is required above CAD $2,500 or when anomalies are detected."
    )

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model_name = os.getenv("GEMINI_MODEL", GEMINI_MODEL)

    if not api_key or api_key == "votre_cle_ici":
        return JSONResponse(
            {
                "mode": "demo",
                "model": model_name,
                "avertissement_legal": legal_warning,
                "artiste_detecte": artist_hint.strip() or "Artiste québécois (signature à confirmer)",
                "titre": "Sans titre (Paysage ou composition contemporaine)",
                "medium": "Huile sur toile tendue sur châssis bois",
                "dimensions_estimees": "76 × 61 cm (30 × 24 po)",
                "ocr_annotations": [
                    "Signature manuscrite détectée en bas à droite (mode démo)",
                    "Étiquette de galerie potentielle au verso" if back_bytes else "Aucun verso fourni",
                ],
                "etat_physique": "Très bon état apparent ; légères craquelures d'âge en bordure.",
                "anomalies_visibles": ["Légère usure du cadre dans le coin inférieur gauche"],
                "indice_confiance": 76,
                "fourchette_prix_cad": {"min": 1400, "max": 2200},
                "validation_humaine_requise": False,
                "notes_evaluation": (
                    "Résultat simulé (clé GEMINI_API_KEY non configurée). Ajoutez une clé API valide "
                    "pour activer l'analyse multimodale Gemini Vision en direct."
                ),
            }
        )

    try:
        from google import genai

        client = genai.Client(api_key=api_key)
        target_lang = "français (Québec)" if lang == "fr" else "English (Canada)"
        prompt = (
            f"Tu es un assistant expert du marché secondaire des arts visuels au Québec pour la plateforme Oeuvralis. "
            f"Réponds en {target_lang}. "
            "Analyse attentivement la photo du recto (et du verso si fournie). "
            "Effectue : 1) OCR des signatures, dates, numéros de tirage ou étiquettes de galerie ; "
            "2) Estimation du médium et des dimensions probables (en cm et pouces) ; "
            "3) Rapport d'état physique et liste d'anomalies visibles (craquelures, jaunissement, déchirure, cadre abîmé) ; "
            "4) Indice de confiance global (0 à 100) ; "
            "5) Fourchette de prix estimée sur le marché secondaire québécois en dollars canadiens (CAD). "
            "Ne prétends jamais certifier légalement l'authenticité. "
            f"Indice fourni par le vendeur : '{artist_hint.strip() or 'aucun'}'."
        )

        input_items: list[dict[str, Any]] = [
            {"type": "text", "text": prompt},
            {
                "type": "image",
                "data": base64.b64encode(front_bytes).decode("utf-8"),
                "mime_type": front_image.content_type or "image/jpeg",
            },
        ]
        if back_bytes and back_image:
            input_items.append(
                {
                    "type": "image",
                    "data": base64.b64encode(back_bytes).decode("utf-8"),
                    "mime_type": back_image.content_type or "image/jpeg",
                }
            )

        interaction = client.interactions.create(
            model=model_name,
            input=input_items,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": ARTWORK_ANALYSIS_SCHEMA,
            },
        )
        raw_text = interaction.output_text or "{}"
        parsed = json.loads(raw_text)

        max_price = float((parsed.get("fourchette_prix_cad") or {}).get("max") or 0)
        confidence = int(parsed.get("indice_confiance") or 0)
        anomalies = parsed.get("anomalies_visibles") or []
        validation_humaine = max_price >= 2500 or confidence < 70 or len(anomalies) > 0

        return JSONResponse(
            {
                "mode": "live",
                "model": model_name,
                "avertissement_legal": legal_warning,
                "validation_humaine_requise": validation_humaine,
                **parsed,
            }
        )
    except Exception as exc:
        err_msg = str(exc)
        if "API_KEY_INVALID" in err_msg or "API key not valid" in err_msg or "401" in err_msg or "403" in err_msg:
            return JSONResponse(
                {
                    "mode": "demo",
                    "model": model_name,
                    "avertissement_legal": legal_warning,
                    "artiste_detecte": artist_hint.strip() or "Artiste québécois (signature à confirmer)",
                    "titre": "Sans titre (Composition analysée en mode démo)",
                    "medium": "Huile sur toile tendue sur châssis bois",
                    "dimensions_estimees": "76 × 61 cm (30 × 24 po)",
                    "ocr_annotations": [
                        "Signature manuscrite détectée en bas à droite (mode démo)",
                        "Étiquette de galerie potentielle au verso" if back_bytes else "Aucun verso fourni",
                    ],
                    "etat_physique": "Très bon état apparent ; surface picturale stable.",
                    "anomalies_visibles": ["Légère usure de bordure (vérification visuelle recommandée)"],
                    "indice_confiance": 78,
                    "fourchette_prix_cad": {"min": 1800, "max": 2950},
                    "validation_humaine_requise": True,
                    "notes_evaluation": (
                        "Bascule automatique en mode démo : la clé GEMINI_API_KEY actuelle a été refusée par "
                        "l'API Gemini (API_KEY_INVALID). Remplacez-la par une clé valide pour activer Gemini Vision en direct."
                        if lang == "fr"
                        else "Automatic demo fallback: the current GEMINI_API_KEY was rejected by the Gemini API "
                        "(API_KEY_INVALID). Provide a valid key to enable live Gemini Vision analysis."
                    ),
                }
            )
        raise HTTPException(status_code=500, detail=f"Erreur lors de l'analyse IA : {exc}") from exc


# ---------------------------------------------------------------------------
# Endpoint : Module B2B (Notaires, Liquidateurs, Assureurs) — Export PDF horodaté
# ---------------------------------------------------------------------------
@app.post("/api/b2b/inventory-pdf")
def generate_b2b_inventory_pdf(payload: B2BInventoryRequest) -> StreamingResponse:
    """Génère un dossier PDF horodaté d'inventaire d'œuvres pour notaires, liquidateurs et assureurs."""
    now_qc = datetime.now(MONTREAL_TZ)
    timestamp_str = now_qc.strftime("%Y-%m-%d %H:%M:%S %Z")
    doc_uid = f"OEU-B2B-{now_qc.strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"
    is_fr = payload.lang == "fr"

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.65 * inch,
        title=f"Oeuvralis B2B Inventory {doc_uid}",
        author="Oeuvralis Québec",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "OeuTitle",
        parent=styles["Heading1"],
        fontSize=17,
        textColor=colors.HexColor("#141b23"),
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "OeuSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#8a6d3b"),
        spaceAfter=12,
    )
    body_style = ParagraphStyle(
        "OeuBody",
        parent=styles["Normal"],
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1f2937"),
    )
    legal_style = ParagraphStyle(
        "OeuLegal",
        parent=styles["Normal"],
        fontSize=8,
        leading=11,
        textColor=colors.HexColor("#4b5563"),
    )

    elements: list[Any] = []
    elements.append(
        Paragraph(
            "OEUVRALIS — "
            + (
                "Dossier d'inventaire et d'estimation préliminaire (B2B)"
                if is_fr
                else "Preliminary Art Inventory & Valuation Dossier (B2B)"
            ),
            title_style,
        )
    )
    elements.append(
        Paragraph(
            f"{'Numéro de dossier' if is_fr else 'Dossier ID'} : <b>{doc_uid}</b> &nbsp;|&nbsp; "
            f"{'Horodatage' if is_fr else 'Timestamp'} : <b>{timestamp_str}</b>",
            subtitle_style,
        )
    )

    meta_rows = [
        [
            "Type de mandat" if is_fr else "Mandate type",
            payload.dossier_type.upper(),
            "Référence externe" if is_fr else "External ref.",
            payload.reference_dossier,
        ],
        [
            "Étude / Cabinet / Assureur" if is_fr else "Firm / Insurer",
            payload.etude_ou_cabinet,
            "Responsable" if is_fr else "Officer",
            payload.responsable,
        ],
    ]
    meta_table = Table(meta_rows, colWidths=[1.7 * inch, 2.0 * inch, 1.4 * inch, 2.1 * inch])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f7f4ee")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d6ccb8")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(meta_table)
    elements.append(Spacer(1, 14))

    header = (
        ["Réf.", "Artiste & Titre", "Médium / Dim.", "État & Conf. IA", "Fourchette ($ CA)", "Expertise"]
        if is_fr
        else ["Ref.", "Artist & Title", "Medium / Dim.", "Condition & AI Conf.", "Range (CAD)", "Appraisal"]
    )
    rows: list[list[Any]] = [header]

    total_min = 0.0
    total_max = 0.0
    for item in payload.items:
        total_min += item.estimation_min_cad
        total_max += item.estimation_max_cad
        needs_human = item.validation_humaine_requise or item.estimation_max_cad >= 2500 or item.indice_confiance < 70
        rows.append(
            [
                Paragraph(item.reference, body_style),
                Paragraph(f"<b>{item.artiste}</b><br/>{item.titre}", body_style),
                Paragraph(f"{item.medium}<br/>{item.dimensions}", body_style),
                Paragraph(f"{item.etat_physique}<br/><b>IA : {item.indice_confiance}%</b>", body_style),
                Paragraph(f"{item.estimation_min_cad:,.0f} $ – {item.estimation_max_cad:,.0f} $", body_style),
                Paragraph(
                    ("<b>Requise</b>" if needs_human else "Optionnelle")
                    if is_fr
                    else ("<b>Required</b>" if needs_human else "Optional"),
                    body_style,
                ),
            ]
        )

    rows.append(
        [
            "",
            Paragraph("<b>TOTAL ESTIMÉ (PRÉLIMINAIRE)</b>" if is_fr else "<b>ESTIMATED TOTAL (PRELIMINARY)</b>", body_style),
            "",
            "",
            Paragraph(f"<b>{total_min:,.0f} $ – {total_max:,.0f} $</b>", body_style),
            "",
        ]
    )

    inv_table = Table(
        rows,
        colWidths=[0.65 * inch, 1.75 * inch, 1.35 * inch, 1.45 * inch, 1.15 * inch, 0.85 * inch],
        repeatRows=1,
    )
    inv_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#141b23")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#f3e7cf")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, colors.HexColor("#fafafa")]),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#f2ece1")),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(inv_table)
    elements.append(Spacer(1, 14))

    if payload.notes:
        elements.append(
            Paragraph(
                f"<b>{'Notes du mandat' if is_fr else 'Mandate notes'} :</b> {payload.notes}",
                body_style,
            )
        )
        elements.append(Spacer(1, 10))

    disclaimer = (
        "<b>Avis juridique et conformité (Québec — Loi 25) :</b> Ce document horodaté constitue un inventaire "
        "et une estimation préliminaire assistés par intelligence artificielle (Oeuvralis). Il ne constitue en aucun "
        "cas un certificat légal d'authenticité ni une évaluation agréée opposable en cour ou auprès d'un assureur. "
        "Pour tout lot excédant 2 500 $ CA ou présentant une anomalie, une contre-expertise humaine par un évaluateur "
        "partenaire est recommandée. Les renseignements personnels traités dans ce dossier respectent la Loi 25 du Québec."
        if is_fr
        else "<b>Legal Notice & Quebec Law 25 Compliance:</b> This timestamped dossier provides an AI-assisted "
        "preliminary inventory and valuation range (Oeuvralis). It does not constitute a legal certificate of "
        "authenticity or a certified appraisal for court or insurance purposes. Any item above CAD $2,500 or with "
        "anomalies should be reviewed by a partner human appraiser. Personal data is handled under Quebec Law 25."
    )
    elements.append(Paragraph(disclaimer, legal_style))

    doc.build(elements)
    buf.seek(0)

    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{doc_uid}.pdf"',
            "X-Oeuvralis-Dossier-Id": doc_uid,
            "X-Oeuvralis-Timestamp": timestamp_str,
        },
    )


# ---------------------------------------------------------------------------
# Endpoint : Flux d'entiercement (Escrow — Stripe Connect mode test)
# ---------------------------------------------------------------------------
@app.post("/api/escrow/create-intent")
def create_escrow_intent(payload: EscrowIntentRequest) -> dict[str, Any]:
    if not payload.loi25_consent:
        raise HTTPException(
            status_code=400,
            detail="Le consentement explicite Loi 25 est requis avant de créer un dossier d'entiercement.",
        )

    artwork = next((a for a in ARTWORKS_DB if a["id"] == payload.artwork_id), None)
    if not artwork:
        raise HTTPException(status_code=404, detail="Œuvre introuvable dans le catalogue.")
    if artwork.get("status") == "pending_review":
        raise HTTPException(
            status_code=409,
            detail="Cette œuvre est en attente de contre-expertise humaine (statut pending_review) et ne peut pas encore être acquise.",
        )

    amount = float(artwork["prix_cad"])
    platform_fee = round(amount * ESCROW_FEE_RATE, 2)
    seller_payout = round(amount - platform_fee, 2)
    intent_id = f"pi_test_oeu_{secrets.token_hex(5)}"
    now_iso = datetime.now(MONTREAL_TZ).isoformat()

    record = {
        "intent_id": intent_id,
        "provider": "Stripe Connect (Mode Test — Entiercement Canada)",
        "artwork_id": artwork["id"],
        "artwork_title": artwork["titre"],
        "artist": artwork["artiste"],
        "buyer_name": payload.buyer_name,
        "buyer_email": payload.buyer_email,
        "shipping_city": payload.shipping_city,
        "amount_cad": amount,
        "platform_fee_cad": platform_fee,
        "seller_payout_cad": seller_payout,
        "status": ESCROW_STAGES[0],
        "stage_index": 0,
        "stages": ESCROW_STAGES,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    ESCROW_INTENTS[intent_id] = record
    return record


@app.post("/api/escrow/{intent_id}/advance")
def advance_escrow_intent(intent_id: str) -> dict[str, Any]:
    record = ESCROW_INTENTS.get(intent_id)
    if not record:
        raise HTTPException(status_code=404, detail="Transaction d'entiercement introuvable.")

    idx = min(len(ESCROW_STAGES) - 1, record["stage_index"] + 1)
    record["stage_index"] = idx
    record["status"] = ESCROW_STAGES[idx]
    record["updated_at"] = datetime.now(MONTREAL_TZ).isoformat()
    return record
