import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityState,
  type ColorValue,
  type GestureResponderEvent,
} from 'react-native';

import { es } from '@/core/strings/es';
import { CAPTURE_BUTTON_SIZE, MIN_TOUCH_TARGET, useTheme } from '@/ui';

interface CaptureButtonProps {
  readonly onPress?: (event: GestureResponderEvent) => void;
  readonly accessibilityState?: AccessibilityState;
}

function CaptureTabButton({ onPress, accessibilityState }: CaptureButtonProps) {
  const theme = useTheme();
  const focused = Boolean(accessibilityState?.selected);

  return (
    <View style={styles.captureSlot}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={es.capture.title}
        accessibilityState={{ selected: focused }}
        style={({ pressed }) => [
          styles.captureButton,
          {
            backgroundColor: theme.colors.primary,
            borderRadius: theme.radii.pill,
            borderColor: theme.colors.surface,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text style={[theme.typography.title1, { color: theme.colors.onPrimary }]}>+</Text>
      </Pressable>
    </View>
  );
}

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({
  name,
  focused,
  color,
}: {
  readonly name: string;
  readonly focused: boolean;
  readonly color: ColorValue;
}) {
  // Decorativo: el lector de pantalla solo debe leer la etiqueta de la pestaña.
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons
        name={(focused ? name : `${name}-outline`) as IconName}
        size={24}
        color={color as string}
      />
    </View>
  );
}

/** Navegación principal de 5 pestañas según Brief §3. */
export default function TabsLayout() {
  const theme = useTheme();

  return (
    <Tabs
      screenOptions={{
        // Sin esto el fondo por defecto (blanco) asoma en las esquinas redondeadas de la barra.
        sceneStyle: { backgroundColor: theme.colors.background },
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTitleStyle: [theme.typography.title2, { color: theme.colors.text }],
        headerShadowVisible: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarLabelStyle: theme.typography.label,
        // Barra de alto fijo: sin escalar la etiqueta para que no se corte con fuente grande.
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          borderTopLeftRadius: theme.radii.xl,
          borderTopRightRadius: theme.radii.xl,
          minHeight: CAPTURE_BUTTON_SIZE + theme.spacing.sm,
          paddingBottom: theme.spacing.xs,
        },
        tabBarItemStyle: {
          minHeight: MIN_TOUCH_TARGET,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: es.tabs.home,
          headerShown: false,
          tabBarAccessibilityLabel: es.tabs.home,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="home" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          title: es.transactions.title,
          tabBarAccessibilityLabel: es.transactions.title,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="list" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="capture"
        options={{
          title: es.capture.title,
          tabBarLabel: '',
          tabBarButton: (props) => <CaptureTabButton {...props} />,
        }}
      />
      <Tabs.Screen
        name="budgets"
        options={{
          title: es.budgets.title,
          headerShown: false,
          tabBarAccessibilityLabel: es.budgets.title,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="pie-chart" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: es.tabs.more,
          tabBarAccessibilityLabel: es.tabs.more,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="ellipsis-horizontal" focused={focused} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  captureSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  captureButton: {
    width: CAPTURE_BUTTON_SIZE,
    height: CAPTURE_BUTTON_SIZE,
    marginTop: -24,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    // Sombra teñida de primario según DESIGN.md (FAB).
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 8,
  },
});
