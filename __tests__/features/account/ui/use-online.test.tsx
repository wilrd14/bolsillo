import { act } from 'react';
import { createRoot } from 'test-renderer';

import { useOnline } from '@/features/account';

type Listener = (state: { isConnected: boolean; isInternetReachable: boolean }) => void;
let mockListener: Listener = () => {};
let mockInitial = { isConnected: true, isInternetReachable: true };

jest.mock('expo-network', () => ({
  getNetworkStateAsync: async () => mockInitial,
  addNetworkStateListener: (listener: Listener) => {
    mockListener = listener;
    return { remove: jest.fn() };
  },
}));

describe('useOnline', () => {
  it('refleja el estado inicial y los cambios de conexión', async () => {
    mockInitial = { isConnected: false, isInternetReachable: false };
    const seen: { current?: boolean } = {};
    function Probe() {
      seen.current = useOnline();
      return null;
    }
    const root = createRoot();
    await act(async () => {
      root.render(<Probe />);
    });
    expect(seen.current).toBe(false);

    await act(async () => {
      mockListener({ isConnected: true, isInternetReachable: true });
    });
    expect(seen.current).toBe(true);
    act(() => root.unmount());
  });
});
