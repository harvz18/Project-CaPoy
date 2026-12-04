/**
 * MULTIVENT Design Tokens
 * Color palette, typography, spacing, and radius values
 */

export const colors = {
  // Foundation
  background: '#FFFFFF',
  backgroundSecondary: '#F8EFF1',
  surface: '#FFF7F2',
  surfaceElevated: '#FFFFFF',

  // Primary (Burgundy)
  primary: '#6B1E2E', // MULTIVENT burgundy
  primaryDark: '#4E061A',
  primaryLight: '#A34E5D',

  // Accents
  accent: '#D4A574', // Soft gold
  accentLight: '#E8BF94',

  // Semantic
  success: '#4CAF50',
  warning: '#FFC107',
  error: '#F44336',
  closeIcon: '#E53935',
  info: '#2196F3',

  // Text
  textPrimary: '#1A1C1C',
  textSecondary: '#5E5E5E',
  textMuted: '#85797B',
  textInverse: '#FFFFFF',

  // Borders & Dividers
  border: '#E4D8DA',
  divider: '#EFE4E6',

  // Neutral greys
  grey50: '#FAFAFA',
  grey100: '#F5F5F5',
  grey200: '#EEEEEE',
  grey300: '#E0E0E0',
  grey400: '#BDBDBD',
  grey500: '#9E9E9E',
  grey600: '#757575',
  grey700: '#616161',
} as const

export const typography = {
  display: {
    fontSize: 32,
    fontWeight: 600,
    lineHeight: 1.2,
  },
  screenTitle: {
    fontSize: 24,
    fontWeight: 600,
    lineHeight: 1.3,
  },
  section: {
    fontSize: 20,
    fontWeight: 600,
    lineHeight: 1.3,
  },
  subheading: {
    fontSize: 18,
    fontWeight: 500,
    lineHeight: 1.4,
  },
  body: {
    fontSize: 16,
    fontWeight: 400,
    lineHeight: 1.5,
  },
  secondary: {
    fontSize: 14,
    fontWeight: 400,
    lineHeight: 1.5,
  },
  caption: {
    fontSize: 12,
    fontWeight: 400,
    lineHeight: 1.4,
  },
  button: {
    fontSize: 16,
    fontWeight: 500,
    lineHeight: 1.5,
  },
} as const

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 48,
} as const

export const radius = {
  small: 8,
  medium: 12,
  large: 16,
  xl: 20,
  '2xl': 24,
  pill: 999,
} as const

export const shadows = {
  sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
} as const

export const breakpoints = {
  xs: 320,
  sm: 375,
  md: 430,
  lg: 768,
  xl: 1024,
} as const

// Shared operational surfaces and status colors across the three workspaces.
export const workspace = {
  background: '#E9EDF0',
  surface: '#F7F8F9',
  border: '#CDD5D9',
  text: '#1B1C1C',
  secondary: '#5D5F5F',
  primary: '#6B1E2E',
  cardRadius: 14,
  controlHeight: 44,
  iconSize: 20,
  sectionHeading: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
} as const

export const workspaceStatus = {
  requested: { text: '#7A4D00', background: '#FFF0D6' },
  confirmed: { text: '#6B1E2E', background: '#F5EDEF' },
  completed: { text: '#145133', background: '#E7F3EB' },
  cancelled: { text: '#93000A', background: '#FFDAD6' },
  neutral: { text: '#5D5F5F', background: '#E4E9ED' },
} as const

export const workspaceStatusFor = (status: string) => {
  if (status === 'new' || status === 'pending' || status === 'requested') return workspaceStatus.requested
  if (status === 'confirmed') return workspaceStatus.confirmed
  if (status === 'completed') return workspaceStatus.completed
  if (status === 'cancelled' || status === 'rejected' || status === 'declined') return workspaceStatus.cancelled
  return workspaceStatus.neutral
}
