import { adresse, feste, ratgeber } from '../lib/seiten'
import { vorlagen } from '../lib/vorlagen'
import { STAND } from '../lib/vorlagen/modell'

export async function GET() {
  const seiten = [
    ...Object.values(feste).map(({ pfad, geaendert }) => ({ pfad, geaendert })),
    ...(await ratgeber()).map(({ id, data }) => ({ pfad: `/ratgeber/${id}`, geaendert: data.geaendert })),
    ...vorlagen.map((v) => ({ pfad: `/vorlagen/${v.slug}`, geaendert: STAND })),
  ]
  const eintraege = seiten.map((s) => `<url><loc>${adresse(s.pfad)}</loc><lastmod>${s.geaendert}</lastmod></url>`)
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${eintraege.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  )
}
