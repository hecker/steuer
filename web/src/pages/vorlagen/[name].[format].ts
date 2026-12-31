import type { APIRoute, GetStaticPaths } from 'astro'
import { dateien, vorlagen, type Format } from '../../lib/vorlagen'
import { excel } from '../../lib/vorlagen/excel'
import { markdown } from '../../lib/vorlagen/markdown'
import type { Vorlage } from '../../lib/vorlagen/modell'
import { pdf } from '../../lib/vorlagen/pdf'
import { word } from '../../lib/vorlagen/word'

/** Die Dateien zum Herunterladen. Sie entstehen beim Bauen und liegen nicht im Repo. */
export const getStaticPaths = (() =>
  vorlagen.flatMap((vorlage) => dateien(vorlage).map(({ name, format }) => ({ params: { name, format }, props: { vorlage } })))) satisfies GetStaticPaths

const TYP: Record<Format, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  md: 'text/markdown; charset=utf-8',
  pdf: 'application/pdf',
}

export const GET: APIRoute<{ vorlage: Vorlage }> = async ({ params, props: { vorlage }, site }) => {
  const erzeugen = {
    docx: () => word(vorlage.name, vorlage.leer),
    xlsx: () => excel(vorlage.name, vorlage.excel!),
    md: () => markdown(vorlage, site!.href),
    pdf: () => pdf(`${vorlage.name} (ausgefülltes Beispiel)`, vorlage.beispiel),
  }
  const format = params.format as Format
  return new Response((await erzeugen[format]()) as BodyInit, { headers: { 'Content-Type': TYP[format] } })
}
