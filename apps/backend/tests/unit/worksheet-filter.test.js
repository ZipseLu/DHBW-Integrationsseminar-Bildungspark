import { describe, it, expect } from 'vitest'
import {
  fold,
  keywordStems,
  queryNamesWorksheet,
  rankWorksheets,
  stem,
  worksheetScore,
} from '../../src/web-search/worksheet-filter.js'

describe('worksheet-filter', () => {
  it('faltet Umlaute und ß', () => {
    expect(fold('Übungsblätter Größe')).toBe('uebungsblaetter groesse')
  })

  it('kürzt deutsche Endungen nur bis zu einem Stamm mit vier Buchstaben', () => {
    expect(stem('werkzeuge')).toBe('werkzeug')
    expect(stem('bruchrechnung')).toBe('bruchrechn')
    expect(stem('haus')).toBe('haus')
  })

  it('ignoriert Operatoren, Füllwörter und Arbeitsblatt-Begriffe bei den Stichwörtern', () => {
    expect(keywordStems('Arbeitsblatt Hygiene in der Küche filetype:pdf -Rezept OR site:example.de')).toEqual([
      'hygien',
      'kuech',
    ])
  })

  it('erkennt Arbeitsblatt-Begriffe im Suchbegriff', () => {
    expect(queryNamesWorksheet('Kopiervorlage Brüche')).toBe(true)
    expect(queryNamesWorksheet('Brüche')).toBe(false)
  })

  it('zählt Stichwörter nur bei Arbeitsblättern', () => {
    const stems = keywordStems('Hände waschen')
    expect(worksheetScore({ title: 'Arbeitsblatt Händewaschen', url: 'https://x.de/a.pdf', snippet: '' }, stems)).toBe(2)
    expect(worksheetScore({ title: 'Arbeitsblatt Hände', url: 'https://x.de/a.pdf', snippet: '' }, stems)).toBe(1)
    expect(worksheetScore({ title: 'Händewaschen – Leitfaden', url: 'https://x.de/a.pdf', snippet: '' }, stems)).toBe(-1)
  })

  it('findet Merkmal und Stichwörter auch in der URL', () => {
    const stems = keywordStems('Gabelstapler')
    expect(
      worksheetScore({ title: 'Download', url: 'https://x.de/AB_Gabelstapler%20Arbeitsbl%C3%A4tter.pdf', snippet: '' }, stems),
    ).toBe(1)
  })

  it('erkennt Arbeitshefte und Lernfeld-Material', () => {
    const hit = (title, snippet = '') => ({ title, url: 'https://x.de/a.pdf', snippet })
    expect(worksheetScore(hit('Arbeitsheft Gut - Güter - Logistik'), [])).toBe(0)
    expect(worksheetScore(hit('Fachkraft für Lagerlogistik - LF01: Güter annehmen'), [])).toBe(0)
    expect(worksheetScore(hit('Checkliste Gefahrguttransport', 'Begleitpapiere: Beförderungspapier'), [])).toBe(-1)
  })

  it('sortiert Treffer mit mehr Stichwörtern nach vorne und verwirft Nicht-Arbeitsblätter', () => {
    const stems = keywordStems('Begleitpapiere prüfen Wareneingang')
    const hit = (title) => ({ title, url: 'https://x.de/a.pdf', snippet: '' })
    const ranked = rankWorksheets(
      [
        hit('Arbeitsblatt Lieferschein Wareneingang'),
        hit('Arbeitsblatt: Begleitpapiere im Wareneingang prüfen'),
        hit('Begleitpapiere prüfen Wareneingang – Verordnung'),
        hit('Arbeitsblatt Begleitpapiere Wareneingang'),
      ],
      stems,
    )
    expect(ranked.map((r) => r.title)).toEqual([
      'Arbeitsblatt: Begleitpapiere im Wareneingang prüfen',
      'Arbeitsblatt Begleitpapiere Wareneingang',
      'Arbeitsblatt Lieferschein Wareneingang',
    ])
  })

  describe('Lehrmittel-Verlage und Schulportale (BE-19)', () => {
    const stems = keywordStems('Speisen anrichten')
    const treffer = (title, url, snippet = '') => worksheetScore({ title, url, snippet }, stems)

    it('behält Leseproben und Musterseiten von Schulbuchverlagen (Treffer aus Bing für „Speisen anrichten“)', () => {
      expect(treffer('8. Präsentieren und Servieren - auer-verlag.de', 'https://www.auer-verlag.de/media/ntx/auer/sample/06917.pdf')).toBe(0)
      expect(treffer('Pflichtstationen - Auer Verlag', 'https://www.auer-verlag.de/media/ntx/auer/sample/x.pdf', 'Unter Anrichten versteht man')).toBe(1)
      expect(treffer('Leseprobe', 'https://www.europa-lehrmittel.de/leseprobe/1234.pdf')).toBe(0)
      expect(treffer('zur Vollversion', 'https://www.netzwerk-lernen.de/downloads/vorschau/NWL.pdf')).toBe(0)
    })

    it('behält Berufsschulen und Schulportale, aber keine Hochschulen', () => {
      expect(treffer('Anrichten', 'https://www.berufsschule-musterstadt.de/a.pdf')).toBe(1)
      expect(treffer('Material', 'https://schulportal-thueringen.de/a.pdf')).toBe(0)
      expect(treffer('Masterarbeit Speisen', 'https://www.hochschule-fulda.de/a.pdf')).toBe(-1)
    })

    it('erkennt Unterrichtsmaterial an „Schüler“, „Übung“ und Stationenlernen', () => {
      expect(treffer('Grundlagen', 'https://x.de/a.pdf', 'Die Schülerinnen und Schüler richten Speisen an')).toBe(1)
      expect(treffer('Übungen zum Anrichten', 'https://x.de/a.pdf')).toBe(1)
      expect(treffer('Stationenlernen Küche', 'https://x.de/a.pdf')).toBe(0)
    })

    it('verwirft weiterhin Gesetze und Broschüren ohne Merkmal', () => {
      expect(treffer('Lebensmittelhygiene-Verordnung', 'https://www.gesetze-im-internet.de/lmhv/a.pdf', 'Speisen')).toBe(-1)
      expect(treffer('Speisen und Getränke herstellen und servieren', 'https://www.sojafoerderring.de/wp-content/uploads/a.pdf')).toBe(-1)
    })
  })
})
