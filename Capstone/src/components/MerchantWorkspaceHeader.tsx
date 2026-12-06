import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import React from 'react'
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'

import { BrandIdentity } from './BrandIdentity'

interface MerchantWorkspaceHeaderProps {
  hasUnreadNotifications?: boolean
  onOpenNotifications?: () => void
}

/**
 * Shared top bar for the provider workspace's five primary destinations.
 * Primary destinations already have the global bottom navigation, so the bar
 * intentionally contains only the MULTIVENT identity and notifications.
 */
export const MerchantWorkspaceHeader: React.FC<MerchantWorkspaceHeaderProps> = ({
  hasUnreadNotifications = false,
  onOpenNotifications,
}) => {
  const { width } = useWindowDimensions()
  const isWide = width >= 768
  const pressScale = React.useRef(new Animated.Value(1)).current
  const animateNotificationPress = (toValue: number) => {
    Animated.timing(pressScale, {
      toValue,
      duration: toValue < 1 ? 110 : 180,
      easing: toValue < 1 ? Easing.out(Easing.cubic) : Easing.out(Easing.back(1.2)),
      useNativeDriver: true,
    }).start()
  }

  return (
    <View style={styles.topAppBar}>
      <View style={[styles.topAppBarContent, isWide && styles.topAppBarContentWide]}>
        <BrandIdentity markSize={32} variant="metallicWordmark" />

        <Pressable
          accessibilityLabel="Open notifications"
          accessibilityRole="button"
          accessibilityState={{ disabled: !onOpenNotifications }}
          disabled={!onOpenNotifications}
          hitSlop={8}
          onPress={onOpenNotifications}
          onPressIn={() => animateNotificationPress(0.94)}
          onPressOut={() => animateNotificationPress(1)}
          style={({ pressed }) => [
            styles.notificationButton,
            pressed && styles.iconButtonPressed,
            !onOpenNotifications && styles.notificationButtonDisabled,
          ]}
        >
          <Animated.View style={[styles.notificationIcon, { transform: [{ scale: pressScale }] }]}>
            <MaterialIcons color={palette.onPrimary} name="notifications-none" size={23} />
            {hasUnreadNotifications ? <View style={styles.notificationBadge} /> : null}
          </Animated.View>
        </Pressable>
      </View>
    </View>
  )
}

const palette = {
  accent: '#E8BF94',
  onPrimary: '#FFFFFF',
  primary: '#4E061A',
  primaryContainer: '#6B1E2E',
} as const

const styles = StyleSheet.create({
  topAppBar: {
    zIndex: 20,
    minHeight: 64,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(57, 5, 20, 0.42)',
    backgroundColor: palette.primaryContainer,
    boxShadow: '0 5px 10px rgba(46, 3, 15, 0.22)',
    elevation: 5,
    shadowColor: '#30030E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 7,
  },
  topAppBarContent: {
    width: '100%',
    maxWidth: 1024,
    minHeight: 64,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  topAppBarContentWide: { paddingHorizontal: 32 },
  notificationButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: 'rgba(112, 34, 54, 0.66)',
    boxShadow: '3px 3px 7px rgba(42, 2, 13, 0.48), -2px -2px 5px rgba(176, 81, 105, 0.33)',
    elevation: 3,
    shadowColor: '#2B020D',
    shadowOffset: { width: 2, height: 3 },
    shadowOpacity: 0.38,
    shadowRadius: 4,
  },
  notificationButtonDisabled: { opacity: 0.74 },
  iconButtonPressed: { backgroundColor: 'rgba(74, 12, 30, 0.72)', boxShadow: 'inset 2px 2px 5px rgba(42, 2, 13, 0.56), inset -2px -2px 5px rgba(169, 69, 94, 0.22)', elevation: 0, opacity: 0.95 },
  notificationIcon: { width: 23, height: 23, position: 'relative' },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -5,
    width: 10,
    height: 10,
    borderWidth: 2,
    borderColor: palette.primaryContainer,
    borderRadius: 5,
    backgroundColor: palette.accent,
  },
})
