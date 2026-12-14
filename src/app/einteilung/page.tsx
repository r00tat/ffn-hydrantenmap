'use client';

import dynamic from 'next/dynamic';

// Ohne SSR wie die übrigen Einsatzseiten: Die Daten kommen aus Firestore im
// Browser.
const CrewDispatch = dynamic(() => import('../../components/pages/CrewDispatch'), {
  ssr: false,
});

export default function EinteilungPage() {
  return <CrewDispatch />;
}
