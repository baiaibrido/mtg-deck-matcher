import { test } from 'node:test'
import assert from 'node:assert/strict'
import { motore, scegli, impacchetta } from './impronte.mjs'

const { scheda, riconosci, grigio, apriImpronte, CARTA_L, CARTA_A, SOGLIA } = motore

// carta finta: macchie diverse per ogni seme. dx, dy = spostata dentro un'immagine più grande
function finta(seme, l = CARTA_L, a = CARTA_A, dx = 0, dy = 0) {
  const px = new Uint8Array(l * a * 4), f = k => Math.sin(seme * 12.9 + k * 78.2) * .16
  for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) {
    const u = x - dx, v = y - dy, g = 128 + 40 * Math.sin(u * f(1) + v * f(2) + seme) + 40 * Math.sin(u * f(3) - v * f(4)) + 30 * Math.cos(v * f(5) + u * f(6))
    px.set([g, g, g, 255], (y * l + x) * 4)
  }
  return px
}

test('scelta delle carte: niente pedine, solo digitali o senza immagine; gruppo per colore', () => {
  const base = { games: ['paper'], layout: 'normal', image_uris: { small: 'x' }, colors: ['U'], type_line: 'Instant' }
  const out = scegli([
    { ...base, id: '1', name: 'Counterspell' }, { ...base, id: '2', name: 'Goblin', layout: 'token' }, { ...base, id: '3', name: 'Digitale', games: ['arena'] },
    { ...base, id: '4', name: 'Vuota', image_status: 'missing' }, { ...base, id: '5', name: 'Island', colors: [], type_line: 'Basic Land — Island' },
    { id: '6', name: 'Delver of Secrets // Insectile Aberration', games: ['paper'], layout: 'transform', card_faces: [{ colors: ['U'], type_line: 'Creature', image_uris: { small: 'y' } }, {}] },
    { ...base, id: '7', name: 'Fire // Ice', colors: ['R', 'U'] }, { ...base, id: '8', name: 'Sol Ring', colors: [], type_line: 'Artifact' },
  ])
  assert.deepEqual(out.map(c => [c.nome, c.gruppo]), [['Counterspell', 'U'], ['Island', 'T'], ['Delver of Secrets', 'U'], ['Fire', 'M'], ['Sol Ring', 'C']])
})

test('file scritto dallo script e riletto dallo scanner: riconosce la carta anche spostata', () => {
  const { info, bin } = impacchetta(Array.from({ length: 15 }, (_, i) => ({ id: 'id' + i, nome: 'Carta ' + i, s: scheda(finta(i + 1)) })))
  const db = { nomi: info.nomi, ...apriImpronte(bin.buffer) }, foto = grigio(finta(8, 140, 176, 29, 24), 140, 176)
  const e = riconosci(foto, db, db.nomi.map((_, i) => i), [69.5, 87.5, 1, 0], false, SOGLIA)
  assert.equal(e.ok, true); assert.equal(db.nomi[e.i], 'Carta 7')
})
