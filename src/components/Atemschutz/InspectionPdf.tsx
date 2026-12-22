import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import {
  deviceInspectors,
  formatDay,
  formatValue,
  inspectorsOf,
  type Inspection,
} from '../../common/atemschutzInspection';
import type { PdfLogo } from '../../common/groupStammdaten';
import type { FuellprotokollTranslate } from './fuellprotokollExportModel';

const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 48, paddingHorizontal: 36, fontSize: 9, fontFamily: 'Helvetica' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    paddingBottom: 8,
    marginBottom: 12,
  },
  logo: { width: 130, marginRight: 14 },
  title: { fontSize: 15, fontFamily: 'Helvetica-Bold' },
  sender: { color: '#444', marginTop: 3 },
  meta: { flexDirection: 'row', marginBottom: 3 },
  metaLabel: { width: 90, color: '#444' },
  metaValue: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  device: { marginTop: 10, borderWidth: 1, borderColor: '#999' },
  deviceHead: { flexDirection: 'row', backgroundColor: '#f0f0f0', padding: 4 },
  // A defect is safety relevant and has to stand out on paper.
  deviceHeadDefect: { flexDirection: 'row', backgroundColor: '#fbe3c0', padding: 4 },
  deviceName: { flexGrow: 1, flexShrink: 1, flexBasis: 0, fontFamily: 'Helvetica-Bold' },
  bold: { fontFamily: 'Helvetica-Bold' },
  point: {
    flexDirection: 'row',
    borderTopWidth: 0.5,
    borderTopColor: '#ccc',
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  pointLabel: { width: '55%' },
  pointValue: { width: '22%', textAlign: 'right', paddingRight: 10 },
  pointResult: { width: '23%' },
  remark: { padding: 4, borderTopWidth: 0.5, borderTopColor: '#ccc' },
  photos: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  photo: { width: 160, height: 120, objectFit: 'contain', margin: 3 },
  signature: { marginTop: 40, width: 240, borderTopWidth: 1, borderTopColor: '#333', paddingTop: 3 },
  footer: { position: 'absolute', bottom: 22, right: 36, fontSize: 7, color: '#666' },
});

export interface InspectionPdfProps {
  inspection: Inspection;
  sender: string;
  logo?: PdfLogo;
  photos: { byPath: Map<string, PdfLogo>; omitted: number };
  /** Translates keys of the namespace `atemschutz`. */
  t: FuellprotokollTranslate;
}

export default function InspectionPdf({ inspection, sender, logo, photos, t }: InspectionPdfProps) {
  const photoRow = (paths?: string[]) => {
    const images = (paths ?? []).flatMap((path) => photos.byPath.get(path) ?? []);
    if (images.length === 0) return null;
    return (
      <View style={styles.photos}>
        {images.map((image, index) => (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf has no alt
          <Image key={index} style={styles.photo} src={image} />
        ))}
      </View>
    );
  };
  const inspectors = inspectorsOf(inspection);
  const meta: [string, string][] = [
    [t('pruefung.type'), inspection.typeName],
    [t('pruefung.date'), formatDay(inspection.date)],
    [t('pruefung.inspector'), inspectors.join(', ')],
    [
      t('pruefung.resultLabel'),
      t(inspection.passed ? 'pruefung.result.ok' : 'pruefung.result.defect'),
    ],
  ];
  if (inspection.closedByName) {
    meta.push([t('pruefung.closedBy'), inspection.closedByName]);
  }
  if (inspection.remark) meta.push([t('pruefung.remark'), inspection.remark]);

  return (
    <Document title={`${inspection.typeName} ${formatDay(inspection.date)}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf has no alt */}
          {logo && <Image style={styles.logo} src={logo} />}
          <View>
            <Text style={styles.title}>{t('pruefung.export.singleTitle')}</Text>
            <Text style={styles.sender}>{sender}</Text>
          </View>
        </View>

        {meta.map(([label, value]) => (
          <View key={label} style={styles.meta}>
            <Text style={styles.metaLabel}>{label}</Text>
            <Text style={styles.metaValue}>{value}</Text>
          </View>
        ))}
        {photoRow(inspection.images)}

        {inspection.devices.map((device) => (
          <View key={device.geraetId} style={styles.device}>
            <View
              style={device.passed ? styles.deviceHead : styles.deviceHeadDefect}
              minPresenceAhead={40}
            >
              <Text style={styles.deviceName}>
                {`${device.label} (${t(`typ.${device.typ}`)})`}
              </Text>
              <Text style={styles.bold}>
                {t(device.passed ? 'pruefung.result.ok' : 'pruefung.result.defect')}
              </Text>
            </View>
            {device.points.map((point) => (
              <View key={point.id} style={styles.point} wrap={false}>
                <Text style={styles.pointLabel}>{point.label}</Text>
                <Text style={styles.pointValue}>
                  {point.value != null ? formatValue(point.value, point.unit) : ''}
                </Text>
                <Text style={point.result === 'defect' ? [styles.pointResult, styles.bold] : styles.pointResult}>
                  {t(point.result ? `pruefung.result.${point.result}` : 'pruefung.open')}
                </Text>
              </View>
            ))}
            {inspectors.length > 1 && (
              <Text style={styles.remark}>
                {`${t('pruefung.inspector')}: ${deviceInspectors(inspection, device).join(', ')}`}
              </Text>
            )}
            {!!device.remark && (
              <Text style={styles.remark}>{`${t('pruefung.remark')}: ${device.remark}`}</Text>
            )}
            {photoRow(device.images)}
          </View>
        ))}

        {photos.omitted > 0 && (
          <Text style={styles.sender}>
            {t('pruefung.export.photosOmitted', { count: photos.omitted })}
          </Text>
        )}
        <Text style={styles.signature} wrap={false}>
          {t('pruefung.export.signature', {
            name: inspection.closedByName ?? inspectors.join(', '),
          })}
        </Text>
        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            t('export.page', { page: pageNumber, total: totalPages })
          }
        />
      </Page>
    </Document>
  );
}
