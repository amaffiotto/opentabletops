import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/fraunces/700.css';
import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

/** Registers the PWA Service Worker strictly in production builds so dev HMR stays unaffected. */
function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures in restricted browser privacy modes.
    });
  });
}

createApp(App).mount('#app');
registerServiceWorker();
