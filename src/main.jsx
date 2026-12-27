import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import PrivacyPolicyPage from './components/PrivacyPolicyPage.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { I18nProvider } from './contexts/I18nContext.jsx';
import { AuthProvider } from './contexts/AuthContext.jsx';

const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const isPrivacyRoute = pathname === '/privacy' || pathname.startsWith('/privacy/');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {isPrivacyRoute ? (
        <PrivacyPolicyPage />
      ) : (
        <I18nProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </I18nProvider>
      )}
    </ErrorBoundary>
  </StrictMode>
);
