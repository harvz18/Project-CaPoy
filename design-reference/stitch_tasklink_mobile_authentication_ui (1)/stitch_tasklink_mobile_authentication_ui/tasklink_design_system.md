---
name: "TASKLINK Light-Mode Authentication System"
description: "Premium light-mode, futuristic minimalist design system with luminous teal accents and subtle glassmorphism for TASKLINK in Bacolod City."
---

## Overview

TASKLINK connects informal workers (Taskers) and local employers in Bacolod City, Philippines. The authentication experience pairs crisp alabaster-white surfaces with luminous teal and cyan accents, subtle glassmorphism, and abstract 3D frosted-glass ribbon art to feel like a flagship financial-grade technology product—calm, trustworthy, and effortless on Android devices.

- **Aesthetic:** Premium Light Mode, Futuristic Minimalism, Subtle Glassmorphism.
- **Target Device:** Android portrait (`360 × 800 dp` baseline), single-column focused authentication flows.
- **Restraint:** Abstract 3D ribbon artwork stays anchored to upper headers and screen edges, never overlapping inputs, labels, or primary actions.

## Colors

Crisp alabaster-white and cool slate surfaces establish airy clarity while deep-to-bright teal (`#0F766E` → `#14B8A6`) guides primary actions and focus states. Status hues (`#059669`, `#D97706`, `#DC2626`) are reserved strictly for validation, verification, and error feedback.

```yaml
colors:
  primary: "#115E59"
  on-primary: "#FFFFFF"
  bright-teal: "#0F766E"
  cyan-highlight: "#0F766E"
  surface: "#F8FAFC"
  surface-secondary: "#F1F5F9"
  surface-elevated: "#FFFFFF"
  surface-input: "#F1F5F9"
  on-surface: "#0F172A"
  on-surface-muted: "#475569"
  outline: "#CBD5E1"
  success: "#059669"
  warning: "#D97706"
  error: "#DC2626"
```

## Typography

**Inter** is used across the entire application for crisp geometric legibility on light mobile screens. Sentence case is used throughout; numbers, phone prefixes (`+63`), and OTP digits use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.3px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  body-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Designed around a `360 × 800 dp` Android portrait viewport with `24px` horizontal page margins (`20px` on narrower screens). Form fields are spaced at `16px` (`gutter-md`), major sections at `24px` (`gutter-lg`), and interactive targets maintain a minimum `48px` height (`52px` for primary buttons and main inputs).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is built through tonal stepping (`#080B12` base → `#10151E` secondary → `#151B26` elevated sheet → `#1B2330` input wells) paired with subtle `1px` `#334155` outlines at low opacity. Elevated form sheets and OTP wells use restrained backdrop blur (`backdrop-blur-md`) without heavy drop shadows. Teal ambient glows appear only behind abstract 3D ribbon graphics.

## Shapes

Rounded rectangular geometry balances precision with approachability: `12px` (`md`) for text inputs, OTP boxes, and role cards; `14px` (`lg`) for primary gradient CTA buttons; `20px` (`xl`) for elevated translucent form sheets and bottom sheets; `9999px` (`full`) for segmented controls and step pills.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 14px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, understated, and functional (`150ms–250ms`). Focus rings, segmented control switches, password toggles, and step transitions animate `transform`, `opacity`, and `color` only. Continuous pulsing or looping decorative animations are avoided.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Clear, confident, and welcoming—never bureaucratic or generic.
- **Capitalisation:** Sentence case for headings, labels, and links; `TASKLINK` always uppercase as the wordmark.
- **Localisation:** Authentic Bacolod City, Philippines context (`+63` mobile numbers, Barangay/City/Province/Region address structure).
- **Action Labels:** Specific verb phrases (`Get Started`, `Log In`, `Verify & Continue`, `Send Verification Code`, `Create Account`, `Send Reset Link`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
