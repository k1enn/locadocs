import { localEngine } from '@embedpdf/engine'

// PDFium boots in its own worker on first use and stays warm across files, the viewer and the converters.
export const engine = localEngine()
