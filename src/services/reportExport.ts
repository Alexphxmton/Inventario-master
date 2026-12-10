import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { DEFAULT_TIMEZONE, formatDateTime } from '@/lib/formatters'

export interface ExportColumn {
  header: string
  key: string
}

export function exportToExcel(params: {
  filename: string
  sheetName: string
  columns: ExportColumn[]
  rows: Record<string, string | number>[]
}) {
  const formattedRows = params.rows.map((row) => {
    const out: Record<string, string | number> = {}
    params.columns.forEach((col) => {
      out[col.header] = row[col.key] ?? ''
    })
    return out
  })

  const worksheet = XLSX.utils.json_to_sheet(formattedRows)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, params.sheetName.slice(0, 31))
  XLSX.writeFile(workbook, `${params.filename}.xlsx`)
}

export function exportToPdf(params: {
  filename: string
  title: string
  subtitle?: string
  columns: ExportColumn[]
  rows: Record<string, string | number>[]
  summaryLines?: string[]
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })

  doc.setFillColor(20, 83, 45)
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 54, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFontSize(15)
  doc.text(params.title, 36, 28)

  doc.setFontSize(9)
  const generatedLabel = `Generado: ${formatDateTime(new Date())} (${DEFAULT_TIMEZONE})`
  doc.text(params.subtitle ? `${params.subtitle}  |  ${generatedLabel}` : generatedLabel, 36, 44)

  const head = [params.columns.map((c) => c.header)]
  const body = params.rows.map((r) => params.columns.map((c) => String(r[c.key] ?? '')))

  autoTable(doc, {
    head,
    body,
    startY: 72,
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [20, 83, 45],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  })

  if (params.summaryLines && params.summaryLines.length > 0) {
    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120
    doc.setTextColor(51, 65, 85)
    doc.setFontSize(9.5)
    params.summaryLines.forEach((line, idx) => {
      doc.text(line, 36, finalY + 22 + idx * 14)
    })
  }

  doc.save(`${params.filename}.pdf`)
}
