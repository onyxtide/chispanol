import React, { useEffect, useRef } from 'react';
import { ExternalLink, LogIn, LogOut, Monitor, Moon, Sun, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';

export const SettingsDialog: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    settingsOpen,
    setSettingsOpen,
    user,
    firebaseReady,
    authPromptFallback,
    signIn,
    signOut,
  } = useApp();
  const t = getDict(prefs.uiLang);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (settingsOpen && !dlg.open) dlg.showModal();
    else if (!settingsOpen && dlg.open) dlg.close();
  }, [settingsOpen]);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as any)}
      aria-labelledby="settings-dialog-title"
      onClose={() => setSettingsOpen(false)}
      onClick={(e) => {
        if (e.target === dialogRef.current) setSettingsOpen(false);
      }}
    >
      <div className="dialog-head">
        <h1 id="settings-dialog-title">{t.settings}</h1>
        <button type="button" className="icon-btn compact" onClick={() => setSettingsOpen(false)} aria-label={t.close}>
          <X size={18} />
        </button>
      </div>
      <div className="dialog-body">
        <div className="setting-row">
          <h3>{t.languageLabel}</h3>
          <div className="choice-pills">
            <button
              type="button"
              className={`filter-pill ${prefs.uiLang === 'el' ? 'active' : ''}`}
              onClick={() => updatePrefs({ uiLang: 'el' })}
            >
              Ελληνικά (Greek)
            </button>
            <button
              type="button"
              className={`filter-pill ${prefs.uiLang === 'en' ? 'active' : ''}`}
              onClick={() => updatePrefs({ uiLang: 'en' })}
            >
              English
            </button>
          </div>
        </div>

        <div className="setting-row">
          <h3>{t.themeLabel}</h3>
          <div className="choice-pills">
            <button
              type="button"
              className={`filter-pill ${prefs.theme === 'system' ? 'active' : ''}`}
              onClick={() => updatePrefs({ theme: 'system' })}
            >
              <Monitor size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
              {t.themeSystem}
            </button>
            <button
              type="button"
              className={`filter-pill ${prefs.theme === 'light' ? 'active' : ''}`}
              onClick={() => updatePrefs({ theme: 'light' })}
            >
              <Sun size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
              {t.themeLight}
            </button>
            <button
              type="button"
              className={`filter-pill ${prefs.theme === 'dark' ? 'active' : ''}`}
              onClick={() => updatePrefs({ theme: 'dark' })}
            >
              <Moon size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
              {t.themeDark}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <h3>{t.textSizeLabel}</h3>
          <div className="choice-pills">
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                className={`filter-pill ${prefs.textSize === sz ? 'active' : ''}`}
                onClick={() => updatePrefs({ textSize: sz })}
              >
                {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <h3>{t.accountLabel}</h3>
          <p style={{ fontSize: '0.88rem', color: 'var(--ink-soft)' }}>{t.localOnlyNote}</p>
          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--rule)' }}>
              <div>
                <div style={{ fontWeight: 700 }}>{user.displayName || user.email}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ok)' }}>Cloud sync active</div>
              </div>
              <button type="button" className="btn-secondary" onClick={signOut}>
                <LogOut size={15} /> {t.signOut}
              </button>
            </div>
          ) : firebaseReady ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
              <button type="button" className="btn-primary" onClick={signIn}>
                <LogIn size={16} /> {t.signInWithGoogle}
              </button>
              {authPromptFallback && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary"
                >
                  <ExternalLink size={15} /> {t.openInBrowser}
                </a>
              )}
            </div>
          ) : (
            <p style={{ fontSize: '0.82rem', color: 'var(--ink-faint)' }}>
              {prefs.uiLang === 'el'
                ? 'Το cloud sync θα ενεργοποιηθεί μόλις συνδεθεί το Firebase Web SDK.'
                : 'Cloud sync activates automatically once Firebase Web SDK is provisioned.'}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
};
