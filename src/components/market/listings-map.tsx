import { formatKobo } from "@/lib/money";
import type { ListingCard } from "@/server/services/listings";

const TILE = 256;
const W = 1024;
const H = 560;

const lngToX = (lng: number, z: number) => ((lng + 180) / 360) * TILE * 2 ** z;
const latToY = (lat: number, z: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z;
};

/**
 * Server-rendered map from OpenStreetMap tiles with a price marker per listing (no client map library).
 * Points are the public approximate locations (~100 m), never exact addresses.
 */
export function ListingsMap({ items, hrefBase = "/homes" }: { items: ListingCard[]; hrefBase?: string }) {
  const pts = items.filter((i) => i.point);
  if (!pts.length) {
    return <div className="grid h-72 place-items-center rounded-2xl border border-dashed border-cream-300 bg-white p-6 text-center text-sm text-ink-600">None of these homes has a map location yet. Switch to the list view to see them.</div>;
  }
  const lats = pts.map((p) => p.point!.lat);
  const lngs = pts.map((p) => p.point!.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  let z = 16;
  while (z > 9 && (lngToX(maxLng, z) - lngToX(minLng, z) > W - 160 || latToY(minLat, z) - latToY(maxLat, z) > H - 120)) z--;
  const cx = (lngToX(minLng, z) + lngToX(maxLng, z)) / 2;
  const cy = (latToY(minLat, z) + latToY(maxLat, z)) / 2;
  const left = cx - W / 2;
  const top = cy - H / 2;
  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + W) / TILE); tx++) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + H) / TILE); ty++) tiles.push({ x: tx, y: ty });
  }
  const max = 2 ** z;
  return (
    <figure className="overflow-hidden rounded-2xl border border-cream-300 bg-cream-100">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Map of ${pts.length} homes`}>
        {tiles.map((t) =>
          t.y >= 0 && t.y < max ? <image key={`${t.x}-${t.y}`} href={`https://tile.openstreetmap.org/${z}/${((t.x % max) + max) % max}/${t.y}.png`} x={t.x * TILE - left} y={t.y * TILE - top} width={TILE} height={TILE} /> : null,
        )}
        {pts.map((p) => {
          const x = lngToX(p.point!.lng, z) - left;
          const y = latToY(p.point!.lat, z) - top;
          const price = formatKobo(p.rentKobo).replace(/\.00$/, "").replace(/,000,000$/, "m").replace(/,000$/, "k");
          const w = price.length * 8 + 18;
          return (
            <a key={p.id} href={`${p.id.startsWith("demo-") ? "/demo/homes" : hrefBase}/${p.id}`} aria-label={`${p.id.startsWith("demo-") ? "DEMO: " : ""}${p.title}, ${price}`}>
              <g transform={`translate(${x},${y})`}>
                <rect x={-w / 2} y={-30} width={w} height={22} rx={11} fill={p.id.startsWith("demo-") ? "#b45309" : "#0f172a"} stroke="#fff" strokeWidth={2} />
                <text x={0} y={-15} textAnchor="middle" fontSize={12} fontWeight={700} fill="#fff">{price}</text>
                <circle r={4} fill="#059669" stroke="#fff" strokeWidth={2} />
              </g>
            </a>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap justify-between gap-2 bg-white px-3 py-2 text-xs text-ink-500">
        <span>{pts.length} of {items.length} homes on this page have a map location. Markers show the approximate area only.</span>
        <span>Map © <a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></span>
      </figcaption>
    </figure>
  );
}
