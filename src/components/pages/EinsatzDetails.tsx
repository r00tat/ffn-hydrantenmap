'use client';

import CircularProgress from '@mui/material/CircularProgress';
import dynamic from 'next/dynamic';

/** Only in the browser: some widgets contain a map, and Leaflet needs `window`. */
const EinsatzDetails = dynamic(() => import('../firecallDashboard/FirecallDashboard'), {
  ssr: false,
  loading: () => <CircularProgress sx={{ m: 4 }} />,
});

export default EinsatzDetails;
