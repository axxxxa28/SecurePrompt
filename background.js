/**
 * SecurePrompt — Background Service Worker
 * Manages extension badge, storage, user identity, threat logging, and message passing.
 */

// Generate a UUID for user identity
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

// Initialize default settings on install
chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(null);

  // Generate user identity if not present
  if (!existing.userId) {
    await chrome.storage.local.set({
      userId: generateUUID(),
      userName: 'User ' + Math.floor(Math.random() * 9000 + 1000),
      userCreatedAt: new Date().toISOString()
    });
  }

  const defaults = {
    enabled: true,
    autoRedact: false,
    stats: {
      totalDetected: 0,
      totalRedacted: 0,
      totalBlocked: 0,
      sessionsProtected: 0,
      todayDetected: 0,
      todayDate: new Date().toDateString()
    },
    enabledTypes: null, // null = all types enabled
    threatLog: []       // Array of threat event objects
  };

  if (!existing.enabled && existing.enabled !== false) {
    await chrome.storage.local.set(defaults);
  }

  // Ensure threatLog exists for existing installs
  if (!existing.threatLog) {
    await chrome.storage.local.set({ threatLog: [] });
  }

  // Set initial badge
  chrome.action.setBadgeBackgroundColor({ color: '#22c55e' });
  chrome.action.setBadgeText({ text: '' });
});

// Handle messages from content scripts and popup/admin
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'PII_DETECTED':
      handlePIIDetected(message, sender.tab);
      break;

    case 'PII_REDACTED':
      handlePIIRedacted(message);
      break;

    case 'PII_BLOCKED':
      handlePIIBlocked(message);
      break;

    case 'GET_SETTINGS':
      chrome.storage.local.get(null).then(sendResponse);
      return true; // async

    case 'UPDATE_SETTINGS':
      chrome.storage.local.set(message.settings).then(() => sendResponse({ ok: true }));
      return true;

    case 'GET_STATS':
      chrome.storage.local.get('stats').then(sendResponse);
      return true;

    case 'RESET_STATS':
      const freshStats = {
        totalDetected: 0,
        totalRedacted: 0,
        totalBlocked: 0,
        sessionsProtected: 0,
        todayDetected: 0,
        todayDate: new Date().toDateString()
      };
      chrome.storage.local.set({ stats: freshStats }).then(() => sendResponse({ ok: true }));
      return true;

    // ── User Identity ──
    case 'GET_USER_PROFILE':
      chrome.storage.local.get(['userId', 'userName', 'userCreatedAt']).then(sendResponse);
      return true;

    case 'SET_USER_NAME':
      chrome.storage.local.set({ userName: message.userName }).then(() => sendResponse({ ok: true }));
      return true;

    // ── Threat Log ──
    case 'GET_THREAT_LOG':
      chrome.storage.local.get('threatLog').then(sendResponse);
      return true;

    case 'CLEAR_THREAT_LOG':
      chrome.storage.local.set({ threatLog: [] }).then(() => sendResponse({ ok: true }));
      return true;

    // ── Export/Import for Admin ──
    case 'EXPORT_USER_DATA':
      handleExportData().then(sendResponse);
      return true;

    case 'IMPORT_USER_DATA':
      handleImportData(message.data).then(sendResponse);
      return true;

    // ── Admin: Get all users (aggregated from imports + local) ──
    case 'GET_ALL_USERS':
      chrome.storage.local.get(['adminUserRegistry', 'userId', 'userName', 'userCreatedAt', 'stats', 'threatLog']).then(data => {
        const registry = data.adminUserRegistry || {};
        // Ensure current user is in registry
        if (data.userId) {
          registry[data.userId] = {
            userId: data.userId,
            userName: data.userName || 'Unknown',
            userCreatedAt: data.userCreatedAt || new Date().toISOString(),
            stats: data.stats || {},
            threatLog: data.threatLog || []
          };
        }
        sendResponse({ users: registry });
      });
      return true;

    case 'SAVE_DEMO_DATA':
      chrome.storage.local.set({ adminUserRegistry: message.registry }).then(() => sendResponse({ ok: true }));
      return true;

    case 'OCR_IMAGE':
      handleOCRRequest(message, sendResponse);
      return true;
  }
});

// ── Threat Event Logger ──
async function logThreatEvent(eventType, details = {}) {
  const { threatLog = [], userId, userName } = await chrome.storage.local.get(['threatLog', 'userId', 'userName']);
  
  const event = {
    id: generateUUID(),
    timestamp: new Date().toISOString(),
    userId: userId || 'unknown',
    userName: userName || 'Unknown',
    eventType,       // 'detected', 'redacted', 'blocked'
    platform: details.platform || 'unknown',
    count: details.count || 1,
    piiTypes: details.piiTypes || [],
    severity: details.severity || 'medium'
  };
  
  threatLog.push(event);
  
  // Keep last 500 events to avoid storage bloat
  if (threatLog.length > 500) {
    threatLog.splice(0, threatLog.length - 500);
  }
  
  await chrome.storage.local.set({ threatLog });
}

// ── Export user data as JSON ──
async function handleExportData() {
  const data = await chrome.storage.local.get(['userId', 'userName', 'userCreatedAt', 'stats', 'threatLog']);
  return {
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    userId: data.userId,
    userName: data.userName,
    userCreatedAt: data.userCreatedAt,
    stats: data.stats || {},
    threatLog: data.threatLog || []
  };
}

// ── Import user data from JSON ──
async function handleImportData(importedData) {
  if (!importedData || !importedData.userId) {
    return { ok: false, error: 'Invalid data format' };
  }
  
  const { adminUserRegistry = {} } = await chrome.storage.local.get('adminUserRegistry');
  
  // Add/update user in the registry
  adminUserRegistry[importedData.userId] = {
    userId: importedData.userId,
    userName: importedData.userName || 'Imported User',
    userCreatedAt: importedData.userCreatedAt || new Date().toISOString(),
    stats: importedData.stats || {},
    threatLog: importedData.threatLog || []
  };
  
  await chrome.storage.local.set({ adminUserRegistry });
  return { ok: true, userName: importedData.userName };
}

let creatingOffscreen;
async function setupOffscreenDocument(path) {
  const offscreenUrl = chrome.runtime.getURL(path);
  
  if (chrome.runtime.getContexts) {
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl]
    });
    if (existingContexts.length > 0) return;
  }

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  
  creatingOffscreen = chrome.offscreen.createDocument({
    url: path,
    reasons: ['DOM_PARSER'],
    justification: 'Run Tesseract.js OCR offline without violating host page CSP',
  });
  
  await creatingOffscreen;
  creatingOffscreen = null;
}

async function handleOCRRequest(message, sendResponse) {
  try {
    await setupOffscreenDocument('offscreen.html');
    const result = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'OCR_IMAGE',
      dataUrl: message.dataUrl
    });
    sendResponse(result);
  } catch (err) {
    console.error('[SecurePrompt Background] OCR Setup Error:', err);
    sendResponse({ error: err.toString() });
  }
}

async function handlePIIDetected(message, tab) {
  const { stats = {} } = await chrome.storage.local.get('stats');

  // Reset daily counter if new day
  if (stats.todayDate !== new Date().toDateString()) {
    stats.todayDetected = 0;
    stats.todayDate = new Date().toDateString();
  }

  const count = message.count || 1;
  stats.totalDetected = (stats.totalDetected || 0) + count;
  stats.todayDetected = (stats.todayDetected || 0) + count;

  await chrome.storage.local.set({ stats });

  // Log threat event
  await logThreatEvent('detected', {
    platform: message.platform || 'unknown',
    count,
    severity: count >= 5 ? 'critical' : count >= 3 ? 'high' : 'medium'
  });

  // Update badge
  if (tab?.id) {
    chrome.action.setBadgeBackgroundColor({ color: '#ef4444', tabId: tab.id });
    chrome.action.setBadgeText({ text: String(stats.todayDetected), tabId: tab.id });
  }
}

async function handlePIIRedacted(message) {
  const { stats = {} } = await chrome.storage.local.get('stats');
  stats.totalRedacted = (stats.totalRedacted || 0) + (message.count || 1);
  await chrome.storage.local.set({ stats });

  // Log threat event
  await logThreatEvent('redacted', {
    count: message.count || 1,
    severity: 'low'
  });
}

async function handlePIIBlocked(message) {
  const { stats = {} } = await chrome.storage.local.get('stats');
  stats.totalBlocked = (stats.totalBlocked || 0) + 1;
  await chrome.storage.local.set({ stats });

  // Log threat event
  await logThreatEvent('blocked', {
    count: 1,
    severity: 'high'
  });
}
