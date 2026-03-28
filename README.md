# 🛡️ SecurePrompt — On-Device DLP for AI Chatbots

> **Protect sensitive data before it reaches AI.** SecurePrompt is a Chrome extension that intercepts PII, API keys, credit cards, and more in real-time on ChatGPT, Claude, and Gemini — with a multi-user **Admin Dashboard** for enterprise threat monitoring. 100% on-device. Zero data collected.

---

## 🚀 Features

### 🔍 Real-Time PII Detection
- Scans text input **before** it's sent to AI chatbots
- Detects **20+ PII types**: Aadhaar, PAN Card, Credit Cards, SSN, Emails, Phone Numbers, API Keys, Passwords, JWTs, Private Keys, and more
- **Live Risk Gauge** — a speedometer-style indicator shows threat level as you type

### 📎 File Upload Scanning
- Intercepts file uploads (drag-drop, paste, file picker)
- Scans PDFs (text + OCR for scanned documents), Word docs, text files, and images
- **Face detection** in images with redaction support
- Redacts PII directly inside files before upload

### 🛡️ Smart Redaction
- **Auto-Redact Mode** — silently redacts all PII without user interaction
- **Manual Mode** — shows a warning modal with checkboxes to selectively redact individual items
- **Send Anyway** — double-confirmation if user chooses to send unredacted data

### 📊 Admin Dashboard (Multi-User)
- **Chrome Profile = User** — natural multi-user isolation, no server needed
- **Risk Scoring** — algorithmic per-user threat ranking (Low → Medium → High → Critical)
- **User Registry** — sortable table showing all users with threat counts and risk levels
- **PII Type Breakdown** — bar charts showing which data types each user leaks most
- **Threat Timeline** — chronological feed of all security events across users
- **Export/Import** — share user data between Chrome profiles via JSON
- **Demo Data Generator** — one-click button creates 6 simulated users for demos

---

## 🖥️ Supported Platforms

| Platform | Status |
|----------|--------|
| [ChatGPT](https://chatgpt.com) | ✅ Fully supported |
| [Claude](https://claude.ai) | ✅ Fully supported |
| [Gemini](https://gemini.google.com) | ✅ Fully supported |

---

## 📦 Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/SecurePromptExtension.git
   ```

2. **Load in Chrome**
   - Open `chrome://extensions/`
   - Enable **Developer mode** (top right toggle)
   - Click **Load unpacked**
   - Select the `SecurePromptExtension-main` folder

3. **Done!** The extension icon appears in your toolbar. Visit ChatGPT, Claude, or Gemini to start.

---

## 🎯 How It Works

```
User types in ChatGPT                    content.js intercepts
"My Aadhaar is 2345 6789 0123"    →     PII Detector scans input
                                          │
                                          ▼
                                   ┌──────────────────┐
                                   │  PII Found!       │
                                   │  Show Modal:       │
                                   │  Redact / Send /   │
                                   │  Cancel             │
                                   └───────┬──────────┘
                                           │
                              ┌────────────┼────────────┐
                              ▼            ▼            ▼
                          [REDACT]     [SEND]      [CANCEL]
                        Replace PII   Log event    Block send
                        with tokens   as threat    
                              │            │            │
                              ▼            ▼            ▼
                         background.js logs event to threatLog[]
                              │
                              ▼
                      Admin Dashboard displays
                      risk scores & analytics
```

---

## 📊 Admin Dashboard

The admin dashboard provides enterprise-level visibility into data leak risks across users.

### Opening the Admin Panel
1. Click the SecurePrompt extension icon
2. Click **🔐 Admin Panel** in the popup footer
3. The dashboard opens in a full browser tab

### Multi-User Architecture (No Server!)

Each **Chrome Profile** has its own isolated `chrome.storage.local`. This means:
- Every Chrome profile = a separate user with their own threat logs
- No server, no database, no cloud — 100% local
- Admins aggregate data via **Export/Import** (JSON files)

### Risk Scoring Algorithm

| Factor | Score Impact |
|--------|-------------|
| PII items detected | +2 per item (max 40) |
| User overrode warning & sent anyway | +8 per override |
| High redaction ratio | Up to -15 (reduces risk) |
| Events in last 24 hours | +3 per recent event |
| Critical severity events (Aadhaar, credit cards, keys) | +5 per event |

**Risk Levels**: 🟢 Low (0-24) → 🟡 Medium (25-49) → 🔴 High (50-74) → ⚠️ Critical (75-100)

### Demo Mode
Click **⚡ Generate Demo Data** to instantly populate 6 simulated users with realistic threat data for demonstrations.

---

## 🔒 PII Types Detected

| Category | Types |
|----------|-------|
| **Identity** | Aadhaar Number, PAN Card, SSN, Person Name, Date of Birth |
| **Financial** | Credit Card Number (Luhn validated) |
| **Contact** | Email, Phone (US + International), Physical Address |
| **Secrets** | AWS Keys, GitHub Tokens, Google API Keys, Stripe Keys, Generic API Keys |
| **Credentials** | Passwords, Private Keys (RSA/EC/PGP), JWTs, Bearer Tokens |
| **Infrastructure** | IP Addresses, Database Connection Strings |

---

## 🏗️ Architecture

```
SecurePromptExtension/
├── manifest.json          # Manifest V3 configuration
├── background.js          # Service worker: user identity, threat logging, messaging
├── content.js             # Content script: intercepts input/send/paste/drop events
├── pii-detector.js        # Regex-based PII detection engine (20+ patterns)
├── file-scanner.js        # PDF/DOCX/image file scanning with OCR
├── modal.js               # Warning modal with redaction toggles
├── modal.css              # Modal styles
├── page-intercept.js      # Main-world script: patches fetch/XHR for upload interception
├── popup.html/js/css      # Extension popup: settings, stats, user identity
├── admin.html/js/css      # Admin dashboard: user registry, risk analysis, timelines
├── offscreen.html/js      # Offscreen document for Tesseract.js OCR
├── icons/                 # Extension icons (SVG)
└── libs/                  # Vendored libraries
    ├── pdf.min.mjs        # PDF.js for PDF parsing
    ├── pdf-lib.min.js     # PDF-lib for PDF redaction
    ├── jszip.min.js       # JSZip for DOCX parsing
    ├── tesseract/         # Tesseract.js for OCR (offline)
    └── tracking/          # tracking.js for face detection
```

### Key Design Decisions

- **Manifest V3** — Latest Chrome extension standard with service workers
- **No external API calls** — All detection runs on-device via regex + heuristics
- **No npm/build step** — Pure vanilla JS, load unpacked and go
- **Offscreen document** — Runs Tesseract OCR without violating host page CSP
- **Chrome Profile isolation** — Multi-user without a server

---

## 🧪 Testing

### Quick Test
1. Open [ChatGPT](https://chatgpt.com)
2. Type: `My Aadhaar number is 2345 6789 0123 and PAN is ABCDE1234F`
3. Press Enter → SecurePrompt modal appears with detected items
4. Choose **Redact & Send** → PII is replaced with `[REDACTED:AADHAAR]` tokens

### Admin Dashboard Test
1. Open the popup → Click **🔐 Admin Panel**
2. Click **⚡ Generate Demo Data**
3. Click any user row → View their risk breakdown
4. Click **📤 Export Data** in popup → JSON file downloads
5. Click **📥 Import Data** in admin → Upload the JSON

---

## 🔐 Privacy & Compliance

- **100% on-device** — No data leaves your browser. Ever.
- **No telemetry** — Zero analytics, tracking, or external requests
- **DPDP Act aligned** — Compliant with India's Digital Personal Data Protection Act
- **Open source** — Fully auditable codebase

---

## 🛠️ Tech Stack

| Component | Technology |
|-----------|------------|
| Runtime | Chrome Extension Manifest V3 |
| Language | Vanilla JavaScript (ES2020+) |
| PII Detection | Custom regex engine with validation |
| PDF Parsing | PDF.js + PDF-lib |
| OCR | Tesseract.js (offline, on-device) |
| Face Detection | tracking.js |
| File Parsing | JSZip (DOCX/XLSX) |
| Storage | chrome.storage.local |
| Styling | Vanilla CSS with glassmorphism |

---

## 👥 Team

Built for hackathon demonstration of enterprise-grade, on-device Data Loss Prevention for the AI era.

---

## 📄 License

MIT License — Free to use, modify, and distribute.
