import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './state/AppContext';
import { WordCardProvider } from './state/WordCardContext';
import { FolioBar } from './components/FolioBar';
import { SearchDialog } from './components/SearchDialog';
import { SettingsDialog } from './components/SettingsDialog';
import { SavedWordsDialog } from './components/SavedWordsDialog';
import { HomePage } from './pages/HomePage';
import { LevelPage } from './pages/LevelPage';
import { StoryPage } from './pages/StoryPage';

const ColophonFooter: React.FC = () => {
  const { prefs } = useApp();
  const isEl = prefs.uiLang === 'el';
  return (
    <footer className="colophon">
      <div className="wrap">
        {isEl ? (
          <>
            <div>
              <h2>Τα χαρτιά</h2>
              <p>
                Η εφημερίδα τυπώνεται με Noto Serif Display και Literata, το δακτυλόγραφο με TT2020,
                το βιβλίο με GFS Didot, τα γράμματα των ελληνικών σχολικών βιβλίων.
              </p>
              <p style={{ marginTop: 7 }}>
                Τα κινέζικα αλλάζουν κι αυτά: Song στην εφημερίδα, Fangsong στη γραφομηχανή, Kai στο
                βιβλίο.
              </p>
            </div>
            <div>
              <h2>Η νύχτα</h2>
              <p>
                Στη βραδινή έκδοση η εφημερίδα γίνεται μικροφίλμ, το δακτυλόγραφο καρμπόν και το
                βιβλίο σελίδα δίπλα στη λάμπα.
              </p>
            </div>
            <div>
              <h2>Οι πηγές των καρτών</h2>
              <ul>
                <li>CC-CEDICT (MDBG), CC BY-SA 4.0</li>
                <li>Make Me a Hanzi, LGPL, και τα σχέδια των γραμμών, Arphic Public License</li>
                <li>Hanzi Writer, MIT, για τη γραφή των χαρακτήρων</li>
                <li>HSK 3.0, complete-hsk-vocabulary, MIT</li>
                <li>
                  Wiktionary μέσω του kaikki.org, CC BY-SA 4.0. Οι σημειώσεις για την καταγωγή
                  είναι διασκευή.
                </li>
                <li>Παραδείγματα και μετρήσεις από τις 726 ιστορίες.</li>
              </ul>
            </div>
          </>
        ) : (
          <>
            <div>
              <h2>The papers</h2>
              <p>
                The newspaper is set in Noto Serif Display and Literata, the typescript in TT2020,
                the book in GFS Didot, the face of Greek schoolbooks.
              </p>
              <p style={{ marginTop: 7 }}>
                The Chinese changes too: Song in the newspaper, Fangsong on the typewriter, Kai in
                the book.
              </p>
            </div>
            <div>
              <h2>The night</h2>
              <p>
                In the evening edition the newspaper turns into microfilm, the typescript into
                carbon paper, and the book into a page by the lamp.
              </p>
            </div>
            <div>
              <h2>Where the cards come from</h2>
              <ul>
                <li>CC-CEDICT (MDBG), CC BY-SA 4.0</li>
                <li>
                  Make Me a Hanzi, LGPL, with its stroke drawings, Arphic Public License
                </li>
                <li>Hanzi Writer, MIT, for writing the characters</li>
                <li>HSK 3.0, complete-hsk-vocabulary, MIT</li>
                <li>
                  Wiktionary through kaikki.org, CC BY-SA 4.0. The notes on origins are adapted.
                </li>
                <li>Examples and counts from the 726 stories.</li>
              </ul>
            </div>
          </>
        )}
      </div>
    </footer>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppProvider>
        <WordCardProvider>
          <FolioBar />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/level/:levelId" element={<LevelPage />} />
            <Route path="/story/:levelId/:storyNum" element={<StoryPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
          <ColophonFooter />
          <SearchDialog />
          <SettingsDialog />
          <SavedWordsDialog />
        </WordCardProvider>
      </AppProvider>
    </BrowserRouter>
  );
};

export default App;
