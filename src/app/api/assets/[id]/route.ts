import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { Asset } from "@/server/models";
import { authed, errorResponse } from "@/server/http";
import { getActor } from "@/server/auth/current";
import { storageProvider } from "@/server/providers/storage";
import { deleteAsset, getAssetForActor } from "@/server/services/assets";

export const dynamic = "force-dynamic";

const SIGNED_URL_TTL_SECONDS = 300;

/**
 * Authenticated file delivery. Access is checked on every request; private files get a
 * 5-minute signed URL (Cloudinary) or are streamed by the app (local dev storage).
 */
const PUBLIC_KINDS = new Set(["listing_image", "listing_floor_plan", "room_share_image", "exit_listing_image"]);

export async function GET(req: import("next/server").NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (/^[a-f0-9]{24}$/i.test(id)) {
      await connectDb();
      const pub = await Asset.findOne({ _id: id, status: "active" }).select("kind storageKey mimeType access").lean();
      // Marketplace photos are public: serve them to anyone, cached, from the CDN when available.
      if (pub && PUBLIC_KINDS.has(pub.kind)) {
        const w = Number(req.nextUrl.searchParams.get("w"));
        const storage = storageProvider();
        const cdn = storage.publicImageUrl(pub.storageKey, [320, 640, 960, 1600].includes(w) ? w : undefined);
        if (cdn) return NextResponse.redirect(cdn, { status: 302, headers: { "cache-control": "public, max-age=86400" } });
        const body = await storage.read(pub.storageKey);
        return new Response(new Uint8Array(body), { headers: { "content-type": pub.mimeType, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" } });
      }
    }
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Please sign in to continue" } }, { status: 401 });
    return await privateGet(req, actor, id);
  } catch (e) {
    return errorResponse(e);
  }
}

async function privateGet(req: import("next/server").NextRequest, actor: import("@/server/auth/actor").Actor, id: string) {
  const asset = await getAssetForActor(actor, id);
  const download = req.nextUrl.searchParams.get("download") === "1";
  const storage = storageProvider();
  const url = await storage.deliveryUrl(asset.storageKey, asset.access, asset.mimeType, SIGNED_URL_TTL_SECONDS);
  if (url) {
    return NextResponse.redirect(url, { status: 302, headers: { "cache-control": "private, no-store" } });
  }
  const body = await storage.read(asset.storageKey);
  const safeName = asset.displayName.replace(/[^\w.\- ()]/g, "_");
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": asset.mimeType,
      "content-length": String(body.length),
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "cache-control": "private, no-store",
    },
  });
}

export const DELETE = authed<{ id: string }>({ roles: ["landlord", "tenant", "admin"] }, async ({ actor, params }) => {
  await deleteAsset(actor, params.id);
  return { ok: true };
});
