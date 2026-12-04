import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './theme.css';

// Page-level direction, per the brief (set on the page, not per element).
document.documentElement.lang = 'en';
document.documentElement.dir = 'ltr';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
