// A small .xlsx writer: SpreadsheetML parts packed in a zip with stored (uncompressed) entries.
// No third-party code. Knows nothing about cases: it takes sheets and lays them out.
//
//   buildXlsx([sheet, ...])
//
// A sheet is either a table of typed columns:
//   { name, columns: [{ header, type, width }], rows: [[value, ...], ...], table: 'TableName' }
// shown as a filterable Excel table with banded rows, or a free layout:
//   { name, cells: [{ r, c, v, type, style }], widths: { col: width }, heights: { row: height },
//     merges: ['B1:G1'], gridlines: false, fitWidth: true, tabColor: '1F3A5F', charts: [chart, ...] }
// Rows and columns are 0-based in cells and charts.
//
// Column / cell types: text, int, number, minutes, date, time, datetime. date/time/datetime
// values are epoch milliseconds, written as Excel serial numbers in the iPad's local time zone.
//
// Styles are plain objects, e.g. { b: true, sz: 14, color: '1F3A5F', fill: 'F2F5F9',
// numFmt: '0.0', h: 'center', wrap: true, border: 'bottom', borderColor: 'D0D7E2', leftColor,
// edges: { top: 'medium FFFFFF' } }.
//
// A chart: { type: 'col' | 'bar' | 'line' | 'doughnut', title, stacked, gap (bar gap %), from: [col, row], to: [col, row],
//   categories: { ref, values }, series: [{ name, ref, values, color, pointColors }],
//   legend, labels, numFmt, rotate (category labels slanted at 45°), small (smaller
//   category labels) }. `ref` is a range on another sheet (see range()); `values` are the same
//   numbers, cached in the chart so it draws even where nothing recalculates.

const enc = new TextEncoder();

// ---- Zip (stored entries) ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** files: [{ name, data: string | Uint8Array }] -> Uint8Array of a zip archive. */
export function zip(files, date = new Date()) {
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const local = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data);

    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); // local file header signature
    lh.setUint16(4, 20, true); // version needed
    lh.setUint16(6, 0x0800, true); // flags: UTF-8 names
    lh.setUint16(8, 0, true); // method: stored
    lh.setUint16(10, dosTime, true);
    lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    local.push(new Uint8Array(lh.buffer), name, data);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); // central directory signature
    ch.setUint16(4, 20, true); // version made by
    ch.setUint16(6, 20, true); // version needed
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true);
    ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true);
    // extra length, comment length, disk number, internal attrs: 0
    ch.setUint32(38, 0, true); // external attrs
    ch.setUint32(42, offset, true); // local header offset
    central.push(new Uint8Array(ch.buffer), name);

    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return concat([...local, ...central, new Uint8Array(end.buffer)]);
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// ---- Helpers ----

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
// Arial: on every Mac, PC and iPad. Calibri isn't on iPads, so Numbers shows Times New Roman.
const FONT = 'Arial';

export function esc(s) {
  return String(s)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function colName(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const ref = (r, c) => `${colName(c)}${r + 1}`;

/** An absolute range on a sheet, for chart series: range('Chart data', 1, 0, 4, 0). */
export function range(sheet, r1, c1, r2 = r1, c2 = c1) {
  const q = `'${String(sheet).replace(/'/g, "''")}'`;
  return `${q}!$${colName(c1)}$${r1 + 1}:$${colName(c2)}$${r2 + 1}`;
}

/** Epoch ms -> Excel serial date in the device's local time zone. */
export function excelSerial(ms) {
  const local = ms - new Date(ms).getTimezoneOffset() * 60000;
  return local / 86400000 + 25569;
}

const TYPE_FMT = { date: 'yyyy-mm-dd', time: 'hh:mm', datetime: 'yyyy-mm-dd hh:mm:ss', minutes: '0.0' };

// ---- Styles: a registry that turns style objects into styles.xml indexes ----

function styleBook() {
  const fonts = [`<font><sz val="10"/><color rgb="FF262626"/><name val="${FONT}"/><family val="2"/></font>`];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const numFmts = [];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const xfIndex = new Map([['{}', 0]]);
  const add = (list, xml) => {
    const i = list.indexOf(xml);
    if (i >= 0) return i;
    list.push(xml);
    return list.length - 1;
  };
  const BUILTIN = { General: 0, 0: 1, '0.00': 2, '0%': 9, '@': 49 };

  function id(st = {}) {
    const key = JSON.stringify(st);
    if (xfIndex.has(key)) return xfIndex.get(key);
    const font = add(fonts, `<font>${st.b ? '<b/>' : ''}${st.i ? '<i/>' : ''}<sz val="${st.sz ?? 10}"/>`
      + `<color rgb="FF${st.color ?? '262626'}"/><name val="${FONT}"/><family val="2"/></font>`);
    const fill = st.fill ? add(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${st.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    let border = 0;
    if (st.border || st.edges || st.leftColor) {
      const line = `<color rgb="FF${st.borderColor ?? 'D0D7E2'}"/>`;
      const side = (name) => {
        // edges: { top: 'medium FFFFFF', ... } sets single sides (white edges turn filled
        // cells into separate bars). leftColor: a thick coloured left edge, a colour key.
        const edge = st.edges?.[name];
        if (edge) {
          const [style, color] = edge.split(' ');
          return `<${name} style="${style}"><color rgb="FF${color}"/></${name}>`;
        }
        if (name === 'left' && st.leftColor) return `<left style="thick"><color rgb="FF${st.leftColor}"/></left>`;
        return st.border === 'all' || st.border === name
          ? `<${name} style="${st.borderStyle ?? 'thin'}">${line}</${name}>` : `<${name}/>`;
      };
      border = add(borders, `<border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border>`);
    }
    let fmt = 0;
    if (st.numFmt != null) {
      if (BUILTIN[st.numFmt] != null) fmt = BUILTIN[st.numFmt];
      else {
        let i = numFmts.indexOf(st.numFmt);
        if (i < 0) { numFmts.push(st.numFmt); i = numFmts.length - 1; }
        fmt = 164 + i;
      }
    }
    const align = st.h || st.v || st.wrap || st.indent
      ? `<alignment${st.h ? ` horizontal="${st.h}"` : ''} vertical="${st.v ?? 'center'}"${st.wrap ? ' wrapText="1"' : ''}${st.indent ? ` indent="${st.indent}"` : ''}/>`
      : '';
    const xf = `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"`
      + `${fmt ? ' applyNumberFormat="1"' : ''} applyFont="1"${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}`
      + `${align ? ` applyAlignment="1">${align}</xf>` : '/>'}`;
    xfs.push(xf);
    xfIndex.set(key, xfs.length - 1);
    return xfs.length - 1;
  }

  function xml() {
    return `${XML_HEAD}<styleSheet xmlns="${NS}">`
      + (numFmts.length ? `<numFmts count="${numFmts.length}">${numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : '')
      + `<fonts count="${fonts.length}">${fonts.join('')}</fonts>`
      + `<fills count="${fills.length}">${fills.join('')}</fills>`
      + `<borders count="${borders.length}">${borders.join('')}</borders>`
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>`
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      + '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>'
      + '</styleSheet>';
  }
  return { id, xml };
}

// Shared strings: Excel tables expect their header cells as shared strings.
function stringBook() {
  const list = [];
  const index = new Map();
  return {
    id(s) {
      if (!index.has(s)) { index.set(s, list.length); list.push(s); }
      return index.get(s);
    },
    xml() {
      return `${XML_HEAD}<sst xmlns="${NS}" count="${list.length}" uniqueCount="${list.length}">`
        + list.map((s) => `<si><t${/^\s|\s$|\n/.test(s) ? ' xml:space="preserve"' : ''}>${esc(s)}</t></si>`).join('')
        + '</sst>';
    },
  };
}

function cellXml(r, c, v, type, s, styles, strings) {
  const at = ref(r, c);
  if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) {
    return s ? `<c r="${at}" s="${s}"/>` : '';
  }
  const sAttr = s ? ` s="${s}"` : '';
  if ((type === 'date' || type === 'time' || type === 'datetime') && typeof v === 'number') {
    return `<c r="${at}"${sAttr}><v>${excelSerial(v)}</v></c>`;
  }
  if (typeof v === 'number' && type !== 'text') return `<c r="${at}"${sAttr}><v>${v}</v></c>`;
  return `<c r="${at}" t="s"${sAttr}><v>${strings.id(String(v))}</v></c>`;
}

// ---- Worksheets ----

function tableSheet(sheet, styles, strings) {
  const { columns, rows } = sheet;
  // The header fill matches the table style, so it still reads where table styles aren't drawn.
  const head = styles.id({ b: true, color: 'FFFFFF', fill: '4472C4', wrap: true, v: 'center' });
  const colStyle = columns.map((col) => (TYPE_FMT[col.type] ? styles.id({ numFmt: TYPE_FMT[col.type] }) : 0));
  const cells = [];
  const headRow = columns.map((col, i) => cellXml(0, i, col.header, 'text', head, styles, strings)).join('');
  cells.push(`<row r="1" ht="32" customHeight="1">${headRow}</row>`);
  rows.forEach((row, r) => {
    cells.push(`<row r="${r + 2}">${columns.map((col, i) => cellXml(r + 1, i, row[i], col.type, colStyle[i], styles, strings)).join('')}</row>`);
  });
  const last = ref(Math.max(rows.length, 1), Math.max(columns.length - 1, 0));
  return {
    body: `<dimension ref="A1:${last}"/>`
      + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      + '<sheetFormatPr defaultRowHeight="15"/>'
      + `<cols>${columns.map((col, i) => `<col min="${i + 1}" max="${i + 1}" width="${col.width ?? 14}" customWidth="1"/>`).join('')}</cols>`
      + `<sheetData>${cells.join('')}</sheetData>`,
    table: sheet.table ? { name: sheet.table, ref: `A1:${last}`, headers: columns.map((col) => col.header) } : null,
  };
}

function layoutSheet(sheet, styles, strings, active) {
  const byRow = new Map();
  let maxR = 0;
  let maxC = 0;
  for (const cl of sheet.cells ?? []) {
    if (!byRow.has(cl.r)) byRow.set(cl.r, []);
    byRow.get(cl.r).push(cl);
    maxR = Math.max(maxR, cl.r);
    maxC = Math.max(maxC, cl.c);
  }
  const heights = sheet.heights ?? {};
  const rowNums = [...new Set([...byRow.keys(), ...Object.keys(heights).map(Number)])].sort((a, b) => a - b);
  const rows = rowNums.map((r) => {
    const ht = heights[r] ? ` ht="${heights[r]}" customHeight="1"` : '';
    const cells = (byRow.get(r) ?? []).sort((a, b) => a.c - b.c)
      .map((cl) => cellXml(r, cl.c, cl.v, cl.type, cl.style ? styles.id(cl.style) : 0, styles, strings)).join('');
    return `<row r="${r + 1}"${ht}>${cells}</row>`;
  }).join('');
  const widths = Object.entries(sheet.widths ?? {}).sort((a, b) => a[0] - b[0])
    .map(([c, w]) => `<col min="${+c + 1}" max="${+c + 1}" width="${w}" customWidth="1"/>`).join('');
  const merges = sheet.merges?.length
    ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
    : '';
  return {
    body: `<dimension ref="A1:${ref(maxR, maxC)}"/>`
      + `<sheetViews><sheetView${sheet.gridlines === false ? ' showGridLines="0"' : ''}${active ? ' tabSelected="1"' : ''} workbookViewId="0"/></sheetViews>`
      + '<sheetFormatPr defaultRowHeight="14"/>'
      + (widths ? `<cols>${widths}</cols>` : '')
      + `<sheetData>${rows}</sheetData>${merges}`,
    table: null,
  };
}

function tableXml(id, t) {
  return `${XML_HEAD}<table xmlns="${NS}" id="${id}" name="${t.name}" displayName="${t.name}" ref="${t.ref}" totalsRowShown="0">`
    + `<autoFilter ref="${t.ref}"/>`
    + `<tableColumns count="${t.headers.length}">${t.headers.map((hd, i) => `<tableColumn id="${i + 1}" name="${esc(hd)}"/>`).join('')}</tableColumns>`
    + '<tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/>'
    + '</table>';
}

// ---- Charts (DrawingML) ----

const TEXT = '595959';
const GRID = 'E3E7ED';

const solid = (hex) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
const txPr = (sz = 900, color = TEXT, b = false, rot = 0) => `<c:txPr><a:bodyPr${rot ? ` rot="${rot}" vert="horz"` : ''}/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b ? 1 : 0}">${solid(color)}<a:latin typeface="${FONT}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-GB"/></a:p></c:txPr>`;

function strRef(f, values) {
  return `<c:strRef><c:f>${esc(f)}</c:f><c:strCache><c:ptCount val="${values.length}"/>`
    + values.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('')
    + '</c:strCache></c:strRef>';
}

function numRef(f, values, fmt = 'General') {
  return `<c:numRef><c:f>${esc(f)}</c:f><c:numCache><c:formatCode>${esc(fmt)}</c:formatCode><c:ptCount val="${values.length}"/>`
    + values.map((v, i) => (v == null || !Number.isFinite(v) ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join('')
    + '</c:numCache></c:numRef>';
}

function dLbls({ pos, val = true, percent = false, fmt }) {
  return `<c:dLbls>${fmt ? `<c:numFmt formatCode="${esc(fmt)}" sourceLinked="0"/>` : ''}`
    + '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'
    + txPr(900, percent ? '262626' : TEXT, percent)
    + (pos ? `<c:dLblPos val="${pos}"/>` : '')
    + `<c:showLegendKey val="0"/><c:showVal val="${val ? 1 : 0}"/><c:showCatName val="0"/><c:showSerName val="0"/>`
    + `<c:showPercent val="${percent ? 1 : 0}"/><c:showBubbleSize val="0"/>${percent ? '<c:showLeaderLines val="0"/>' : ''}</c:dLbls>`;
}

function chartXml(ch) {
  const title = ch.title
    ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1100" b="1"/></a:pPr><a:r><a:rPr lang="en-GB" sz="1100" b="1">${solid('262626')}<a:latin typeface="${FONT}"/></a:rPr><a:t>${esc(ch.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`
    : '<c:autoTitleDeleted val="1"/>';
  const cat = `<c:cat>${strRef(ch.categories.ref, ch.categories.values)}</c:cat>`;
  let plot;
  if (ch.type === 'doughnut') {
    const s = ch.series[0];
    const pts = (s.pointColors ?? []).map((col, i) => `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${solid(col)}<a:ln w="19050">${solid('FFFFFF')}</a:ln></c:spPr></c:dPt>`).join('');
    plot = '<c:doughnutChart><c:varyColors val="1"/>'
      + `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx>${strRef(s.nameRef, [s.name])}</c:tx>${pts}`
      + `${dLbls({ val: false, percent: true })}${cat}<c:val>${numRef(s.ref, s.values)}</c:val></c:ser>`
      + '<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>';
  } else {
    const horizontal = ch.type === 'bar';
    const series = ch.series.map((s, i) => {
      const pts = (s.pointColors ?? []).map((col, j) => `<c:dPt><c:idx val="${j}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr>${solid(col)}</c:spPr></c:dPt>`).join('');
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strRef(s.nameRef, [s.name])}</c:tx>`
        + `<c:spPr>${solid(s.color)}<a:ln w="9525">${solid('FFFFFF')}</a:ln></c:spPr><c:invertIfNegative val="0"/>${pts}`
        + (ch.labels && !ch.stacked ? dLbls({ pos: 'outEnd', fmt: ch.numFmt }) : '')
        + `${cat}<c:val>${numRef(s.ref, s.values, ch.numFmt)}</c:val></c:ser>`;
    }).join('');
    // A line: one series of points joined, markers on (e.g. a monthly median).
    const lineSeries = () => ch.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strRef(s.nameRef, [s.name])}</c:tx>`
      + `<c:spPr><a:ln w="28575" cap="rnd">${solid(s.color)}<a:round/></a:ln></c:spPr>`
      + `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>${solid(s.color)}<a:ln w="9525">${solid('FFFFFF')}</a:ln></c:spPr></c:marker>`
      + (ch.labels ? dLbls({ pos: 't', fmt: ch.numFmt }) : '')
      + `${cat}<c:val>${numRef(s.ref, s.values, ch.numFmt)}</c:val><c:smooth val="0"/></c:ser>`).join('');
    const group = ch.type === 'line'
      ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${lineSeries()}<c:marker val="1"/>`
        + '<c:axId val="500001"/><c:axId val="500002"/></c:lineChart>'
      : `<c:barChart><c:barDir val="${horizontal ? 'bar' : 'col'}"/><c:grouping val="${ch.stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>`
        + `${series}<c:gapWidth val="${ch.gap ?? (ch.stacked ? 55 : 70)}"/>${ch.stacked ? '<c:overlap val="100"/>' : ''}`
        + '<c:axId val="500001"/><c:axId val="500002"/></c:barChart>';
    plot = group
      + '<c:catAx><c:axId val="500001"/>'
      + `<c:scaling><c:orientation val="${horizontal ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/>`
      + `<c:axPos val="${horizontal ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/>`
      + '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'
      + `<c:spPr><a:ln w="9525">${solid('BFC6D1')}</a:ln></c:spPr>${txPr(ch.small ? 700 : 900, TEXT, false, ch.rotate ? -2700000 : 0)}`
      + '<c:crossAx val="500002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>'
      + '<c:valAx><c:axId val="500002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/>'
      + `<c:axPos val="${horizontal ? 'b' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350">${solid(GRID)}</a:ln></c:spPr></c:majorGridlines>`
      + `<c:numFmt formatCode="${esc(ch.numFmt ?? 'General')}" sourceLinked="0"/>`
      + '<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'
      + `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr()}`
      + `<c:crossAx val="500001"/><c:crosses val="${horizontal ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
  }
  const legend = ch.legend
    ? `<c:legend><c:legendPos val="${ch.type === 'doughnut' ? 'r' : 'b'}"/><c:overlay val="0"/>${txPr()}</c:legend>`
    : '';
  return `${XML_HEAD}<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">`
    + '<c:roundedCorners val="0"/>'
    + `<c:chart>${title}<c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/></c:spPr></c:plotArea>${legend}`
    + '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>'
    + `<c:spPr>${solid('FFFFFF')}<a:ln w="9525">${solid('D9DEE7')}</a:ln></c:spPr>`
    + `${txPr()}</c:chartSpace>`;
}

function drawingXml(charts) {
  const anchors = charts.map((ch, i) => '<xdr:twoCellAnchor editAs="oneCell">'
    + `<xdr:from><xdr:col>${ch.from[0]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ch.from[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>`
    + `<xdr:to><xdr:col>${ch.to[0]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${ch.to[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`
    + `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${esc(ch.title || `Chart ${i + 1}`)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>`
    + '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>'
    + `<a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/></a:graphicData></a:graphic>`
    + '</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>').join('');
  return `${XML_HEAD}<xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}">${anchors}</xdr:wsDr>`;
}

const rels = (list) => `${XML_HEAD}<Relationships xmlns="${NS_PKG}">`
  + list.map((r, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${r.type}" Target="${r.target}"/>`).join('')
  + '</Relationships>';

// ---- Workbook ----

/** sheets: see the top of this file -> Uint8Array (.xlsx) */
export function buildXlsx(sheets) {
  const styles = styleBook();
  const strings = stringBook();
  const files = [];
  const types = [];
  let tableNo = 0;
  let chartNo = 0;
  let drawingNo = 0;

  sheets.forEach((sheet, i) => {
    const part = sheet.columns
      ? tableSheet(sheet, styles, strings)
      : layoutSheet(sheet, styles, strings, i === 0);
    const sheetRels = [];
    let tail = '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>'
      // Print one page wide, landscape, as long as it needs.
      + (sheet.fitWidth ? '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>' : '');
    if (sheet.charts?.length) {
      drawingNo += 1;
      const chartRels = sheet.charts.map((ch) => {
        chartNo += 1;
        files.push({ name: `xl/charts/chart${chartNo}.xml`, data: chartXml(ch) });
        types.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        return { type: 'chart', target: `../charts/chart${chartNo}.xml` };
      });
      files.push({ name: `xl/drawings/drawing${drawingNo}.xml`, data: drawingXml(sheet.charts) });
      files.push({ name: `xl/drawings/_rels/drawing${drawingNo}.xml.rels`, data: rels(chartRels) });
      types.push(`<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      sheetRels.push({ type: 'drawing', target: `../drawings/drawing${drawingNo}.xml` });
      tail += `<drawing r:id="rId${sheetRels.length}"/>`;
    }
    if (part.table) {
      tableNo += 1;
      files.push({ name: `xl/tables/table${tableNo}.xml`, data: tableXml(tableNo, part.table) });
      types.push(`<Override PartName="/xl/tables/table${tableNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>`);
      sheetRels.push({ type: 'table', target: `../tables/table${tableNo}.xml` });
      tail += `<tableParts count="1"><tablePart r:id="rId${sheetRels.length}"/></tableParts>`;
    }
    const tab = sheet.tabColor || sheet.fitWidth
      ? `<sheetPr>${sheet.tabColor ? `<tabColor rgb="FF${sheet.tabColor}"/>` : ''}${sheet.fitWidth ? '<pageSetUpPr fitToPage="1"/>' : ''}</sheetPr>`
      : '';
    files.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: `${XML_HEAD}<worksheet xmlns="${NS}" xmlns:r="${NS_R}">${tab}${part.body}${tail}</worksheet>`,
    });
    if (sheetRels.length) files.push({ name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, data: rels(sheetRels) });
  });

  const contentTypes = `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
    + types.join('')
    + '</Types>';
  const workbook = `${XML_HEAD}<workbook xmlns="${NS}" xmlns:r="${NS_R}">`
    + '<bookViews><workbookView activeTab="0"/></bookViews><sheets>'
    + sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
    + '</sheets></workbook>';
  const workbookRels = rels([
    ...sheets.map((_, i) => ({ type: 'worksheet', target: `worksheets/sheet${i + 1}.xml` })),
    { type: 'styles', target: 'styles.xml' },
    { type: 'sharedStrings', target: 'sharedStrings.xml' },
  ]);

  return zip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels([{ type: 'officeDocument', target: 'xl/workbook.xml' }]) },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
    ...files,
    { name: 'xl/styles.xml', data: styles.xml() },
    { name: 'xl/sharedStrings.xml', data: strings.xml() },
  ]);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
