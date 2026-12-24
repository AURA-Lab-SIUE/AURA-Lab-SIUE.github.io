/* Stands in for two outside scripts that the build blocks on the Mass Comm preview pages: SIUE's header
   script and Vimeo's player script. copy-legacy.mjs adds this file to dist/ only, so the preview's own
   files stay as they are. On the real siue.edu pages, SIUE's header script does this work. */
(function () {
  'use strict';

  /* 1. The part of Vimeo's player that assets/mc.js uses: play and pause, sent to the video's frame. */
  var VIMEO = 'https://player.vimeo.com';
  window.Vimeo = {
    Player: function (iframe) {
      var last = null;
      function send() {
        if (last) iframe.contentWindow.postMessage(JSON.stringify({ method: last }), VIMEO);
      }
      function ask(method) { last = method; send(); return Promise.resolve(); }
      this.play = function () { return ask('play'); };
      this.pause = function () { return ask('pause'); };
      /* A player that is still loading ignores messages, so repeat the last one when it says it is ready. */
      window.addEventListener('message', function (e) {
        if (e.origin !== VIMEO || e.source !== iframe.contentWindow) return;
        var data = e.data;
        try { if (typeof data === 'string') data = JSON.parse(data); } catch (err) { return; }
        if (data && data.event === 'ready') send();
      });
    }
  };

  function start() {
    var header = document.querySelector('.hdrWrap');

    /* 2. SIUE header menus: open on hover or keyboard focus, close on leaving or Escape. */
    var openMenu = null;
    var apply = document.querySelector('.hdrWrap .btnApply');
    /* While a menu is open the header sits above the red department bar (z-index 40), which would cover
       the first links. SIUE's Apply button is normally behind that bar, so it stays out of sight. */
    function raise(up) {
      if (header) header.style.zIndex = up ? '60' : '';
      if (apply) { apply.style.opacity = up ? '0' : ''; apply.style.pointerEvents = up ? 'none' : ''; }
    }
    document.querySelectorAll('.hdrNavWrap li.mainLink').forEach(function (item) {
      var link = item.querySelector('a');
      var menu = item.querySelector('ul');
      if (!menu) return;
      function close() {
        menu.style.display = '';
        link.setAttribute('aria-expanded', 'false');
        if (openMenu === close) { openMenu = null; raise(false); }
      }
      /* Escape: keep keyboard focus on the menu's own link when it was inside the menu. */
      close.byEscape = function () {
        if (menu.contains(document.activeElement)) link.focus();
        close();
      };
      function open() {
        if (openMenu && openMenu !== close) openMenu();
        openMenu = close;
        menu.style.display = 'block';
        link.setAttribute('aria-expanded', 'true');
        raise(true);
      }
      item.addEventListener('mouseenter', open);
      item.addEventListener('mouseleave', close);
      item.addEventListener('focusin', open);
      item.addEventListener('focusout', function (e) { if (!item.contains(e.relatedTarget)) close(); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && openMenu) openMenu.byEscape();
    });

    /* 3. SIUE menu button on phones: the same links as a plain list below the header. */
    var button = document.getElementById('ArcMenuBtn');
    if (!button || !header) return;
    var panel = document.createElement('nav');
    panel.id = 'siue-menu-list';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'SIUE mobile menu');
    panel.style.cssText = 'background:#231f20;padding:.5rem 1rem;position:relative;z-index:20';
    document.querySelectorAll('#arc-menu [data-arc-menu-link] > a').forEach(function (a) {
      var copy = document.createElement('a');
      copy.href = a.href;
      copy.textContent = a.textContent;
      copy.style.cssText = 'display:block;padding:.75rem .25rem;color:#fff;font:600 1rem/1.4 "Source Sans Pro",sans-serif;text-decoration:none;border-bottom:1px solid #6b6567';
      panel.appendChild(copy);
    });
    header.after(panel);
    button.setAttribute('aria-controls', panel.id);
    function toggle(open) {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    button.addEventListener('click', function () { toggle(panel.hidden); });
    [button, panel].forEach(function (el) {
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !panel.hidden) { toggle(false); button.focus(); }
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
