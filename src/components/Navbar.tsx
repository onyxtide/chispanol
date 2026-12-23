import React from 'react';
import { Link } from 'react-router-dom';
import { BookMarked, Search, Settings, UserCheck } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';

export const Navbar: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    progress,
    user,
    setSearchOpen,
    setSettingsOpen,
    setSavedWordsOpen,
  } = useApp();
  const t = getDict(prefs.uiLang);

  return (
    <header className="navbar">
      <div className="wrap navbar-inner">
        <Link to="/" className="brand" aria-label="Chispañol Home">
          <img src="/favicon.svg" alt="" className="brand-mark" width={34} height={34} />
          <span className="brand-text">
            <span className="brand-name">Chispañol</span>
            <span className="brand-sub">{t.brandSub}</span>
          </span>
        </Link>

        <nav className="nav-actions" aria-label="Primary">
          <div className="lang-toggle" role="group" aria-label={t.languageLabel}>
            <button
              type="button"
              className={prefs.uiLang === 'el' ? 'active' : ''}
              onClick={() => updatePrefs({ uiLang: 'el' })}
            >
              ΕΛ
            </button>
            <button
              type="button"
              className={prefs.uiLang === 'en' ? 'active' : ''}
              onClick={() => updatePrefs({ uiLang: 'en' })}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSearchOpen(true)}
            aria-label={t.searchBtn}
          >
            <Search size={16} />
            <span className="nav-btn-label">{t.searchBtn}</span>
            <span className="kbd-hint">⌘K</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSavedWordsOpen(true)}
            aria-label={t.myWords}
          >
            <BookMarked size={16} />
            <span className="nav-btn-label">{t.myWords}</span>
            {progress.savedWords.length > 0 && (
              <span className="badge-count">{progress.savedWords.length}</span>
            )}
          </button>

          <button
            type="button"
            className="icon-btn compact"
            onClick={() => setSettingsOpen(true)}
            aria-label={t.settings}
            title={user ? `${t.settings} (${user.displayName || user.email})` : t.settings}
          >
            {user ? <UserCheck size={17} /> : <Settings size={17} />}
          </button>
        </nav>
      </div>
    </header>
  );
};
