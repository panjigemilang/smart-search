function isMacPlatform() {
  if (navigator.userAgentData && navigator.userAgentData.platform) {
    return navigator.userAgentData.platform === 'macOS';
  }
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

function formatShortcutLabel(rawShortcut, isMac) {
  if (!rawShortcut) {
    return isMac ? '⌘ + Shift + S' : 'Alt + S';
  }

  const symbolMap = {
    '⌘': '⌘',
    '⇧': 'Shift',
    '⌥': '⌥',
    '⌃': 'Ctrl'
  };

  const macSymbolMatch = rawShortcut.match(/^([⌘⇧⌥⌃]+)(.+)$/);
  if (macSymbolMatch && !rawShortcut.includes('+')) {
    const order = { '⌃': 0, '⌥': 1, '⌘': 2, 'Shift': 3 };
    const modifiers = Array.from(macSymbolMatch[1])
      .map(ch => symbolMap[ch] || ch)
      .sort((a, b) => (order[a] ?? 9) - (order[b] ?? 9));
    return [...modifiers, macSymbolMatch[2]].join(' + ');
  }

  return rawShortcut
    .replace(/\bCommand\b/gi, '⌘')
    .replace(/\bMacCtrl\b/gi, '⌃')
    .replace(/\bOption\b/gi, '⌥')
    .replace(/\bAlt\b/gi, isMac ? '⌥' : 'Alt')
    .split('+')
    .map(part => part.trim())
    .join(' + ');
}

document.addEventListener('DOMContentLoaded', () => {
  const scanBtn = document.getElementById('scan-btn');
  const statusText = document.getElementById('status-text');
  const scanKeyBadge = document.getElementById('scan-key-badge');
  const pasteShortcutEl = document.getElementById('paste-shortcut');
  const scanShortcutEl = document.getElementById('scan-shortcut');
  const shortcutHintBtn = document.getElementById('shortcut-hint');
  const radios = document.querySelectorAll('input[name="engine"]');
  const isMac = isMacPlatform();
  let isScanning = false;

  if (pasteShortcutEl) {
    pasteShortcutEl.textContent = isMac ? '⌘ + V' : 'Ctrl + V';
  }
  if (scanKeyBadge) {
    scanKeyBadge.textContent = isMac ? '↩' : 'Enter';
  }

  const applyShortcutLabel = (label) => {
    if (scanShortcutEl) {
      scanShortcutEl.textContent = label;
    }
    if (scanBtn) {
      scanBtn.title = isMac
        ? `Scan Area (Return / ⌘↩ / ${label})`
        : `Scan Area (Enter / ${label})`;
    }
  };

  if (chrome.commands && chrome.commands.getAll) {
    chrome.commands.getAll((commands) => {
      if (chrome.runtime.lastError) {
        applyShortcutLabel(formatShortcutLabel('', isMac));
        return;
      }
      const scanCmd = commands.find(cmd => cmd.name === 'scan_area');
      applyShortcutLabel(formatShortcutLabel(scanCmd && scanCmd.shortcut, isMac));
    });
  } else {
    applyShortcutLabel(formatShortcutLabel('', isMac));
  }

  // Load saved settings
  chrome.storage.local.get(['searchEngine'], (result) => {
    if (result.searchEngine) {
      const radio = document.querySelector(`input[value="${result.searchEngine}"]`);
      if (radio) radio.checked = true;
      updateToggles(result.searchEngine);
    } else if (radios.length > 0) {
      radios[0].checked = true;
      updateToggles(radios[0].value);
    }
  });

  function updateToggles(selectedEngine) {
    const hint = document.getElementById('yandex-hint');
    if (hint) {
      hint.style.display = selectedEngine === 'yandex' ? 'block' : 'none';
    }
  }

  function selectEngine(engineValue) {
    const targetRadio = document.querySelector(`input[name="engine"][value="${engineValue}"]`);
    if (targetRadio) {
      targetRadio.checked = true;
      chrome.storage.local.set({ searchEngine: engineValue });
      updateToggles(engineValue);
    }
  }

  function showScanError(message) {
    isScanning = false;
    if (statusText) {
      statusText.classList.add('error');
      statusText.textContent = message;
    }
  }

  async function startScan() {
    if (isScanning) return;
    isScanning = true;

    if (statusText) {
      statusText.classList.remove('error');
      statusText.textContent = 'Starting scan...';
    }

    let tabId = null;
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs && tabs[0] && typeof tabs[0].id === 'number') {
        tabId = tabs[0].id;
      }
    } catch (err) {
      console.warn('Could not query active tab from popup:', err);
    }

    chrome.runtime.sendMessage({ action: 'start_capture', tabId }, (response) => {
      if (chrome.runtime.lastError) {
        showScanError(chrome.runtime.lastError.message);
        return;
      }
      if (response && response.ok) {
        window.close();
        return;
      }
      showScanError((response && response.error) || 'Could not start scan on this page.');
    });
  }

  // Save settings on change
  radios.forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.checked) {
        chrome.storage.local.set({ searchEngine: e.target.value });
        updateToggles(e.target.value);
      }
    });
  });

  // Start Scan
  scanBtn.addEventListener('click', startScan);

  if (shortcutHintBtn) {
    shortcutHintBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
      window.close();
    });
  }

  // Popup button keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (isMac && e.metaKey && e.key === '.')) {
      e.preventDefault();
      window.close();
      return;
    }

    if (e.key === 'Enter') {
      if (e.target === shortcutHintBtn) return;
      e.preventDefault();
      startScan();
      return;
    }

    if (
      (e.code === 'KeyS' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) ||
      (isMac && e.metaKey && e.shiftKey && e.code === 'KeyS')
    ) {
      e.preventDefault();
      startScan();
      return;
    }

    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === '1') {
        selectEngine('google');
      } else if (e.key === '2') {
        selectEngine('yandex');
      }
    }
  });
});
