// Kütüphanesiz, basit .xlsx oluşturucu (sıkıştırmasız zip)
(function (global) {
  const enc = new TextEncoder();

  const CRC_TABLO = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) crc = CRC_TABLO[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function zip(dosyalar) {
    const parcalar = [], merkez = [];
    let ofset = 0;
    for (const f of dosyalar) {
      const ad = enc.encode(f.ad), veri = enc.encode(f.icerik), crc = crc32(veri), boy = veri.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, boy, true); lh.setUint32(22, boy, true);
      lh.setUint16(26, ad.length, true); lh.setUint16(28, 0, true);
      parcalar.push(new Uint8Array(lh.buffer), ad, veri);

      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, 0, true);
      ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, boy, true);
      ch.setUint32(24, boy, true); ch.setUint16(28, ad.length, true);
      ch.setUint32(42, ofset, true);
      merkez.push(new Uint8Array(ch.buffer), ad);
      ofset += 30 + ad.length + boy;
    }
    const mBoy = merkez.reduce((a, b) => a + b.length, 0);
    const son = new DataView(new ArrayBuffer(22));
    son.setUint32(0, 0x06054b50, true); son.setUint16(8, dosyalar.length, true);
    son.setUint16(10, dosyalar.length, true); son.setUint32(12, mBoy, true); son.setUint32(16, ofset, true);
    return new Blob([...parcalar, ...merkez, new Uint8Array(son.buffer)],
      { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  const kacis = s => String(s ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    .slice(0, 32000);

  function harf(i) {
    let s = "";
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  // sutunlar: ["A", "B"...], satirlar: [{A: .., B: ..}], genislikler: [sayi]
  function xlsxOlustur(sutunlar, satirlar, genislikler) {
    const hucre = (r, c, v, stil) =>
      `<c r="${harf(c)}${r}" t="inlineStr"${stil ? ' s="1"' : ""}><is><t xml:space="preserve">${kacis(v)}</t></is></c>`;
    let veri = `<row r="1">${sutunlar.map((s, c) => hucre(1, c, s, true)).join("")}</row>`;
    satirlar.forEach((satir, i) => {
      veri += `<row r="${i + 2}">${sutunlar.map((s, c) => hucre(i + 2, c, satir[s], false)).join("")}</row>`;
    });
    const cols = sutunlar.map((_, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${(genislikler && genislikler[i]) || 18}" customWidth="1"/>`).join("");
    const son = `${harf(sutunlar.length - 1)}${satirlar.length + 1}`;

    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const RNS = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const dosyalar = [
      { ad: "[Content_Types].xml", icerik:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>' },
      { ad: "_rels/.rels", icerik:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>' },
      { ad: "xl/workbook.xml", icerik:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${NS} ${RNS}>` +
        '<sheets><sheet name="İlanlar" sheetId="1" r:id="rId1"/></sheets>' +
        `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'İlanlar'!$A$1:$${harf(sutunlar.length - 1)}$${satirlar.length + 1}</definedName></definedNames>` +
        '</workbook>' },
      { ad: "xl/_rels/workbook.xml.rels", icerik:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>' },
      { ad: "xl/styles.xml", icerik:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${NS}>` +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFFFD700"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>' },
      { ad: "xl/worksheets/sheet1.xml", icerik:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${NS} ${RNS}>` +
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
        `<cols>${cols}</cols><sheetData>${veri}</sheetData><autoFilter ref="A1:${son}"/></worksheet>` },
    ];
    return zip(dosyalar);
  }

  global.xlsxOlustur = xlsxOlustur;
})(typeof window !== "undefined" ? window : globalThis);
