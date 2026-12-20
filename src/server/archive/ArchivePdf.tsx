import { Document, Image, Link, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ArchiveReport, ReportTable } from './archiveReportModel';

/**
 * Ein Teildokument des Archivberichts. Der erste Teil trägt Kopf, Eckdaten,
 * Texte und Karte; alle Teile tragen Tabellen. Warum in Teilen gerendert
 * wird, steht in `renderArchivePdf.ts`.
 *
 * Enthält keine eigenen Inhalte — alles kommt aus dem Modell, das die
 * Vollständigkeitsprüfung kennt.
 */

export const FOOTER_FONT_SIZE = 7;
export const FOOTER_MARGIN = 24;
export const FOOTER_OFFSET = 18;

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingBottom: 36,
    paddingHorizontal: 24,
    fontSize: 7.5,
    fontFamily: 'Helvetica',
  },
  title: { fontSize: 15, fontFamily: 'Helvetica-Bold', marginBottom: 8 },
  facts: { marginBottom: 10 },
  factRow: { flexDirection: 'row', marginBottom: 2 },
  factLabel: { width: 110, fontFamily: 'Helvetica-Bold' },
  factValue: { flex: 1 },
  textBlock: { marginBottom: 8 },
  sectionTitle: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginTop: 10, marginBottom: 3 },
  note: { fontSize: 7, color: '#555', marginBottom: 3 },
  map: { width: '100%', marginVertical: 6 },
  table: {
    borderTopWidth: 0.5,
    borderTopColor: '#555',
    borderLeftWidth: 0.5,
    borderLeftColor: '#555',
  },
  headerRow: { flexDirection: 'row', backgroundColor: '#eeeeee' },
  row: { flexDirection: 'row' },
  cell: {
    padding: 2,
    borderRightWidth: 0.5,
    borderRightColor: '#555',
    borderBottomWidth: 0.5,
    borderBottomColor: '#555',
  },
  headerCell: { fontFamily: 'Helvetica-Bold' },
  link: { color: '#1565c0', textDecoration: 'underline' },
  footer: {
    position: 'absolute',
    left: FOOTER_MARGIN,
    bottom: FOOTER_OFFSET,
    fontSize: FOOTER_FONT_SIZE,
    color: '#666',
  },
});

function Table({ table }: { table: ReportTable }) {
  const total = table.columns.reduce((sum, c) => sum + c.weight, 0);
  const widths = table.columns.map((c) => `${(c.weight / total) * 100}%`);
  return (
    <View>
      <Text style={styles.sectionTitle} minPresenceAhead={40}>
        {table.title}
      </Text>
      {table.note ? <Text style={styles.note}>{table.note}</Text> : null}
      {table.rows.length > 0 ? (
        <View style={styles.table}>
          <View style={styles.headerRow} wrap={false}>
            {table.columns.map((c, i) => (
              <Text key={c.label} style={[styles.cell, styles.headerCell, { width: widths[i] }]}>
                {c.label}
              </Text>
            ))}
          </View>
          {table.rows.map((row, r) => (
            <View key={r} style={styles.row} wrap={false}>
              {row.map((cell, i) => {
                const href = table.links?.[r]?.[i];
                return (
                  <Text key={i} style={[styles.cell, { width: widths[i] }]}>
                    {href ? (
                      <Link src={href} style={styles.link}>
                        {cell}
                      </Link>
                    ) : (
                      cell
                    )}
                  </Text>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export interface ArchivePdfProps {
  report: ArchiveReport;
  tables: ReportTable[];
  /** Nur im ersten Teil: Kopf, Eckdaten, Texte und Karte. */
  withHeader: boolean;
  mapImage?: Buffer;
  footer: string;
}

export default function ArchivePdf({
  report,
  tables,
  withHeader,
  mapImage,
  footer,
}: ArchivePdfProps) {
  return (
    <Document title={report.title} author="Einsatzkarte" language="de">
      <Page size="A4" orientation="landscape" style={styles.page}>
        {withHeader ? (
          <View>
            <Text style={styles.title}>{report.title}</Text>
            <View style={styles.facts}>
              {report.facts.map((f) => (
                <View key={f.label} style={styles.factRow}>
                  <Text style={styles.factLabel}>{f.label}</Text>
                  <Text style={styles.factValue}>{f.value}</Text>
                </View>
              ))}
            </View>
            {mapImage ? (
              // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf-Image, kein HTML-<img>
              <Image style={styles.map} src={{ data: mapImage, format: 'jpg' }} />
            ) : null}
            {report.texts.map((t) => (
              <View key={t.title} style={styles.textBlock}>
                <Text style={styles.sectionTitle}>{t.title}</Text>
                <Text>{t.text}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {tables.map((t, i) => (
          <Table key={`${t.title}-${i}`} table={t} />
        ))}
        <Text style={styles.footer} fixed>
          {footer}
        </Text>
      </Page>
    </Document>
  );
}
