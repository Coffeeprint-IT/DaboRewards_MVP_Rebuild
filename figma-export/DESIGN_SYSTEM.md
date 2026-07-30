# DaboRewards Design System
## Complete Figma Implementation Guide

---

## 🎨 Brand Identity

### Personality
- Premium reward ecosystem
- Playful & game-first
- Reward dopamine experience
- Digital collectible aesthetic
- NOT corporate

---

## 🌈 Color Tokens

### Primary Colors
```
Primary Purple: #9A4EF9
Dark Background: #0C0218
Amber Yellow: #FEBF46
Arctic Blue: #52B4F7
Rose Blossom: #FC6868
White: #FFFFFF
```

### Semantic Colors
```
Surface: rgba(255, 255, 255, 0.05)
Border: rgba(255, 255, 255, 0.1)
Text Primary: #FFFFFF
Text Secondary: rgba(255, 255, 255, 0.6)
Text Tertiary: rgba(255, 255, 255, 0.4)
Success: #4ADE80
Error: #FC6868
Warning: #FEBF46
```

### Gradients
```
Purple Gradient:
  linear-gradient(135deg, #9A4EF9 0%, #6B2CC7 100%)

Yellow Gradient:
  linear-gradient(135deg, #FEBF46 0%, #F59E0B 100%)

Blue Gradient:
  linear-gradient(135deg, #52B4F7 0%, #2563EB 100%)

Rose Gradient:
  linear-gradient(135deg, #FC6868 0%, #DC2626 100%)

Hero Gradient:
  radial-gradient(circle at top right, #9A4EF9 0%, transparent 50%)
```

---

## 📝 Typography

### Font Family
- Primary: System UI (SF Pro, Segoe UI, Inter)

### Type Scale
```
H1 Display: 32px / Bold / 1.2 line-height
H2 Heading: 24px / Bold / 1.3 line-height
H3 Subheading: 20px / Bold / 1.4 line-height
H4 Title: 18px / Semibold / 1.4 line-height
Body Large: 16px / Regular / 1.5 line-height
Body: 14px / Regular / 1.5 line-height
Small: 12px / Regular / 1.5 line-height
Caption: 10px / Regular / 1.5 line-height
Button: 16px / Bold / 1.0 line-height
```

---

## 📏 Spacing Scale

```
4px  - xs   (tight spacing)
8px  - sm   (compact spacing)
12px - md   (default spacing)
16px - lg   (comfortable spacing)
24px - xl   (section spacing)
32px - 2xl  (large section spacing)
48px - 3xl  (page spacing)
```

---

## 🔲 Border Radius

```
12px - sm   (small cards, inputs)
16px - md   (default cards)
20px - lg   (medium cards)
24px - xl   (large cards, wallet cards)
32px - 2xl  (hero cards)
9999px - full (buttons, badges, pills)
```

---

## 🌑 Shadows

### Card Shadow
```
box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
```

### Button Shadow (Purple)
```
box-shadow: 0 4px 16px rgba(154, 78, 249, 0.3);
```

### Button Shadow (Yellow)
```
box-shadow: 0 8px 24px rgba(254, 191, 70, 0.4);
```

### Glass Effect
```
backdrop-filter: blur(12px);
background: rgba(255, 255, 255, 0.05);
border: 1px solid rgba(255, 255, 255, 0.1);
```

---

## 🧩 Component Library

### 1. Buttons

#### Primary Button (Yellow CTA)
```
Background: linear-gradient(135deg, #FEBF46 0%, #F59E0B 100%)
Text: #0C0218 / 16px Bold
Padding: 16px 32px
Border Radius: 9999px (full)
Shadow: 0 8px 24px rgba(254, 191, 70, 0.4)

States:
- Hover: brightness(1.1)
- Active: scale(0.95)
- Disabled: opacity(0.5), no shadow
```

#### Secondary Button (Ghost)
```
Background: rgba(255, 255, 255, 0.1)
Border: 1px solid rgba(255, 255, 255, 0.2)
Text: #FFFFFF / 16px Bold
Padding: 16px 32px
Border Radius: 9999px (full)

States:
- Hover: background rgba(255, 255, 255, 0.15)
- Active: scale(0.95)
```

#### Icon Button
```
Size: 48px × 48px
Background: gradient (purple/yellow/blue based on context)
Border Radius: 16px
Icon: 24px
Shadow: 0 4px 16px rgba(color, 0.3)
```

---

### 2. Wallet Cards

#### Base Structure
```
Container:
  Border Radius: 24px
  Padding: 20px
  Border: 1px solid rgba(255, 255, 255, 0.1)
  Shadow: 0 8px 32px rgba(0, 0, 0, 0.3)

Layout:
  - Icon (56px × 56px rounded-lg with gradient)
  - Label (14px regular, rgba(255, 255, 255, 0.6))
  - Value (32px bold, #FFFFFF)
```

#### Points Card
```
Background: rgba(254, 191, 70, 0.1)
Icon Background: linear-gradient(135deg, #FEBF46 0%, #F59E0B 100%)
Icon: Coins (lucide-react)
Accent Glow: absolute top-right, 128px blur, rgba(254, 191, 70, 0.2)
```

#### Tokens Card
```
Background: rgba(154, 78, 249, 0.1)
Icon Background: linear-gradient(135deg, #9A4EF9 0%, #6B2CC7 100%)
Icon: Zap (lucide-react)
Accent Glow: absolute top-right, 128px blur, rgba(154, 78, 249, 0.2)
```

#### Tickets Card
```
Background: rgba(252, 104, 104, 0.1)
Icon Background: linear-gradient(135deg, #FC6868 0%, #DC2626 100%)
Icon: Ticket (lucide-react)
Accent Glow: absolute top-right, 128px blur, rgba(252, 104, 104, 0.2)
```

#### Stamps Card
```
Background: rgba(82, 180, 247, 0.1)
Icon Background: linear-gradient(135deg, #52B4F7 0%, #2563EB 100%)
Icon: Stamp (lucide-react)
Accent Glow: absolute top-right, 128px blur, rgba(82, 180, 247, 0.2)
```

---

### 3. Mission Card

```
Container:
  Border Radius: 24px
  Padding: 20px
  Background: rgba(255, 255, 255, 0.05)
  Border: 1px solid rgba(255, 255, 255, 0.1)
  Shadow: 0 8px 32px rgba(0, 0, 0, 0.3)

Elements:
  - Title (18px bold, #FFFFFF)
  - Description (14px regular, rgba(255, 255, 255, 0.6))
  - Progress Bar (height: 8px, rounded-full)
    - Background: rgba(255, 255, 255, 0.1)
    - Fill: linear-gradient(to right, #9A4EF9, #6B2CC7)
  - Progress Text (14px, rgba(255, 255, 255, 0.8))
  - Reward Badge (icon + value)
  - Time Remaining (14px, rgba(255, 255, 255, 0.6))

Completed State:
  - Checkmark icon (24px, #4ADE80)
  - Entire card opacity: 0.6
```

---

### 4. Campaign Card

```
Container:
  Border Radius: 24px
  Overflow: hidden
  Background: rgba(255, 255, 255, 0.05)
  Border: 1px solid rgba(255, 255, 255, 0.1)
  Shadow: 0 8px 32px rgba(0, 0, 0, 0.3)

Banner Section:
  Height: 160px
  Background: linear-gradient(135deg, #9A4EF9, #6B2CC7)
  Overlay: linear-gradient(to top, #0C0218, transparent)
  Days Remaining Badge:
    - Position: top-right 12px
    - Background: #FC6868
    - Text: #FFFFFF / 12px bold
    - Padding: 6px 12px
    - Border Radius: 9999px
    - Icon: Calendar (16px)

Content Section:
  Padding: 20px
  - Title (18px bold, #FFFFFF)
  - Prize Badge (rgba(254, 191, 70, 0.1), border, rounded-xl)
  - Ticket Requirement Badge (rgba(154, 78, 249, 0.1), border)
  - Progress (optional, 14px, #52B4F7)
```

---

### 5. Bottom Navigation

```
Container:
  Position: fixed bottom
  Background: rgba(26, 15, 46, 0.95)
  Backdrop Blur: 12px
  Border Top: 1px solid rgba(255, 255, 255, 0.1)
  Shadow: 0 -4px 24px rgba(0, 0, 0, 0.3)
  Padding: 12px 16px + safe-area-inset-bottom

Layout: 5 items (Home, Mission, Scan, Rewards, Account)

Nav Item (Regular):
  - Icon (24px)
  - Label (12px)
  - Color Inactive: rgba(255, 255, 255, 0.5)
  - Color Active: #9A4EF9
  - Padding: 8px 12px

Scan Button (Center):
  - Size: 64px × 64px
  - Position: -32px from top (floating)
  - Background: linear-gradient(to bottom, #FEBF46, #F59E0B)
  - Border Radius: 9999px
  - Icon: QrCode (28px, #0C0218)
  - Shadow: 0 8px 24px rgba(254, 191, 70, 0.4)
```

---

### 6. Admin Sidebar

```
Container:
  Width: 256px
  Height: 100vh
  Position: fixed left
  Background: #1A0F2E
  Border Right: 1px solid rgba(255, 255, 255, 0.1)
  Shadow: 4px 0 24px rgba(0, 0, 0, 0.3)

Logo Section:
  Padding: 24px
  Border Bottom: 1px solid rgba(255, 255, 255, 0.1)
  - Logo Icon (40px, gradient)
  - Title (18px bold, #FFFFFF)
  - Subtitle (12px, rgba(255, 255, 255, 0.4))

Menu Item:
  Padding: 12px 16px
  Border Radius: 12px
  - Icon (20px)
  - Label (14px medium)
  
  Inactive:
    - Color: rgba(255, 255, 255, 0.6)
    - Hover: rgba(255, 255, 255, 0.05) background
  
  Active:
    - Background: linear-gradient(to right, #9A4EF9, #6B2CC7)
    - Color: #FFFFFF
```

---

### 7. Progress Bar

```
Container:
  Height: 8px
  Border Radius: 9999px
  Background: rgba(255, 255, 255, 0.1)

Fill:
  Height: 100%
  Border Radius: 9999px
  Background: linear-gradient(to right, #9A4EF9, #6B2CC7)
  Transition: width 300ms ease
```

---

### 8. Badges

#### Status Badge
```
Padding: 4px 12px
Border Radius: 9999px
Font: 12px bold

Success:
  Background: rgba(74, 222, 128, 0.1)
  Text: #4ADE80

Warning:
  Background: rgba(254, 191, 70, 0.1)
  Text: #FEBF46

Error:
  Background: rgba(252, 104, 104, 0.1)
  Text: #FC6868
```

---

### 9. Input Field

```
Container:
  Padding: 16px 20px
  Border Radius: 16px
  Background: rgba(255, 255, 255, 0.05)
  Border: 1px solid rgba(255, 255, 255, 0.1)
  Font: 16px regular
  Color: #FFFFFF

Placeholder:
  Color: rgba(255, 255, 255, 0.4)

Focus:
  Border: 1px solid #9A4EF9
  Shadow: 0 0 0 3px rgba(154, 78, 249, 0.1)
```

---

### 10. Modal/Dialog

```
Backdrop:
  Background: rgba(12, 2, 24, 0.8)
  Backdrop Filter: blur(8px)

Container:
  Max Width: 400px
  Border Radius: 32px
  Background: #1A0F2E
  Border: 1px solid rgba(255, 255, 255, 0.1)
  Padding: 32px
  Shadow: 0 24px 48px rgba(0, 0, 0, 0.5)

Title:
  Font: 24px bold
  Color: #FFFFFF
  Margin Bottom: 16px

Content:
  Font: 16px regular
  Color: rgba(255, 255, 255, 0.8)
```

---

## 📱 Screen Layouts

### Mobile Layout (390px)
```
Container: max-width 390px, centered
Background: #0C0218
Safe Area: account for notch/home indicator
Bottom Nav: 72px height + safe-area-inset-bottom
Content Padding: 24px horizontal
```

### Desktop Admin Layout
```
Sidebar: 256px fixed left
Content: margin-left 256px, padding 32px
Background: #0C0218
Min Width: 1024px
```

---

## 🎯 Interactive States

### Button Interactions
```
Hover: brightness(1.1)
Active: scale(0.95), transition 100ms
Disabled: opacity(0.5), cursor not-allowed
```

### Card Interactions
```
Hover: scale(1.02), transition 200ms
Active: scale(0.98)
```

### Navigation Transitions
```
Page Change: fade 200ms
Modal: scale from 0.95 to 1.0, opacity 0 to 1, 300ms
```

---

## 🎮 Animations

### Scan Line
```
@keyframes scan {
  0%, 100% { top: 0; }
  50% { top: calc(100% - 4px); }
}
Duration: 2s infinite ease-in-out
```

### Success Bounce
```
@keyframes bounce-in {
  0% { scale: 0; }
  50% { scale: 1.1; }
  100% { scale: 1; }
}
Duration: 600ms cubic-bezier(0.68, -0.55, 0.265, 1.55)
```

### Confetti
```
@keyframes confetti {
  0% { transform: translate(-50%, 0) rotate(0deg); opacity: 1; }
  100% { transform: translate(±100px, 100px) rotate(180deg); opacity: 0; }
}
Duration: 1s ease-out infinite
```

### Slide Up
```
@keyframes slide-up {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
Duration: 400ms ease-out
```

### Spin Wheel
```
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
Duration: 3s ease-in-out
```

---

## 📋 Component Variants

### Wallet Card Sizes
- Small: 140px × 120px
- Medium: 180px × 140px
- Large: 100% width × 160px

### Button Sizes
- Small: 12px padding, 14px font
- Medium: 16px padding, 16px font
- Large: 20px padding, 18px font

### Card States
- Default
- Hover
- Active
- Disabled
- Completed (missions)
- Loading

---

## 🎨 Figma Organization

### Pages
1. **Design System** - All tokens and components
2. **Consumer Screens** - Mobile app flows
3. **Admin Dashboard** - Desktop interface
4. **Prototypes** - Interactive flows

### Component Structure
```
📁 Design System
  ├── 🎨 Colors
  ├── 📝 Typography
  ├── 🧩 Components
  │   ├── Buttons
  │   ├── Cards
  │   ├── Navigation
  │   ├── Forms
  │   └── Feedback
  └── 📐 Layout

📁 Screens
  ├── 📱 Consumer
  │   ├── Home
  │   ├── Mission
  │   ├── Scan Flow
  │   ├── Game
  │   ├── Campaigns
  │   ├── Rewards
  │   └── Account
  └── 💼 Admin
      └── Dashboard
```

---

## 🔗 Interactive Flows

### Scan Flow
```
1. Scanning Screen
   ↓ (tap "Scan")
2. QR Scanned Success
   ↓ (tap "Login")
3. Reward Claimed
   ↓ (tap "View Wallet")
4. Home Screen

Alternative:
2b. QR Already Redeemed
   ↓ (tap "Try Another")
1. Scanning Screen
```

### Campaign Flow
```
1. Home → Campaign Carousel
   ↓ (tap campaign)
2. Campaign Detail
   ↓ (tap "Join Campaign")
3. Success Modal
   ↓ (close)
2. Campaign Detail (updated progress)
```

### Mission Flow
```
1. Mission Page
   ↓ (tap mission card)
2. Mission Detail Modal
   ↓ (complete action)
3. Success Animation
4. Mission Page (updated progress)
```

---

## 📱 PWA Specifications

### Viewport
```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0C0218">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
```

### Safe Areas
```css
padding-bottom: env(safe-area-inset-bottom);
padding-top: env(safe-area-inset-top);
```

---

## ✅ Implementation Checklist

### Design System Setup
- [ ] Create color styles with exact hex values
- [ ] Set up typography styles with all variants
- [ ] Create spacing/layout grid
- [ ] Build shadow styles
- [ ] Create gradient styles

### Component Creation
- [ ] Build all button variants
- [ ] Create wallet card components (4 types)
- [ ] Build mission card with progress
- [ ] Create campaign card
- [ ] Design bottom navigation
- [ ] Build admin sidebar
- [ ] Create form inputs
- [ ] Design badges and pills

### Screen Design
- [ ] Home screen with all sections
- [ ] Mission page with all categories
- [ ] Scan flow (4 states)
- [ ] Game/Spin & Win screen
- [ ] Campaign list and detail
- [ ] Rewards catalog
- [ ] Account/Profile
- [ ] Admin dashboard with charts

### Prototyping
- [ ] Link bottom navigation
- [ ] Create scan flow interactions
- [ ] Add modal transitions
- [ ] Link campaign flow
- [ ] Add hover states
- [ ] Create loading states

---

## 🎯 Key Design Principles

1. **Gaming Aesthetic**: Premium feel with purple gradients and glows
2. **Reward-First**: Large, prominent wallet cards
3. **Playful**: Rounded corners, bright colors, animations
4. **Mobile-First**: 390px frame, thumb-friendly
5. **Dark Theme**: #0C0218 background throughout
6. **Glass Effects**: Frosted glass cards with blur
7. **Yellow CTAs**: All primary actions use yellow gradient
8. **Single-Use Clarity**: Visual feedback for claimed/used states

---

## 📸 Reference Screenshots

Use the live prototype at localhost for pixel-perfect reference:
- Color picking from actual gradients
- Spacing measurements
- Shadow intensity
- Animation timing
- Interaction behavior

---

This design system provides everything needed to recreate the DaboRewards experience in Figma with pixel-perfect accuracy and complete interaction design.
