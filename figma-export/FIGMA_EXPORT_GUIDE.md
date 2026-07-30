# DaboRewards Figma Export Guide

## 🎯 Quick Start

This document explains how to recreate the complete DaboRewards design system in Figma from the interactive prototype.

---

## 📋 Step-by-Step Figma Setup

### 1. Create New Figma File

Create a new file with 3 pages:
1. **🎨 Design System**
2. **📱 Consumer App**
3. **💼 Admin Dashboard**

---

### 2. Design System Page Setup

#### A. Create Color Styles

**Local Styles to Create:**

```
Foundations/Purple/Primary         → #9A4EF9
Foundations/Purple/Dark            → #6B2CC7
Foundations/Yellow/Primary         → #FEBF46
Foundations/Yellow/Dark            → #F59E0B
Foundations/Blue/Primary           → #52B4F7
Foundations/Blue/Dark              → #2563EB
Foundations/Rose/Primary           → #FC6868
Foundations/Rose/Dark              → #DC2626

Foundations/Dark/Background        → #0C0218
Foundations/Dark/Surface           → rgba(26, 15, 46, 1) = #1A0F2E
Foundations/White                  → #FFFFFF

Semantic/Surface/Card              → rgba(255, 255, 255, 0.05)
Semantic/Border/Default            → rgba(255, 255, 255, 0.1)
Semantic/Text/Primary              → #FFFFFF
Semantic/Text/Secondary            → rgba(255, 255, 255, 0.6)
Semantic/Text/Tertiary             → rgba(255, 255, 255, 0.4)

Semantic/Success                   → #4ADE80
Semantic/Error                     → #FC6868
Semantic/Warning                   → #FEBF46
```

**Gradient Styles:**

Create these as styles (Figma doesn't support gradient styles in free version, so document them):

```
Purple Gradient:
  Type: Linear
  Angle: 135°
  Stops: #9A4EF9 (0%) → #6B2CC7 (100%)

Yellow Gradient:
  Type: Linear
  Angle: 135°
  Stops: #FEBF46 (0%) → #F59E0B (100%)

Blue Gradient:
  Type: Linear
  Angle: 135°
  Stops: #52B4F7 (0%) → #2563EB (100%)

Rose Gradient:
  Type: Linear
  Angle: 135°
  Stops: #FC6868 (0%) → #DC2626 (100%)
```

---

#### B. Create Text Styles

**Typography Styles:**

```
Display/H1
  Font: SF Pro / System
  Size: 32px
  Weight: Bold (700)
  Line Height: 120%
  Letter Spacing: 0

Heading/H2
  Font: SF Pro / System
  Size: 24px
  Weight: Bold (700)
  Line Height: 130%
  Letter Spacing: 0

Heading/H3
  Font: SF Pro / System
  Size: 20px
  Weight: Bold (700)
  Line Height: 140%
  Letter Spacing: 0

Title/H4
  Font: SF Pro / System
  Size: 18px
  Weight: Semibold (600)
  Line Height: 140%
  Letter Spacing: 0

Body/Large
  Font: SF Pro / System
  Size: 16px
  Weight: Regular (400)
  Line Height: 150%
  Letter Spacing: 0

Body/Default
  Font: SF Pro / System
  Size: 14px
  Weight: Regular (400)
  Line Height: 150%
  Letter Spacing: 0

Small/Caption
  Font: SF Pro / System
  Size: 12px
  Weight: Regular (400)
  Line Height: 150%
  Letter Spacing: 0

Button/Text
  Font: SF Pro / System
  Size: 16px
  Weight: Bold (700)
  Line Height: 100%
  Letter Spacing: 0
```

---

#### C. Create Effect Styles

**Shadow Effects:**

```
Card Shadow
  Type: Drop Shadow
  X: 0, Y: 8
  Blur: 32
  Color: #000000 at 30% opacity

Button Shadow Purple
  Type: Drop Shadow
  X: 0, Y: 4
  Blur: 16
  Color: #9A4EF9 at 30% opacity

Button Shadow Yellow
  Type: Drop Shadow
  X: 0, Y: 8
  Blur: 24
  Color: #FEBF46 at 40% opacity

Glass Blur
  Type: Layer Blur
  Blur: 12px
  (Note: Apply to elements with rgba(255,255,255,0.05) fill)
```

---

### 3. Component Creation

#### Component 1: Button/Primary

**Structure:**
```
Frame: Auto Layout Horizontal
Padding: 16px horizontal, 16px vertical
Border Radius: 9999px
Fill: Linear Gradient 135° (#FEBF46 → #F59E0B)
Effect: Button Shadow Yellow

Content:
  Text: "Button Text"
  Style: Button/Text
  Color: #0C0218
```

**Variants:**
- Size: Small (12px padding), Medium (16px padding), Large (20px padding)
- State: Default, Hover (brightness 110%), Pressed (scale 95%), Disabled (opacity 50%)

---

#### Component 2: Button/Secondary

**Structure:**
```
Frame: Auto Layout Horizontal
Padding: 16px horizontal, 16px vertical
Border Radius: 9999px
Fill: rgba(255, 255, 255, 0.1)
Stroke: 1px, rgba(255, 255, 255, 0.2)

Content:
  Text: "Button Text"
  Style: Button/Text
  Color: #FFFFFF
```

---

#### Component 3: Wallet Card

**Base Structure:**
```
Frame: 180px × 140px
Border Radius: 24px
Fill: Card color (varies by type)
Stroke: 1px, rgba(255, 255, 255, 0.1)
Effect: Card Shadow

Inner Elements:
  1. Glow (128px circle, gradient, blur 48px, opacity 20%)
  2. Icon Container (56px × 56px, rounded 12px, gradient)
  3. Icon (24px Lucide icon)
  4. Label Text (14px, rgba(255,255,255,0.6))
  5. Value Text (32px bold, #FFFFFF)
```

**Create 4 Variants:**

**Points:**
- Fill: rgba(254, 191, 70, 0.1)
- Glow: #FEBF46
- Icon BG: Yellow Gradient
- Icon: Coins

**Tokens:**
- Fill: rgba(154, 78, 249, 0.1)
- Glow: #9A4EF9
- Icon BG: Purple Gradient
- Icon: Zap

**Tickets:**
- Fill: rgba(252, 104, 104, 0.1)
- Glow: #FC6868
- Icon BG: Rose Gradient
- Icon: Ticket

**Stamps:**
- Fill: rgba(82, 180, 247, 0.1)
- Glow: #52B4F7
- Icon BG: Blue Gradient
- Icon: Stamp

---

#### Component 4: Mission Card

**Structure:**
```
Frame: 350px width, Auto height
Border Radius: 24px
Padding: 20px
Fill: rgba(255, 255, 255, 0.05)
Stroke: 1px, rgba(255, 255, 255, 0.1)
Effect: Card Shadow

Layout (Auto Layout Vertical, 16px gap):
  1. Header
     - Title (18px bold)
     - Completed Icon (optional, 24px green checkmark)
  2. Description (14px, rgba(255,255,255,0.6))
  3. Progress Section
     - Progress Numbers (14px, 0/10)
     - Progress Bar Container (height 8px, full width, rounded)
       - Background: rgba(255,255,255,0.1)
       - Fill: Purple Gradient (width based on progress %)
  4. Footer Row
     - Reward Badge (icon + text)
     - Time Remaining (14px, rgba(255,255,255,0.6))
```

**Variants:**
- State: Active, Completed (opacity 60%)
- Reward Type: Points, Tokens, Tickets

---

#### Component 5: Campaign Card

**Structure:**
```
Frame: 280px width, Auto height
Border Radius: 24px
Fill: rgba(255, 255, 255, 0.05)
Stroke: 1px, rgba(255, 255, 255, 0.1)
Effect: Card Shadow
Clip Content: Yes

Sections:
  1. Banner (160px height)
     - Background: Purple Gradient
     - Overlay: Linear gradient top to bottom (transparent → #0C0218)
     - Days Badge (top-right 12px)
       - Background: #FC6868
       - Text: "15d left"
       - Icon: Calendar
       - Padding: 6px 12px
       - Rounded: full

  2. Content (padding 20px)
     - Title (18px bold)
     - Prize Badge Row
       - Prize (yellow badge)
       - Ticket Req (purple badge)
     - Progress Text (optional)
```

---

#### Component 6: Bottom Navigation

**Structure:**
```
Frame: 390px width, Auto height (add safe area)
Fill: rgba(26, 15, 46, 0.95)
Effect: Layer Blur 12px
Stroke Top: 1px, rgba(255, 255, 255, 0.1)
Shadow: 0 -4px 24px rgba(0,0,0,0.3)

Layout: Auto Layout Horizontal, Space Between
Padding: 12px horizontal, 12px vertical

Items (5 total):
  1. Nav Item (Home)
  2. Nav Item (Mission)  
  3. SCAN BUTTON (special, see below)
  4. Nav Item (Rewards)
  5. Nav Item (Account)
```

**Nav Item:**
```
Auto Layout Vertical, 4px gap, Center aligned
Elements:
  - Icon (24px)
  - Label (12px)
  
Colors:
  - Inactive: rgba(255,255,255,0.5)
  - Active: #9A4EF9
```

**Scan Button (Center):**
```
Frame: 64px × 64px
Border Radius: full
Fill: Yellow Gradient (top to bottom)
Shadow: 0 8px 24px rgba(254,191,70,0.4)
Position: Absolute, centered, -32px from top

Icon: QrCode (28px, #0C0218)
```

---

#### Component 7: Admin Sidebar

**Structure:**
```
Frame: 256px width, 100vh height
Fill: #1A0F2E
Stroke Right: 1px, rgba(255,255,255,0.1)
Shadow: 4px 0 24px rgba(0,0,0,0.3)

Sections:
  1. Logo (24px padding, border bottom)
     - Logo Icon (40px square, purple gradient)
     - Title (18px bold)
     - Subtitle (12px, rgba(255,255,255,0.4))
  
  2. Menu (16px padding, scroll)
     - Menu Items (10 total)
  
  3. User Card (16px padding, border top)
     - Avatar (40px circle, blue gradient)
     - Name (14px bold)
     - Email (12px, rgba(255,255,255,0.4))
```

**Menu Item:**
```
Auto Layout Horizontal, 12px gap
Padding: 12px 16px
Border Radius: 12px

Elements:
  - Icon (20px)
  - Label (14px medium)

States:
  - Inactive: rgba(255,255,255,0.6), hover rgba(255,255,255,0.05)
  - Active: Purple Gradient background, #FFFFFF text
```

---

### 4. Consumer App Screens

#### Frame Setup
```
Device: iPhone 14 Pro (390px × 844px)
Background: #0C0218
```

#### Screen 1: Home

**Layers (top to bottom):**
```
1. Gradient Hero (160px height)
   - Background: Radial gradient from top-right
   - Greeting Text (32px bold, top-left)
   - Subtitle (18px, rgba(255,255,255,0.6))

2. Wallet Section (24px padding)
   - 2×2 Grid, 12px gap
   - 4 Wallet Cards (Points, Tokens, Tickets, Stamps)

3. Campaign Carousel (24px padding)
   - Section Title
   - Horizontal Scroll
   - Campaign Cards

4. Sponsored Banner (24px padding)
   - Yellow gradient card
   - "SPONSORED" badge
   - Merchant info
   - CTA button

5. Nearby Merchants (24px padding)
   - Section Title
   - List of merchant cards

6. Referral Card (24px padding)
   - Blue accent card
   - Icon + text + button

7. Recent Activity (24px padding)
   - Section Title
   - Activity list items

8. Bottom Navigation (fixed)
   - Active: Home
```

---

#### Screen 2: Mission

**Layers:**
```
1. Header (24px padding, 48px top)
   - Title (32px bold)
   - Subtitle

2. Daily Check-in Card (24px padding)
   - 7-day grid
   - Check-in button

3. Games Section (24px padding)
   - Spin & Win card (purple accent)

4. Daily Missions (24px padding)
   - Section title
   - Mission cards (2-3)

5. Weekly Missions (24px padding)
   - Section title
   - Mission cards (2-3)

6. Campaign Missions (24px padding)
   - Section title
   - Mission card

7. Referral Missions (24px padding)
   - Section title
   - Mission cards

8. Bottom Navigation (fixed)
   - Active: Mission
```

---

#### Screen 3: Scan Flow (4 States)

**State A: Scanning**
```
1. Header
   - Back button
   - "Scan QR Code" title
   - Instructions

2. Scanner Frame (centered)
   - 320px square
   - 4px purple border
   - Scan line animation (yellow gradient)
   - Corner brackets (yellow)
   - QR icon placeholder

3. Action Buttons (bottom)
   - Demo buttons
```

**State B: Success / Login Required**
```
1. Success Icon (centered, animated bounce)
   - 96px green circle
   - Checkmark icon

2. Title + Subtitle
   - "QR Scanned Successfully!"
   - QR code reference

3. Reward Preview Card
   - Token reward row
   - Stamp reward row

4. Warning Banner
   - Yellow accent
   - "Login required" message
   - Single-use explanation

5. Action Buttons
   - Login (yellow gradient)
   - Register (ghost)
```

**State C: Claimed**
```
1. Success Icon (purple, animated)
   - Confetti particles

2. "Reward Claimed!" title

3. Reward Summary Card
   - Token display
   - Stamp display

4. Success Banner (green)
   - Global single-use confirmation

5. Action Buttons
   - View Wallet
   - Scan Another
```

**State D: Already Redeemed**
```
1. Error Icon (animated shake)
   - Red circle
   - X icon

2. "Already Redeemed" title

3. Empty State Card
   - QR icon (low opacity)
   - Single-use explanation

4. Action Buttons
   - Scan Another
   - Back to Home
```

---

#### Screen 4: Game (Spin & Win)

**Layers:**
```
1. Header
   - Title
   - Spins remaining counter

2. Wheel Container (centered)
   - 360px diameter
   - Conic gradient segments
   - Prize labels (8 sections)
   - Center button (96px, purple)
   - Pointer (top, yellow triangle)

3. Result Modal (conditional)
   - Success animation
   - Prize display
   - Confetti

4. Spin Button (bottom)
   - Yellow gradient
   - "SPIN (1 Token)"

5. History Card
   - Recent wins list
```

---

#### Screen 5: Campaigns

**Layers:**
```
1. Header
   - Title
   - Subtitle

2. Active Campaigns
   - Section title
   - Campaign cards (3-4)

3. Coming Soon
   - Section title
   - Locked campaign previews

4. Bottom Navigation
   - Active: none (full screen)
```

---

#### Screen 6: Campaign Detail

**Layers:**
```
1. Header
   - Back button

2. Campaign Banner
   - 192px height
   - Gradient background
   - Days remaining badge

3. Prize Pool Card
   - Yellow accent
   - Trophy icon
   - Prize amount
   - Consolation prizes text

4. Entry Requirement Card
   - Ticket requirement
   - User's ticket count

5. Participants Card
   - Total count
   - Trending indicator

6. Progress Path
   - 5 steps
   - Checkmarks for completed
   - Progress bars

7. Rules Card
   - Bullet list

8. Join Button (fixed bottom)
   - Yellow gradient
   - "Enter Campaign (1 Ticket)"
```

---

#### Screen 7: Rewards

**Layers:**
```
1. Header
   - Title
   - Subtitle

2. Wallet View
   - Large Points card
   - Grid of other wallet cards

3. Points Activity Card
   - Transaction list

4. Reward Catalog
   - 2-column grid
   - Reward cards (with locked state)

5. Bottom Navigation
   - Active: Rewards
```

---

#### Screen 8: Account

**Layers:**
```
1. Header
   - Title
   - Subtitle

2. Profile Card
   - Avatar (80px circle)
   - Name
   - Email
   - "Gold Member" badge

3. Balances Grid
   - 2×2 cards
   - All wallet balances

4. Menu Items Card
   - History
   - Invite Friends (with badge)
   - Language
   - Terms

5. Stats Grid
   - 3 columns
   - QR Scans, Missions, Referrals

6. Logout Button
   - Red accent
   - Ghost style

7. Bottom Navigation
   - Active: Account
```

---

### 5. Admin Dashboard Screens

#### Frame Setup
```
Device: Desktop (1440px × 900px)
Background: #0C0218
```

#### Screen: Dashboard

**Layout:**
```
Sidebar: 256px (fixed left)
Content Area: Remaining width, 32px padding

Content Sections:
  1. Header
     - "Dashboard" title
     - Subtitle

  2. Stats Grid (4 columns)
     - Total Scans
     - Active Users
     - Points Issued
     - Token Usage
     
     Each stat card:
     - Icon (48px, colored background)
     - Label
     - Value (32px bold)
     - Change % with trend arrow

  3. Charts Row 1 (2 columns)
     - Weekly Scan Activity (Bar chart)
     - Location Distribution (Pie chart)

  4. Charts Row 2 (2 columns)
     - Campaign Performance (Horizontal bar)
     - Top Merchants (List with rankings)

  5. Mission Stats Row (4 columns)
     - Daily Missions progress
     - Weekly Missions progress
     - Campaign Missions progress
     - Referral Missions progress
```

---

### 6. Prototyping & Interactions

#### A. Navigation Flows

**Bottom Nav Links:**
```
Home → / (Home screen)
Mission → /mission (Mission screen)
Scan → /scan (Scan Flow State A)
Rewards → /rewards (Rewards screen)
Account → /account (Account screen)
```

**Create Hotspots:**
- Each bottom nav icon
- Campaign cards → Campaign Detail
- Scan buttons → Next scan flow state
- Back buttons → Previous screen
- CTA buttons → Relevant actions

---

#### B. Scan Flow Prototype

**Flow Path:**
```
Screen 1 (Scanning)
  ↓ [Tap "Simulate Valid QR"]
Screen 2 (Success/Login Required)
  ↓ [Tap "Login to Claim"]
Screen 3 (Claimed)
  ↓ [Tap "View My Wallet"]
Home Screen (Rewards tab)

Alternative Path:
Screen 1 (Scanning)
  ↓ [Tap "Simulate Used QR"]
Screen 4 (Already Redeemed)
  ↓ [Tap "Scan Another"]
Screen 1 (Scanning)
```

**Transitions:**
- Navigate: Instant (or Dissolve 200ms)
- Modals: Scale from 0.95 + Fade
- State Changes: Smart Animate

---

#### C. Interaction States

**Buttons:**
```
Default → Hover (on desktop)
  Change: Brightness 110%

Default → Pressed
  Change: Scale 95%
  Transition: 100ms ease-out
```

**Cards:**
```
Default → Hover
  Change: Scale 102%
  Transition: 200ms ease-out
```

**Navigation Items:**
```
Inactive → Active
  Change: Color (gray → purple)
  Change: Icon fill
```

---

#### D. Animations (Prototyping)

While Figma has limited animation support, document these for developers:

**Scan Line:**
- Loop continuously
- Vertical position 0% → 100% → 0%
- Duration: 2 seconds
- Easing: ease-in-out

**Success Bounce:**
- Trigger: On screen enter
- Scale 0 → 1.1 → 1
- Duration: 600ms
- Easing: Spring

**Confetti:**
- Trigger: On reward claimed
- Particles move outward
- Fade out
- Duration: 1 second

**Wheel Spin:**
- Trigger: On button click
- Rotate 0° → 1800° (5 full rotations)
- Duration: 3 seconds
- Easing: ease-out

---

### 7. Component States Documentation

Create a separate frame showing all component states:

**Button States Frame:**
```
Primary Button:
  - Default
  - Hover
  - Pressed
  - Disabled

Secondary Button:
  - Default
  - Hover
  - Pressed
  - Disabled
```

**Card States Frame:**
```
Wallet Card:
  - Points
  - Tokens
  - Tickets
  - Stamps

Mission Card:
  - Active
  - Completed
  
Campaign Card:
  - Active
  - Locked
```

**Input States Frame:**
```
Input Field:
  - Empty (placeholder)
  - Filled
  - Focused
  - Error
  - Disabled
```

---

### 8. Export Settings

#### For Development Handoff

**Asset Exports:**
```
Icons: SVG, 1x
Images: PNG, 2x and 3x
Gradients: CSS export from Figma

Settings:
- SVG: Outline stroke
- PNG: Transparent background
- Naming: kebab-case
```

**Design Tokens Export:**

Use Figma's Inspect panel or export to JSON:
```json
{
  "colors": {
    "purple": {
      "primary": "#9A4EF9",
      "dark": "#6B2CC7"
    }
  },
  "spacing": {
    "xs": "4px",
    "sm": "8px",
    "md": "12px"
  }
}
```

---

### 9. Collaboration Setup

**Team Library:**
- Publish components as library
- Enable versioning
- Create component changelog

**Documentation:**
- Add descriptions to each component
- Document variants and props
- Link to live prototype

**Naming Convention:**
```
Components: PascalCase (WalletCard, BottomNav)
Variants: lowercase (active, disabled, points)
Screens: Title Case (Home, Mission Page)
```

---

### 10. Maintenance

**Regular Updates:**
- Sync design tokens with code
- Update components based on user feedback
- Version control for major changes
- Test prototype flows quarterly

**Accessibility:**
- Minimum contrast ratio: 4.5:1 (text)
- Touch targets: 44px minimum
- Focus indicators: 2px purple outline
- Color not sole indicator (use icons too)

---

## ✅ Final Checklist

### Design System
- [ ] All color styles created (20+ colors)
- [ ] All text styles created (8 variants)
- [ ] All shadow effects created (3 types)
- [ ] Gradients documented
- [ ] Spacing/layout grid set up

### Components
- [ ] 2 button variants with states
- [ ] 4 wallet card types
- [ ] Mission card with variants
- [ ] Campaign card
- [ ] Bottom navigation
- [ ] Admin sidebar
- [ ] Progress bar
- [ ] Badges (3 types)
- [ ] Input field with states
- [ ] Modal/dialog

### Screens
- [ ] Home (consumer)
- [ ] Mission (consumer)
- [ ] Scan Flow (4 states)
- [ ] Game/Spin & Win
- [ ] Campaigns list
- [ ] Campaign detail
- [ ] Rewards
- [ ] Account
- [ ] Admin Dashboard

### Prototype
- [ ] Bottom nav links
- [ ] Scan flow connected
- [ ] Campaign flow connected
- [ ] Modal transitions
- [ ] Hover states (desktop)
- [ ] All buttons linked

### Documentation
- [ ] Component descriptions
- [ ] Usage guidelines
- [ ] Interaction specs
- [ ] Animation specs
- [ ] Export settings
- [ ] Dev handoff notes

---

## 🚀 Usage

1. **Designers**: Use as reference to build in Figma
2. **Developers**: Reference for implementation specs
3. **Product**: Use prototype for user testing
4. **Stakeholders**: Review interactive flows

---

## 📞 Support

For questions or clarifications on the design system:
- Reference: `DESIGN_SYSTEM.md`
- Live Prototype: Run the development server
- Component Library: Available in Figma file

---

This guide ensures pixel-perfect recreation of the DaboRewards experience in Figma with complete design system, interactive prototypes, and developer handoff materials.
