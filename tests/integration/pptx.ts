import { strToU8, zipSync } from 'fflate'

// The smallest .pptx that PowerPoint readers accept: 1 text box per slide.
export const pptx = (texts: string[]) => {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const P = 'http://schemas.openxmlformats.org/package/2006'
  const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`
  const T = 'application/vnd.openxmlformats-officedocument.presentationml'
  const tree = (body = '') =>
    `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${body}</p:spTree></p:cSld>`
  const rels = (...r: [string, string, string][]) =>
    strToU8(
      `${X}<Relationships xmlns="${P}/relationships">${r.map(([id, type, to]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${to}"/>`).join('')}</Relationships>`,
    )
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  const color = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`
  return zipSync({
    '[Content_Types].xml': strToU8(
      `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="${T}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${T}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${T}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${texts.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${T}.slide+xml"/>`).join('')}</Types>`,
    ),
    '_rels/.rels': rels(['rId1', 'officeDocument', 'ppt/presentation.xml']),
    'ppt/presentation.xml': strToU8(
      `${X}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId100"/></p:sldMasterIdLst><p:sldIdLst>${texts.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    ),
    'ppt/_rels/presentation.xml.rels': rels(
      ...texts.map((_, i): [string, string, string] => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`]),
      ['rId100', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ['rId101', 'theme', 'theme/theme1.xml'],
    ),
    'ppt/slideMasters/slideMaster1.xml': strToU8(
      `${X}<p:sldMaster ${NS}>${tree()}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    ),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels(['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']),
    'ppt/slideLayouts/slideLayout1.xml': strToU8(`${X}<p:sldLayout ${NS} type="blank">${tree()}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels(['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']),
    'ppt/theme/theme1.xml': strToU8(
      `${X}<a:theme ${NS} name="T"><a:themeElements><a:clrScheme name="C">${color('dk1', '000000')}${color('lt1', 'FFFFFF')}${color('dk2', '222222')}${color('lt2', 'EEEEEE')}${[1, 2, 3, 4, 5, 6].map((i) => color(`accent${i}`, '4472C4')).join('')}${color('hlink', '0000FF')}${color('folHlink', '800080')}</a:clrScheme><a:fontScheme name="F"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="S"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="6350">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`,
    ),
    ...Object.fromEntries(
      texts.flatMap((t, i) => [
        [
          `ppt/slides/slide${i + 1}.xml`,
          strToU8(
            `${X}<p:sld ${NS}>${tree(`<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="914400"/><a:ext cx="6096000" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2400"/><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sp>`)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
          ),
        ],
        [`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels(['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'])],
      ]),
    ),
  })
}
