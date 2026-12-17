// config.js — load this FIRST, before every other app script.
// Sets window.API_BASE so all API calls work whether the frontend is
// served from the same host as the backend (single service) or a
// separate host.
//
// Single-host deploy (default): window.API_BASE = window.location.origin,
// so API calls go to the same service that serves the UI.
//
// Separate-host deploy: set window.__API_BASE before this loads, or add
//   <meta name="api-base" content="https://your-backend.onrender.com">
// to <head>, and window.API_BASE will use that instead.
(function () {
  'use strict';
  var meta = document.querySelector('meta[name="api-base"]');
  window.API_BASE = (meta && meta.content)
    || window.__API_BASE
    || window.location.origin;
})();
