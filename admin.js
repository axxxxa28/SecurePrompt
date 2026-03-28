/**
 * SecurePrompt — Admin Dashboard Logic
 * Renders user table, risk analysis, PII charts, timelines, and demo data generation.
 */

document.addEventListener('DOMContentLoaded', async () => {
  // ── DOM Refs ──
  const totalUsersEl = document.getElementById('total-users');
  const totalThreatsEl = document.getElementById('total-threats');
  const highRiskCountEl = document.getElementById('high-risk-count');
  const totalRedactedEl = document.getElementById('total-redacted');
  const userTableBody = document.getElementById('user-table-body');
  const userCountBadge = document.getElementById('user-count-badge');
  const emptyState = document.getElementById('empty-state');
  const detailPanel = document.getElementById('detail-panel');
  const detailTitle = document.getElementById('detail-title');
  const detailStats = document.getElementById('detail-stats');
  const piiChart = document.getElementById('pii-chart');
  const detailTimeline = document.getElementById('detail-timeline');
  const closeDetail = document.getElementById('close-detail');
  const globalTimeline = document.getElementById('global-timeline');
  const timelineCount = document.getElementById('timeline-count');
  const timelineEmpty = document.getElementById('timeline-empty');
  const btnImport = document.getElementById('btn-import');
  const btnGenerateDemo = document.getElementById('btn-generate-demo');
  const importFileInput = document.getElementById('import-file-input');
  const toast = document.getElementById('toast');
  const userTable = document.getElementById('user-table');

  let allUsers = {};
  let selectedUserId = null;

  // ── Load data ──
  async function loadData() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_ALL_USERS' });
      allUsers = response?.users || {};
    } catch (e) {
      console.error('Failed to load data:', e);
      allUsers = {};
    }
    render();
  }

  // ── Risk Score Calculation ──
  function calculateUserRisk(user) {
    const log = user.threatLog || [];
    const stats = user.stats || {};
    
    let score = 0;
    
    // Base score from total detected PII
    const totalDetected = stats.totalDetected || 0;
    score += Math.min(40, totalDetected * 2);
    
    // Penalty for unredacted sends (blocked = user overrode and sent anyway)
    const totalBlocked = stats.totalBlocked || 0;
    score += totalBlocked * 8;
    
    // Bonus for redacting (reduces risk)
    const totalRedacted = stats.totalRedacted || 0;
    if (totalDetected > 0) {
      const redactRatio = totalRedacted / totalDetected;
      score -= Math.floor(redactRatio * 15);
    }
    
    // Recent activity amplifier
    const recentEvents = log.filter(e => {
      const age = Date.now() - new Date(e.timestamp).getTime();
      return age < 24 * 60 * 60 * 1000; // last 24h
    });
    score += recentEvents.length * 3;
    
    // High-severity events
    const criticalEvents = log.filter(e => e.severity === 'critical' || e.severity === 'high');
    score += criticalEvents.length * 5;
    
    return Math.max(0, Math.min(100, score));
  }

  function getRiskLevel(score) {
    if (score >= 75) return { level: 'critical', label: '⚠️ Critical', class: 'risk-critical' };
    if (score >= 50) return { level: 'high', label: '🔴 High', class: 'risk-high' };
    if (score >= 25) return { level: 'medium', label: '🟡 Medium', class: 'risk-medium' };
    return { level: 'low', label: '🟢 Low', class: 'risk-low' };
  }

  // ── Render ──
  function render() {
    const users = Object.values(allUsers);
    
    // Summary cards
    let totalThreats = 0;
    let totalRedacted = 0;
    let highRisk = 0;
    
    users.forEach(u => {
      totalThreats += (u.stats?.totalDetected || 0);
      totalRedacted += (u.stats?.totalRedacted || 0);
      const risk = calculateUserRisk(u);
      if (risk >= 50) highRisk++;
    });
    
    animateCounter(totalUsersEl, users.length);
    animateCounter(totalThreatsEl, totalThreats);
    animateCounter(highRiskCountEl, highRisk);
    animateCounter(totalRedactedEl, totalRedacted);
    
    // User table
    userCountBadge.textContent = `${users.length} user${users.length !== 1 ? 's' : ''}`;
    
    if (users.length === 0) {
      userTable.style.display = 'none';
      emptyState.style.display = 'block';
    } else {
      userTable.style.display = 'table';
      emptyState.style.display = 'none';
    }

    // Sort users by risk score descending
    const sorted = users.map(u => ({
      ...u,
      riskScore: calculateUserRisk(u),
      riskInfo: getRiskLevel(calculateUserRisk(u))
    })).sort((a, b) => b.riskScore - a.riskScore);

    userTableBody.innerHTML = sorted.map(u => {
      const lastEvent = (u.threatLog || []).sort((a, b) => 
        new Date(b.timestamp) - new Date(a.timestamp)
      )[0];
      const lastActive = lastEvent ? formatTimeAgo(lastEvent.timestamp) : 'Never';
      const avatarColor = getAvatarColor(u.userName || 'U');
      
      return `
        <tr data-userid="${u.userId}" class="${selectedUserId === u.userId ? 'selected' : ''}">
          <td>
            <div class="user-cell">
              <div class="user-cell-avatar" style="background: ${avatarColor}">${(u.userName || 'U')[0].toUpperCase()}</div>
              <div>
                <div class="user-cell-name">${escapeHtml(u.userName || 'Unknown')}</div>
                <div class="user-cell-id">${(u.userId || '').slice(0, 8)}…</div>
              </div>
            </div>
          </td>
          <td><span class="risk-badge ${u.riskInfo.class}">${u.riskInfo.label}</span></td>
          <td style="font-weight:600;color:#f59e0b">${u.stats?.totalDetected || 0}</td>
          <td style="font-weight:600;color:#ef4444">${u.stats?.totalBlocked || 0}</td>
          <td style="font-weight:600;color:#22c55e">${u.stats?.totalRedacted || 0}</td>
          <td style="color:#64748b;font-size:12px">${lastActive}</td>
        </tr>
      `;
    }).join('');

    // Bind row clicks
    userTableBody.querySelectorAll('tr').forEach(tr => {
      tr.addEventListener('click', () => {
        selectedUserId = tr.dataset.userid;
        showUserDetail(selectedUserId);
        render();
      });
    });

    // Global timeline
    renderGlobalTimeline(sorted);
  }

  // ── User Detail Panel ──
  function showUserDetail(userId) {
    const user = allUsers[userId];
    if (!user) return;

    detailPanel.style.display = 'block';
    
    const risk = calculateUserRisk(user);
    const riskInfo = getRiskLevel(risk);
    
    detailTitle.innerHTML = `<span style="margin-right:6px">${(user.userName || 'U')[0].toUpperCase()}</span> ${escapeHtml(user.userName || 'Unknown')}`;
    
    // Stats
    detailStats.innerHTML = `
      <div class="detail-stat">
        <div class="detail-stat-value" style="color:#f59e0b">${user.stats?.totalDetected || 0}</div>
        <div class="detail-stat-label">Detected</div>
      </div>
      <div class="detail-stat">
        <div class="detail-stat-value" style="color:#22c55e">${user.stats?.totalRedacted || 0}</div>
        <div class="detail-stat-label">Redacted</div>
      </div>
      <div class="detail-stat">
        <div class="detail-stat-value" style="color:#ef4444">${user.stats?.totalBlocked || 0}</div>
        <div class="detail-stat-label">Blocked</div>
      </div>
      <div class="detail-stat">
        <div class="detail-stat-value"><span class="risk-badge ${riskInfo.class}">${riskInfo.label}</span></div>
        <div class="detail-stat-label">Risk: ${risk}/100</div>
      </div>
    `;

    // PII Type breakdown
    renderPIIChart(user);
    
    // Event timeline
    renderUserTimeline(user);
  }

  // ── PII Chart (CSS bars) ──
  function renderPIIChart(user) {
    const log = user.threatLog || [];
    const typeCounts = {};
    
    log.forEach(e => {
      if (e.piiTypes && e.piiTypes.length > 0) {
        e.piiTypes.forEach(t => {
          typeCounts[t] = (typeCounts[t] || 0) + (e.count || 1);
        });
      } else {
        const type = e.eventType === 'blocked' ? 'Blocked Send' : 'PII Detection';
        typeCounts[type] = (typeCounts[type] || 0) + (e.count || 1);
      }
    });

    const sorted = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
    const max = sorted.length > 0 ? sorted[0][1] : 1;
    
    const barColors = [
      'linear-gradient(135deg, #6366f1, #8b5cf6)',
      'linear-gradient(135deg, #ef4444, #f97316)',
      'linear-gradient(135deg, #f59e0b, #eab308)',
      'linear-gradient(135deg, #22c55e, #10b981)',
      'linear-gradient(135deg, #06b6d4, #3b82f6)',
      'linear-gradient(135deg, #ec4899, #f43f5e)',
      'linear-gradient(135deg, #8b5cf6, #a855f7)',
      'linear-gradient(135deg, #14b8a6, #22c55e)',
    ];

    if (sorted.length === 0) {
      piiChart.innerHTML = '<div style="color:#475569;font-size:12px;padding:8px 0">No data available</div>';
      return;
    }

    piiChart.innerHTML = sorted.slice(0, 8).map(([type, count], i) => `
      <div class="chart-bar-row">
        <div class="chart-bar-label">${escapeHtml(type)}</div>
        <div class="chart-bar-track">
          <div class="chart-bar-fill" style="width: ${(count / max) * 100}%; background: ${barColors[i % barColors.length]}"></div>
        </div>
        <div class="chart-bar-count">${count}</div>
      </div>
    `).join('');
  }

  // ── User Timeline ──
  function renderUserTimeline(user) {
    const log = (user.threatLog || []).sort((a, b) => 
      new Date(b.timestamp) - new Date(a.timestamp)
    ).slice(0, 20);
    
    if (log.length === 0) {
      detailTimeline.innerHTML = '<div style="color:#475569;font-size:12px;padding:12px 0">No events logged</div>';
      return;
    }

    detailTimeline.innerHTML = log.map(e => `
      <div class="timeline-item">
        <div class="timeline-dot ${e.eventType}"></div>
        <div class="timeline-content">
          <div class="timeline-text">${getEventDescription(e)}</div>
          <div class="timeline-meta">${formatTimeAgo(e.timestamp)} · ${e.platform || 'unknown'}</div>
        </div>
      </div>
    `).join('');
  }

  // ── Global Timeline ──
  function renderGlobalTimeline(sortedUsers) {
    // Collect all events from all users
    const allEvents = [];
    sortedUsers.forEach(u => {
      (u.threatLog || []).forEach(e => {
        allEvents.push({ ...e, userName: u.userName || 'Unknown' });
      });
    });
    
    allEvents.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const recentEvents = allEvents.slice(0, 50);
    
    timelineCount.textContent = `${allEvents.length} event${allEvents.length !== 1 ? 's' : ''}`;
    
    if (recentEvents.length === 0) {
      timelineEmpty.style.display = 'block';
      return;
    }
    
    timelineEmpty.style.display = 'none';
    
    // Remove only timeline items, keeping timelineEmpty
    globalTimeline.querySelectorAll('.timeline-item').forEach(el => el.remove());
    
    recentEvents.forEach(e => {
      const item = document.createElement('div');
      item.className = 'timeline-item';
      item.innerHTML = `
        <div class="timeline-dot ${e.eventType}"></div>
        <div class="timeline-content">
          <div class="timeline-text"><strong>${escapeHtml(e.userName)}</strong> — ${getEventDescription(e)}</div>
          <div class="timeline-meta">${formatTimeAgo(e.timestamp)} · ${e.platform || 'unknown'}</div>
        </div>
      `;
      globalTimeline.appendChild(item);
    });
  }

  // ── Event description ──
  function getEventDescription(e) {
    const count = e.count || 1;
    switch (e.eventType) {
      case 'detected':
        return `${count} PII item${count > 1 ? 's' : ''} <strong>detected</strong> in prompt`;
      case 'redacted':
        return `${count} item${count > 1 ? 's' : ''} <strong>redacted</strong> before sending`;
      case 'blocked':
        return `Submission <strong>blocked</strong> — user cancelled`;
      default:
        return `${e.eventType} event (${count})`;
    }
  }

  // ── Close detail ──
  closeDetail.addEventListener('click', () => {
    detailPanel.style.display = 'none';
    selectedUserId = null;
    render();
  });

  // ── Import ──
  btnImport.addEventListener('click', () => {
    importFileInput.click();
  });

  importFileInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    let importCount = 0;
    
    for (const file of files) {
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        
        if (data.userId) {
          await chrome.runtime.sendMessage({ type: 'IMPORT_USER_DATA', data });
          importCount++;
        }
      } catch (err) {
        console.error('Import error:', err);
        showToast(`Failed to import ${file.name}`, true);
      }
    }
    
    if (importCount > 0) {
      showToast(`Imported ${importCount} user profile${importCount > 1 ? 's' : ''}`);
      await loadData();
    }
    
    importFileInput.value = '';
  });

  // ── Generate Demo Data ──
  btnGenerateDemo.addEventListener('click', async () => {
    const demoUsers = generateDemoData();
    await chrome.runtime.sendMessage({ type: 'SAVE_DEMO_DATA', registry: demoUsers });
    showToast('Demo data generated — 6 simulated users added');
    await loadData();
  });

  // ── Demo Data Generator ──
  function generateDemoData() {
    const now = Date.now();
    const DAY = 24 * 60 * 60 * 1000;
    const platforms = ['chatgpt', 'claude', 'gemini'];
    const piiTypes = ['AADHAAR', 'PAN_CARD', 'CREDIT_CARD', 'EMAIL', 'PHONE', 'NAME', 'ADDRESS', 'PASSWORD', 'AWS_KEY'];
    
    const demoProfiles = [
      {
        userName: 'Rahul Sharma',
        riskProfile: 'critical', // Leaks a lot, rarely redacts
        detected: 87,
        redacted: 12,
        blocked: 3,
        eventCount: 35,
      },
      {
        userName: 'Priya Patel',
        riskProfile: 'high',
        detected: 52,
        redacted: 18,
        blocked: 2,
        eventCount: 22,
      },
      {
        userName: 'Aditya Singh',
        riskProfile: 'medium',
        detected: 28,
        redacted: 20,
        blocked: 5,
        eventCount: 15,
      },
      {
        userName: 'Sneha Gupta',
        riskProfile: 'low',
        detected: 15,
        redacted: 14,
        blocked: 8,
        eventCount: 10,
      },
      {
        userName: 'Vikram Desai',
        riskProfile: 'high',
        detected: 63,
        redacted: 8,
        blocked: 1,
        eventCount: 28,
      },
      {
        userName: 'Ananya Joshi',
        riskProfile: 'low',
        detected: 8,
        redacted: 7,
        blocked: 6,
        eventCount: 6,
      }
    ];

    const registry = {};

    demoProfiles.forEach((profile, idx) => {
      const userId = `demo-${generateId()}-${idx}`;
      const createdAt = new Date(now - (30 + idx * 5) * DAY).toISOString();
      
      // Generate realistic threat log
      const threatLog = [];
      for (let i = 0; i < profile.eventCount; i++) {
        const daysAgo = Math.random() * 14;
        const hoursAgo = Math.random() * 24;
        const timestamp = new Date(now - daysAgo * DAY - hoursAgo * 3600000).toISOString();
        
        const eventTypes = ['detected', 'detected', 'detected', 'redacted', 'blocked'];
        let eventType;
        
        if (profile.riskProfile === 'critical' || profile.riskProfile === 'high') {
          eventType = Math.random() < 0.65 ? 'detected' : (Math.random() < 0.7 ? 'redacted' : 'blocked');
        } else {
          eventType = Math.random() < 0.3 ? 'detected' : (Math.random() < 0.8 ? 'redacted' : 'blocked');
        }
        
        const count = eventType === 'detected' ? Math.floor(Math.random() * 5) + 1 : Math.floor(Math.random() * 3) + 1;
        const selectedPII = piiTypes.slice(0, Math.floor(Math.random() * 4) + 1);
        
        let severity = 'medium';
        if (selectedPII.includes('AADHAAR') || selectedPII.includes('CREDIT_CARD') || selectedPII.includes('AWS_KEY')) {
          severity = 'critical';
        } else if (selectedPII.includes('PAN_CARD') || selectedPII.includes('PASSWORD')) {
          severity = 'high';
        } else if (count <= 1) {
          severity = 'low';
        }
        
        threatLog.push({
          id: generateId(),
          timestamp,
          userId,
          userName: profile.userName,
          eventType,
          platform: platforms[Math.floor(Math.random() * platforms.length)],
          count,
          piiTypes: selectedPII,
          severity
        });
      }
      
      threatLog.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      
      registry[userId] = {
        userId,
        userName: profile.userName,
        userCreatedAt: createdAt,
        stats: {
          totalDetected: profile.detected,
          totalRedacted: profile.redacted,
          totalBlocked: profile.blocked,
          sessionsProtected: Math.floor(Math.random() * 20) + 5,
          todayDetected: Math.floor(Math.random() * 8),
          todayDate: new Date().toDateString()
        },
        threatLog
      };
    });

    return registry;
  }

  // ── Helpers ──
  function generateId() {
    return Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  function formatTimeAgo(isoString) {
    if (!isoString) return 'Unknown';
    const diff = Date.now() - new Date(isoString).getTime();
    const min = Math.floor(diff / 60000);
    const hr = Math.floor(diff / 3600000);
    const day = Math.floor(diff / 86400000);
    
    if (min < 1) return 'Just now';
    if (min < 60) return `${min}m ago`;
    if (hr < 24) return `${hr}h ago`;
    if (day < 7) return `${day}d ago`;
    return new Date(isoString).toLocaleDateString();
  }

  function getAvatarColor(name) {
    const colors = [
      'linear-gradient(135deg, #6366f1, #8b5cf6)',
      'linear-gradient(135deg, #ef4444, #f97316)',
      'linear-gradient(135deg, #22c55e, #10b981)',
      'linear-gradient(135deg, #f59e0b, #eab308)',
      'linear-gradient(135deg, #ec4899, #f43f5e)',
      'linear-gradient(135deg, #06b6d4, #3b82f6)',
      'linear-gradient(135deg, #8b5cf6, #a855f7)',
      'linear-gradient(135deg, #14b8a6, #22c55e)',
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  }

  function animateCounter(el, target) {
    const current = parseInt(el.textContent) || 0;
    if (current === target) return;
    
    const diff = target - current;
    const steps = Math.min(Math.abs(diff), 20);
    const stepSize = diff / steps;
    let step = 0;
    
    const timer = setInterval(() => {
      step++;
      if (step >= steps) {
        el.textContent = target;
        clearInterval(timer);
      } else {
        el.textContent = Math.round(current + stepSize * step);
      }
    }, 30);
  }

  function showToast(message, isError = false) {
    toast.textContent = message;
    toast.className = 'toast visible' + (isError ? ' error' : '');
    setTimeout(() => {
      toast.className = 'toast';
    }, 3000);
  }

  // ── Init ──
  await loadData();
});
