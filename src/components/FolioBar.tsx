import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BookMarked, Search, Settings, UserCheck } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { getDict } from '../i18n';
import { NameplateSvg } from './NameplateSvg';

export const FolioBar: React.FC = () => {
  const {
    prefs,
    updatePrefs,
    progress,
    user,
    setSearchOpen,
    setSettingsOpen,
    setSavedWordsOpen,
    isNight,
  } = useApp();
  const t = getDict(prefs.uiLang);
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/';
  const [visible, setVisible] = useState(!isHome);

  useEffect(() => {
    if (!isHome) {
      setVisible(true);
      return;
    }
    const check = () => {
      const mast = document.querySelector('.masthead');
      if (!mast) {
        setVisible(window.scrollY > 180);
      } else {
        setVisible(mast.getBoundingClientRect().bottom < 0);
      }
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, [isHome, location.pathname]);

  const jumpSection = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (!isHome) {
      navigate('/');
      setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'auto' });
      }, 60);
    } else {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className={`folio${visible ? ' on' : ''}`} aria-hidden={!visible}>
      <div className="wrap">
        <Link to="/" aria-label="Chispañol" className="folio-brand">
          <NameplateSvg className="mark" />
        </Link>

        <nav aria-label="Chispañol">
          <a href="#shelf" onClick={jumpSection('shelf')}>
            {t.navBooks}
          </a>
          <a href="#inside" onClick={jumpSection('inside')}>
            {t.navOpenStory}
          </a>
          <a href="#news" onClick={jumpSection('news')}>
            {t.navNews}
          </a>
          <a href="#all" onClick={jumpSection('all')}>
            {t.navAll}
          </a>
        </nav>

        <div className="folio-tools">
          <button
            type="button"
            className="folio-icon"
            onClick={() => setSearchOpen(true)}
            aria-label={t.searchBtn}
            title={`${t.searchBtn} (Cmd/Ctrl+K)`}
          >
            <Search size={15} />
          </button>
          <button
            type="button"
            className="folio-icon"
            onClick={() => setSavedWordsOpen(true)}
            aria-label={t.myWords}
            title={t.myWords}
          >
            <BookMarked size={15} />
            {progress.savedWords.length > 0 && (
              <span className="folio-count">{progress.savedWords.length}</span>
            )}
          </button>
          <button
            type="button"
            className="folio-icon"
            onClick={() => setSettingsOpen(true)}
            aria-label={t.settings}
            title={user ? `${t.settings} (${user.displayName || user.email})` : t.settings}
          >
            {user ? <UserCheck size={15} /> : <Settings size={15} />}
          </button>

          <div className="switch" role="group" aria-label={t.langLabel}>
            <button
              type="button"
              aria-pressed={prefs.uiLang === 'el'}
              onClick={() => updatePrefs({ uiLang: 'el' })}
            >
              ΕΛ
            </button>
            <button
              type="button"
              aria-pressed={prefs.uiLang === 'en'}
              onClick={() => updatePrefs({ uiLang: 'en' })}
            >
              EN
            </button>
          </div>

          <div className="switch hide-xs" role="group" aria-label={t.editionLabel}>
            <button
              type="button"
              aria-pressed={!isNight}
              onClick={() => updatePrefs({ theme: 'light' })}
            >
              {t.morning}
            </button>
            <button
              type="button"
              aria-pressed={isNight}
              onClick={() => updatePrefs({ theme: 'dark' })}
            >
              {t.evening}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
