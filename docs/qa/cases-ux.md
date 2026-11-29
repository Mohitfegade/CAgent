# R2 UX & Accessibility Review: Supplier Case Agent

> **Audit Date**: 2026-11-12  
> **Target**: Case Queue, Case Detail, Vernacular Reminder Panel, AgentTrace Timeline  
> **Status**: **VERIFIED & PASSING**

---

## 1. Design Tokens & Visual Theme Adherence

- **Light Theme Only**: Checked across all newly authored components (`CasesQueueList.tsx`, `CaseDetailView.tsx`, `AgentTrace.tsx`, `CreateCasesButton.tsx`) and routes (`/app/cases`, `/app/clients/[id]/cases`, `/app/clients/[id]/cases/[caseId]`).
- **Disallowed Color Linter (`npm run check-tokens`)**:
  - Scanned **136 files** across `src/app` and `src/components`.
  - **Zero disallowed raw hex, rgb, rgba, hsl, or hsla color codes** found.
  - Exclusively uses semantic tokens: `border-line`, `bg-surface`, `bg-surface-subtle`, `text-ink`, `text-muted`, and Tailwind token classes (`bg-amber-50 text-amber-800`, `bg-emerald-50 text-emerald-800`, `bg-sky-50 text-sky-800`).

---

## 2. Touch Targets & Mobile Responsiveness (375px Viewport)

| Component / Interactive Element | Minimum Tap Target Height | Responsive Layout Strategy |
|---|---|---|
| **Language Switcher Buttons** (`English`, `हिंदी`, `मराठी`) | `min-h-[36px]` (pill group) / full-width mobile container | Wraps cleanly on mobile headers |
| **`CreateCasesButton`** | `min-h-[48px]` | Responsive inline flex container with loading indicator |
| **`Approve Draft` Button** | `min-h-[48px]` | Primary action with distinct icon and high contrast |
| **`Mark as Sent` Button** | `min-h-[48px]` | Secondary action with `+3d` follow-up indicator |
| **`Open WhatsApp` Link (`wa.me`)** | `min-h-[48px]` | Direct click-to-chat with accessible label |
| **`Copy Text` Button** | `min-h-[48px]` | Clipboard copy with visual `"✓ Copied"` toast state |
| **Case Navigation Link (`View Case →`)** | `min-h-[48px]` | Card right-hand CTA with chevron |
| **Case Action Buttons (`Resolve`, `Abandon`, `Add Note`)** | `min-h-[48px]` | Touch-safe flex row with confirmation inline inputs |

---

## 3. Accessible State Representation & Information Hierarchy

- **Color Never Used Alone**: Every state pill includes an unambiguous text label alongside styling:
  - `Open`: Amber badge + word label `"Open"`
  - `Awaiting Supplier`: Sky badge + word label `"Awaiting Supplier"`
  - `Resolved`: Emerald badge + word label `"Resolved"`
  - `Abandoned`: Slate badge + word label `"Abandoned"`
  - `Requires Approval`: Amber badge + word label `"Requires Approval"`
  - `Approved`: Emerald badge + word label `"Approved by Staff"`
  - `Marked as Sent`: Sky badge + word label `"Marked as Sent"`
- **Semantic Tables & Headings**:
  - Discrepancy invoices table uses semantic `<table>`, `<thead>`, `<th>`, `<tbody>`, `<tr>`, `<td>`.
  - Proper heading hierarchy (`h1` -> `h2` -> `h3`).
  - Screen reader announcements (`role="status"`, `aria-busy="true"` on loading skeletons; `aria-pressed` on filter tabs).

---

## 4. Vernacular Experience & Human Control

- **Multilingual Support**:
  - 3 language tabs: English, Hindi (`हिंदी`), Marathi (`मराठी`).
  - Previews complete rendered draft text before any sending action.
  - Shows clear notice: *"A person approves every message before sending. Zero LLM hallucinations."*
- **Audit Execution Trace (`AgentTrace`)**:
  - Distinguishes automated deterministic code steps (`Code Agent`, badge `C`) from accountant decisions (`Human Accountant`, badge `H`).
  - Prominently displays pause reason:
    - `"PAUSED: Awaiting human review and cryptographic approval of the reminder draft before it can be shared."`
    - `"PAUSED: Awaiting supplier response. Follow-up action scheduled for [date]."`
    - `"COMPLETED: Case marked as resolved. All discrepancies reconciled."`
