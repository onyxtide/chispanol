import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProvider } from './state/AppContext';
import { Navbar } from './components/Navbar';
import { SearchDialog } from './components/SearchDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { SavedWordsDialog } from './components/SavedWordsDialog';
import { HomePage } from './pages/HomePage';
import { LevelPage } from './pages/LevelPage';
import { StoryPage } from './pages/StoryPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppProvider>
        <Navbar />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/level/:levelId" element={<LevelPage />} />
          <Route path="/story/:levelId/:storyNum" element={<StoryPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
        <footer className="site-footer">
          <div className="wrap footer-row">
            <span>
              <strong>Chispañol</strong> — chispanol.com · Spanish A1–C2 &amp; Chinese HSK 1–9
            </span>
            <span>726 illustrated stories · Bilingual EL / EN · Live Soundscapes</span>
          </div>
        </footer>
        <SearchDialog />
        <SettingsDialog />
        <SavedWordsDialog />
      </AppProvider>
    </BrowserRouter>
  );
};

export default App;
