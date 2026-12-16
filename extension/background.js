// Clicking the toolbar icon opens the side panel; the capture itself runs there (panel.js).
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
