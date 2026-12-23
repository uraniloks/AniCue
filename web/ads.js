// Registered only on the video WebView while its shield is on, including player frames.
(() => {
  'use strict';
  if (!/^https?:$/.test(location.protocol)) return;
  const selectors = [
    '[id^="yandex_rtb_"]',
    '[id^="yandex_ad_"]',
    '[id^="adfox_"]',
    '[class*="adfinity_block_"]',
    '.adsbygoogle',
    'ins[data-ad-client]',
    '[id^="div-gpt-ad-"]',
    'iframe[id^="google_ads_iframe_"]',
    'iframe[src^="https://an.yandex.ru/"]',
    'iframe[src^="https://ad.adriver.ru/"]',
  ];
  if (/(^|\.)animejoy\.ru$/.test(location.hostname)) selectors.push('#offreklama');
  const matches = selectors.join(',');
  function install() {
    const style = document.createElement('style');
    style.textContent = matches + '{display:none!important}';
    (document.head || document.documentElement).append(style);
    // If CSP rejects an inline style, apply the rule to exact matches only.
    if (style.sheet) return;
    function hide(node) {
      if (node.nodeType !== 1) return;
      if (node.matches(matches)) node.style.setProperty('display', 'none', 'important');
      node.querySelectorAll(matches).forEach((n) => n.style.setProperty('display', 'none', 'important'));
    }
    hide(document.documentElement);
    new MutationObserver((records) => {
      for (const change of records) {
        if (change.type === 'attributes') {
          if (change.target.matches(matches))
            change.target.style.setProperty('display', 'none', 'important');
        } else change.addedNodes.forEach(hide);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['id', 'class'],
    });
  }
  if (document.documentElement) install();
  else {
    const observer = new MutationObserver(() => {
      if (document.documentElement) {
        observer.disconnect();
        install();
      }
    });
    observer.observe(document, { childList: true });
  }
})();
