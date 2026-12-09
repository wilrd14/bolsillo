import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { useEffect, useState } from 'react';

const isOnline = (state: NetworkState) =>
  state.isConnected === true && state.isInternetReachable !== false;

/** true mientras haya conexión; se asume conectado hasta conocer el estado real. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let active = true;
    getNetworkStateAsync()
      .then((state) => active && setOnline(isOnline(state)))
      .catch(() => undefined);
    const subscription = addNetworkStateListener((state) => setOnline(isOnline(state)));
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return online;
}
