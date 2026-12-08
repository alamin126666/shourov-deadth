import { useState } from 'react';
import { InjectorOverlay } from './components/InjectorOverlay';

const GAME_URL = 'https://www.hgnice.bet/#/register?invitationCode=832712283462';

export default function App() {
  // The logo injector appears first (dead-centre). The panel opens only after
  // the user taps the logo.
  const [isPanelOpen, setIsPanelOpen] = useState<boolean>(false);
  const [isDraggingOverlay, setIsDraggingOverlay] = useState<boolean>(false);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#040714]">
      {/* Full-Viewport Game Iframe */}
      <iframe
        src={GAME_URL}
        title="Live Game Frame"
        className="block h-full w-full border-0 bg-white"
        allow="autoplay; fullscreen; clipboard-read; clipboard-write"
        referrerPolicy="no-referrer"
      />

      {/* Transparent Drag Shield: prevents iframe from capturing pointer events while dragging */}
      {isDraggingOverlay && (
        <div className="fixed inset-0 z-40 cursor-grabbing bg-transparent" aria-hidden="true" />
      )}

      {/* Single Draggable Injector (Logo Orb <-> Login View <-> Prediction View) */}
      <InjectorOverlay
        isOpen={isPanelOpen}
        onToggleOpen={setIsPanelOpen}
        onDraggingChange={setIsDraggingOverlay}
      />
    </div>
  );
}
