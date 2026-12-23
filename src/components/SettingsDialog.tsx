import React, { useEffect, useRef } from 'react';
import { ExternalLink, LogIn, LogOut, X } from 'lucide-react';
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
        <button type="button" className="mini-btn" onClick={() => setSettingsOpen(false)} aria-label={t.close}>
          <X size={16} />
        </button>
      </div>
      <div className="dialog-body">
        <div className="setting-group">
          <h3>{t.langLabel}</h3>
          <div className="switch" role="group" aria-label={t.langLabel}>
            <button
              type="button"
              aria-pressed={prefs.uiLang === 'el'}
              onClick={() => updatePrefs({ uiLang: 'el' })}
            >
              Ελληνικά
            </button>
            <button
              type="button"
              aria-pressed={prefs.uiLang === 'en'}
              onClick={() => updatePrefs({ uiLang: 'en' })}
            >
              English
            </button>
          </div>
        </div>

        <div className="setting-group">
          <h3>{t.editionLabel}</h3>
          <div className="switch" role="group" aria-label={t.editionLabel}>
            <button
              type="button"
              aria-pressed={prefs.theme === 'system'}
              onClick={() => updatePrefs({ theme: 'system' })}
            >
              {t.system}
            </button>
            <button
              type="button"
              aria-pressed={prefs.theme === 'light'}
              onClick={() => updatePrefs({ theme: 'light' })}
            >
              {t.morning}
            </button>
            <button
              type="button"
              aria-pressed={prefs.theme === 'dark'}
              onClick={() => updatePrefs({ theme: 'dark' })}
            >
              {t.evening}
            </button>
          </div>
        </div>

        <div className="setting-group">
          <h3>{t.textSizeLabel}</h3>
          <div className="switch" role="group" aria-label={t.textSizeLabel}>
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                aria-pressed={prefs.textSize === sz}
                onClick={() => updatePrefs({ textSize: sz })}
              >
                {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-group">
          <h3>{t.accountLabel}</h3>
          <p style={{ fontSize: 14.5, color: 'var(--soft)', marginBottom: 10 }}>{t.localOnlyNote}</p>
          {user ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 14px',
                border: '1.5px solid var(--ink)',
                background: 'var(--typed)',
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>{user.displayName || user.email}</div>
                <div style={{ fontSize: 13.5, color: 'var(--ok)' }}>{t.syncedNote}</div>
              </div>
              <button type="button" className="plain" onClick={signOut}>
                <LogOut size={15} /> {t.signOut}
              </button>
            </div>
          ) : firebaseReady ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
              <button type="button" className="plain solid" onClick={signIn}>
                <LogIn size={16} /> {t.signInWithGoogle}
              </button>
              {authPromptFallback && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="plain"
                >
                  <ExternalLink size={15} /> {t.openInBrowser}
                </a>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </dialog>
  );
};
