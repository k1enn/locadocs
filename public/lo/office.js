// Runs inside the LibreOffice thread (Module.uno_scripts): load the file, export it as PDF.
Module.zetajs.then((zetajs) => {
  const css = zetajs.uno.com.sun.star
  const desktop = css.frame.Desktop.create(zetajs.getUnoComponentContext())
  const prop = (Name, Value) => new css.beans.PropertyValue({ Name, Value })
  const filters = [
    ['com.sun.star.text.TextDocument', 'writer_pdf_Export'],
    ['com.sun.star.sheet.SpreadsheetDocument', 'calc_pdf_Export'],
    ['com.sun.star.presentation.PresentationDocument', 'impress_pdf_Export'],
    ['com.sun.star.drawing.DrawingDocument', 'draw_pdf_Export'],
  ]
  const port = zetajs.mainPort
  port.onmessage = ({ data: { from, to } }) => {
    let doc
    try {
      doc = desktop.loadComponentFromURL('file://' + from, '_blank', 0, [prop('Hidden', true)])
      const filter = filters.find(([service]) => doc.supportsService(service))
      if (!filter) throw new Error('unsupported document')
      doc.storeToURL('file://' + to, [prop('Overwrite', true), prop('FilterName', filter[1])])
      port.postMessage({})
    } catch (e) {
      let error = e?.message ?? String(e)
      try { error = zetajs.catchUnoException(e).Message } catch {}
      port.postMessage({ error })
    } finally {
      try { doc?.close(true) } catch {}
    }
  }
  port.postMessage({ ready: true })
})
