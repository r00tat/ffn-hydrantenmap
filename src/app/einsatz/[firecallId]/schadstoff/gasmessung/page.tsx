'use client';

import dynamic from 'next/dynamic';

const Gasmessung = dynamic(
  () => import('../../../../../components/pages/Gasmessung'),
  {
    ssr: false,
    loading: () => null,
  }
);

export default function GasmessungPage() {
  return <Gasmessung />;
}
