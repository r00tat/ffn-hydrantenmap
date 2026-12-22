'use client';

import { useParams } from 'next/navigation';
import InspectionDetailPage from '../../../../../components/Atemschutz/InspectionDetailPage';

export default function AtemschutzInspectionPage() {
  // The group is part of the link: whoever receives it may have another group selected.
  const { groupId, inspectionId } = useParams<{ groupId: string; inspectionId: string }>();
  return <InspectionDetailPage key={inspectionId} groupId={groupId} id={inspectionId} />;
}
