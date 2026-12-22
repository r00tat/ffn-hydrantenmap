import { useSyncExternalStore } from 'react';
import { DemoState, getDemoState, getServerDemoState, subscribeDemo } from './demoDevice';

export default function useGasDemo(): DemoState {
  return useSyncExternalStore(subscribeDemo, getDemoState, getServerDemoState);
}
