// Impronte delle carte per lo scanner (scanner/scanner-carte.html).
// Guarda una volta ogni illustrazione di Scryfall e ne tiene solo un'impronta (568 byte, l'immagine non viene salvata).
// Uscita, per ogni colore: <colore>.json = { nomi, id } e <colore>.bin = impronte + miniature.
// Il motore è quello scritto nello scanner, letto da lì: così impronte e scanner non possono essere diversi.
// Uso: node scripts/impronte.mjs <cartella di uscita> [cartella con le impronte precedenti]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { downloadOracle, HEADERS, SKIP_LAYOUTS } from './cards-data.mjs'

const html = readFileSync(new URL('../scanner/scanner-carte.html', import.meta.url), 'utf8')
const codice = html.match(/<script id="motore">([\s\S]*?)<\/script>/)[1]
export const motore = new Function(codice + '\nreturn { scheda, gruppo, riconosci, grigio, apriImpronte, MINI, CARTA_L, CARTA_A, SOGLIA }')()
const VERSIONE = createHash('sha1').update(codice).digest('hex') // se il motore cambia, si rifà tutto
const GRUPPI = ['W', 'U', 'B', 'R', 'G', 'M', 'C', 'T']
const { MINI, CARTA_L, CARTA_A } = motore

// Solo carte di carta, con un'immagine vera, niente pedine
export function scegli(tutte) {
  return tutte.filter(c => c.games?.includes('paper') && !SKIP_LAYOUTS.has(c.layout) && !['missing', 'placeholder'].includes(c.image_status))
    .map(c => ({ id: c.id, nome: c.name.split(' // ')[0], gruppo: motore.gruppo(c), img: (c.image_uris || c.card_faces?.[0]?.image_uris)?.small }))
    .filter(c => c.img)
}

// carte con scheda s = { h, m } → file di un colore
export function impacchetta(carte) {
  const n = carte.length, bin = new Uint8Array(n * (8 + MINI)), h = new Int32Array(bin.buffer, 0, n * 2)
  carte.forEach((c, i) => { h[i * 2] = c.s.h[0]; h[i * 2 + 1] = c.s.h[1]; bin.set(c.s.m, n * 8 + i * MINI) })
  return { info: { nomi: carte.map(c => c.nome), id: carte.map(c => c.id) }, bin }
}

// Impronte della volta scorsa: si scaricano solo le immagini nuove
function precedenti(cartella) {
  const note = new Map(), ver = join(cartella || '', 'versione.json')
  if (!cartella || !existsSync(ver) || JSON.parse(readFileSync(ver, 'utf8')).versione !== VERSIONE) return note
  for (const g of GRUPPI) {
    const { id } = JSON.parse(readFileSync(join(cartella, g + '.json'), 'utf8')), b = new Uint8Array(readFileSync(join(cartella, g + '.bin')))
    const h = new Int32Array(b.buffer, 0, id.length * 2)
    id.forEach((x, i) => note.set(x, { h: [h[i * 2], h[i * 2 + 1]], m: b.subarray(id.length * 8 + i * MINI, id.length * 8 + (i + 1) * MINI) }))
  }
  return note
}

async function schedaDaUrl(url, sharp) {
  for (let prova = 1; ; prova++) {
    try {
      const r = await fetch(url, { headers: { ...HEADERS, Accept: 'image/*' }, signal: AbortSignal.timeout(30000) })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return motore.scheda(await sharp(Buffer.from(await r.arrayBuffer())).resize(CARTA_L, CARTA_A, { fit: 'fill' }).toColourspace('srgb').ensureAlpha().raw().toBuffer())
    } catch (e) { if (prova === 4) throw e; await new Promise(ok => setTimeout(ok, 2000 * prova)) }
  }
}

async function main(uscita, vecchie) {
  const { default: sharp } = await import('sharp')
  const carte = scegli(await downloadOracle(fetch, 'unique_artwork')), note = precedenti(vecchie)
  for (const c of carte) c.s = note.get(c.id)
  const nuove = carte.filter(c => !c.s)
  console.log(`${carte.length} illustrazioni, ${nuove.length} nuove da guardare`)
  let coda = 0, perse = 0
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (coda < nuove.length) {
      const c = nuove[coda++]
      try { c.s = await schedaDaUrl(c.img, sharp) } catch (e) { if (perse++ < 5) console.log('saltata', c.nome, e.message) }
      if (coda % 2500 === 0) console.log(`${coda} / ${nuove.length}`)
    }
  }))
  const buone = carte.filter(c => c.s)
  // dati incompleti: meglio tenere le impronte della volta scorsa
  if (perse > carte.length * .02 || GRUPPI.some(g => buone.filter(c => c.gruppo === g).length < 500)) throw new Error(`risultato incompleto: ${perse} immagini perse`)
  mkdirSync(uscita, { recursive: true })
  for (const g of GRUPPI) {
    const { info, bin } = impacchetta(buone.filter(c => c.gruppo === g))
    writeFileSync(join(uscita, g + '.json'), JSON.stringify(info)); writeFileSync(join(uscita, g + '.bin'), bin)
    console.log(g, info.nomi.length, 'carte,', (bin.length / 1e6).toFixed(1), 'MB')
  }
  writeFileSync(join(uscita, 'versione.json'), JSON.stringify({ versione: VERSIONE, data: new Date().toISOString().slice(0, 10), carte: buone.length }))
  console.log(`Fatto: ${buone.length} impronte, ${perse} immagini saltate`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2], process.argv[3])
