import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { addNotificationReceivedListener } from 'expo-notifications';
import { useFonts } from 'expo-font';
import { SplashScreen, Stack } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AppErrorCode } from '@/core/errors';
import { es } from '@/core/strings/es';
import { DatabaseProvider } from '@/db/provider';
import { AccountProvider, useOnline } from '@/features/account';
import { ReceiptScanProvider } from '@/features/receipt-scan';
import { useRecurringStartup } from '@/features/recurring';
import { SettingsProvider, useCurrency, useSettings } from '@/features/settings';
import { Banner, ThemeProvider, Toast, useTheme } from '@/ui';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const FONT_TIMEOUT_MS = 3000;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toast: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
});

function RootNavigator() {
  const theme = useTheme();

  const header = (title: string) => ({
    headerShown: true,
    title,
    headerTransparent: false,
    headerBackButtonDisplayMode: 'minimal' as const,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: theme.colors.background },
    headerTintColor: theme.colors.text,
    headerTitleStyle: { color: theme.colors.text },
  });

  return (
    <>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="summary" options={header(es.summary.title)} />
        <Stack.Screen name="categories" options={header(es.categories.title)} />
        <Stack.Screen name="recurring" options={header(es.recurring.title)} />
        <Stack.Screen name="account" options={header(es.account.title)} />
        <Stack.Screen name="welcome" options={header(es.welcome.header)} />
        <Stack.Screen name="terms" options={header(es.legal.termsTitle)} />
        <Stack.Screen name="privacy" options={header(es.legal.privacyTitle)} />
        <Stack.Screen name="settings" options={header(es.settings.title)} />
        <Stack.Screen name="scan" options={header(es.scan.title)} />
        <Stack.Screen name="receipt-review" options={header(es.scan.reviewTitle)} />
      </Stack>
    </>
  );
}

/** Aplica el tema elegido en Ajustes (o el del móvil si es Sistema). */
function ThemedApp({ children }: { children: ReactNode }) {
  const { theme } = useSettings();
  return <ThemeProvider preference={theme}>{children}</ThemeProvider>;
}

// Referencia estable: el hook la usa como dependencia. shortcut: sin destino de logs real, subir cuando exista.
function logRecurringError(code?: AppErrorCode) {
  void code; // sin destino de logs conectado todavía (no-console)
}

/** Genera los movimientos recurrentes vencidos al abrir la app. */
function RecurringStartup() {
  useRecurringStartup(useCurrency(), logRecurringError);
  return null;
}

/** Muestra un Toast cuando un aviso de presupuesto llega con la app en primer plano. */
function ForegroundNotifications() {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const subscription = addNotificationReceivedListener((notification) => {
      setMessage(notification.request.content.body ?? '');
    });
    return () => subscription.remove();
  }, []);

  return (
    <View style={[styles.toast, { top: insets.top }]}>
      <Toast
        visible={message !== null}
        message={message ?? ''}
        onDismiss={() => setMessage(null)}
      />
    </View>
  );
}

/** Aviso global y discreto de «Sin conexión» (Brief §7); desaparece al reconectar. */
function OfflineBanner() {
  const online = useOnline();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  if (online) return null;
  return (
    <View
      style={{
        paddingTop: insets.top + theme.spacing.xs,
        paddingHorizontal: theme.spacing.md,
        backgroundColor: theme.colors.background,
      }}
    >
      <Banner variant="offline" message={es.errors.OFFLINE} />
    </View>
  );
}

/** Layout raíz con el proveedor de tema claro/oscuro. */
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  const [timedOut, setTimedOut] = useState(false);
  const ready = fontsLoaded || fontError !== null || timedOut;

  // Si las fuentes tardan o fallan, se usa la fuente del sistema: nunca se bloquea la app.
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), FONT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <ThemeProvider>
      <DatabaseProvider>
        <AccountProvider>
          <SettingsProvider>
            <ThemedApp>
              <ReceiptScanProvider>
                <RecurringStartup />
                <OfflineBanner />
                <View style={styles.flex}>
                  <RootNavigator />
                </View>
                <ForegroundNotifications />
              </ReceiptScanProvider>
            </ThemedApp>
          </SettingsProvider>
        </AccountProvider>
      </DatabaseProvider>
    </ThemeProvider>
  );
}
